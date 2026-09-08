<?php

namespace App\Services;

use App\Support\HorizonTuning;
use App\Support\SesSendPacer;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Turns measured history into the numbers the Horizon tuning screen needs.
 *
 * The load-bearing fact: campaign throughput is capped by SES MaxSendRate,
 * enforced globally by the Redis token bucket in SesSendPacer. Mail workers
 * past the point that saturates that rate buy no speed at all — they just sit
 * blocked in SesSendPacer::wait() holding ~80 MB of RSS each.
 */
class QueueCapacityPlanner
{
    /** Fallback when SES has never been reached (mirrors SesSendPacer). */
    private const FALLBACK_SEND_RATE = 12.0;

    /** Share of a core a busy mail worker burns; the rest of its time is SES network wait. */
    public const DEFAULT_CPU_PER_WORKER = 0.5;

    /** Keep this share of the box for PHP-FPM / nginx / MySQL so the site stays fast. */
    public const WEB_CPU_RESERVE = 0.5;

    public function __construct(
        private ServerResourceService $server,
        private SesQuotaService $ses,
    ) {}

    /**
     * Every measured input the tuning UI needs to run projections locally.
     */
    public function inputs(): array
    {
        $snapshot = $this->server->snapshot();
        $ses = $this->sesLimits();
        $throughput = $this->measuredThroughput();
        $settings = HorizonTuning::get();

        $mailWorkers = (int) $settings['supervisor-mail']['maxProcesses'];

        // Per-worker send rate, derived from the best real run we have.
        // t_work = how long one worker spends on one email (render + 2 DB
        // writes + the SES API call), excluding time blocked on the pacer.
        $perWorkerRate = null;
        $secondsPerEmail = null;
        if ($throughput['sustained_per_second'] > 0 && $mailWorkers > 0) {
            $perWorkerRate = $throughput['sustained_per_second'] / $mailWorkers;
            $secondsPerEmail = 1 / $perWorkerRate;
        }

        return [
            'server' => $snapshot,
            'ses' => $ses,
            'throughput' => $throughput,
            'settings' => $settings,
            'config_defaults' => HorizonTuning::configDefaults(),
            'saved_at' => HorizonTuning::savedAt(),
            'measured' => [
                // Real RSS beats the `memory` config value, which is only the
                // restart threshold — budgeting by it overstates RAM ~3x.
                'worker_rss_mb' => $snapshot['workers']['avg_rss_mb'] ?: null,
                'seconds_per_email' => $secondsPerEmail ? round($secondsPerEmail, 3) : null,
                'per_worker_per_second' => $perWorkerRate ? round($perWorkerRate, 2) : null,
                'assumed_workers_during_sample' => $mailWorkers,
            ],
            'assumptions' => [
                'cpu_per_worker' => self::DEFAULT_CPU_PER_WORKER,
                'web_cpu_reserve' => self::WEB_CPU_RESERVE,
            ],
        ];
    }

    /**
     * @return array{max_send_rate: float, pacer_rate: float, daily_limit: float, remaining: float, source: string}
     */
    public function sesLimits(): array
    {
        try {
            $quota = $this->ses->quota();
            $rate = (float) $quota['max_send_rate'];

            return [
                'max_send_rate' => $rate,
                'pacer_rate' => round(max(0.5, $rate * 0.95), 2),
                'daily_limit' => (float) $quota['daily_limit'],
                'remaining' => (float) $quota['remaining'],
                'source' => 'live',
            ];
        } catch (\Throwable) {
            $rate = SesSendPacer::cachedMaxPerSecond();

            return [
                'max_send_rate' => round($rate / 0.95, 2),
                'pacer_rate' => round($rate, 2),
                'daily_limit' => 0.0,
                'remaining' => -1.0,
                'source' => $rate === self::FALLBACK_SEND_RATE ? 'fallback' : 'cache',
            ];
        }
    }

    /**
     * Real send rates from email_sends.
     *
     * Wall-clock duration is not throughput: a blast can span 14 hours while
     * only 11 minutes of it had any send activity. Grouping by second
     * separates "how fast we send" from "how long we sat idle", which is
     * usually the actual reason a campaign felt slow.
     */
    public function measuredThroughput(int $days = 90, int $minSends = 100): array
    {
        return Cache::remember("queue_planner.throughput.{$days}.{$minSends}", 300, function () use ($days, $minSends) {
            $blasts = DB::table('email_sends')
                ->selectRaw('sendable_type, sendable_id, COUNT(*) AS sends')
                ->selectRaw('COUNT(DISTINCT sent_at) AS active_seconds')
                ->selectRaw('MIN(sent_at) AS started_at, MAX(sent_at) AS ended_at')
                ->selectRaw('TIMESTAMPDIFF(SECOND, MIN(sent_at), MAX(sent_at)) AS wall_seconds')
                ->where('status', 'sent')
                ->whereNotNull('sent_at')
                ->where('sent_at', '>=', now()->subDays($days))
                ->groupBy('sendable_type', 'sendable_id')
                ->havingRaw('COUNT(*) >= ?', [$minSends])
                ->orderByDesc('sends')
                ->limit(20)
                ->get();

            $samples = [];
            foreach ($blasts as $row) {
                $active = max(1, (int) $row->active_seconds);
                $wall = max(0, (int) $row->wall_seconds);
                $sends = (int) $row->sends;

                $samples[] = [
                    'label' => $row->sendable_type . ':' . $row->sendable_id,
                    'sends' => $sends,
                    'active_seconds' => $active,
                    'wall_seconds' => $wall,
                    'sustained_per_second' => round($sends / $active, 2),
                    // 1.0 = sent continuously; 0.01 = mostly idle gaps.
                    'duty_cycle' => $wall > 0 ? round($active / $wall, 4) : 1.0,
                ];
            }

            // The healthiest run is the fairest estimate of what a worker can do.
            $best = null;
            foreach ($samples as $sample) {
                if ($best === null || $sample['sustained_per_second'] > $best['sustained_per_second']) {
                    $best = $sample;
                }
            }

            return [
                'sustained_per_second' => $best['sustained_per_second'] ?? 0.0,
                'best_sample' => $best,
                'samples' => $samples,
            ];
        });
    }

    /**
     * Authoritative projection. The tuning UI mirrors this in JS for instant
     * slider feedback; this copy is what the tests pin and what the API
     * returns so the two can never silently diverge.
     *
     * @param  array{mail_workers: int, default_workers: int, mail_memory_mb: int, default_memory_mb: int, campaign_size: int, seconds_per_email?: float|null, cpu_per_worker?: float|null}  $plan
     */
    public function project(array $plan): array
    {
        $inputs = $this->inputs();

        $mailWorkers = max(0, (int) $plan['mail_workers']);
        $defaultWorkers = max(0, (int) $plan['default_workers']);
        $totalWorkers = $mailWorkers + $defaultWorkers;

        $pacerRate = (float) $inputs['ses']['pacer_rate'];
        $secondsPerEmail = (float) ($plan['seconds_per_email'] ?? $inputs['measured']['seconds_per_email'] ?? 0.28);
        $secondsPerEmail = max(0.01, $secondsPerEmail);
        $perWorkerRate = 1 / $secondsPerEmail;

        // The whole point: throughput is the *lower* of what SES allows and
        // what the workers can physically produce.
        $workerCeiling = $mailWorkers * $perWorkerRate;
        $throughput = min($pacerRate, $workerCeiling);
        $optimalMailWorkers = max(1, (int) ceil($pacerRate * $secondsPerEmail));
        $bound = $workerCeiling < $pacerRate ? 'workers' : 'ses';

        // --- RAM ---
        $rssPerWorker = (int) ($inputs['measured']['worker_rss_mb'] ?: 80);
        $overhead = (int) $inputs['server']['overhead_mb'];
        $baseline = (int) $inputs['server']['baseline_mb'];
        $totalMb = (int) $inputs['server']['memory']['total_mb'];

        $typicalQueueMb = $totalWorkers * $rssPerWorker + $overhead;
        // Worst case: Horizon only restarts a worker once it crosses `memory`,
        // so that limit is the real ceiling a runaway blast can reach.
        $worstQueueMb = $mailWorkers * (int) $plan['mail_memory_mb']
            + $defaultWorkers * (int) $plan['default_memory_mb']
            + $overhead;

        $typicalFreeMb = $totalMb - ($baseline + $typicalQueueMb);
        $worstFreeMb = $totalMb - ($baseline + $worstQueueMb);

        // --- CPU ---
        $cpuPerWorker = (float) ($plan['cpu_per_worker'] ?? self::DEFAULT_CPU_PER_WORKER);
        $cores = max(1, (int) $inputs['server']['cpu']['cores']);
        $queueCpu = $totalWorkers * $cpuPerWorker;
        $webBudget = $cores * (1 - self::WEB_CPU_RESERVE);

        // --- Campaign time ---
        $campaignSize = max(0, (int) $plan['campaign_size']);
        $sendSeconds = $throughput > 0 ? (int) ceil($campaignSize / $throughput) : null;
        $dailyRemaining = (float) $inputs['ses']['remaining'];
        $exceedsDailyQuota = $dailyRemaining >= 0 && $campaignSize > $dailyRemaining;

        return [
            'throughput' => [
                'emails_per_second' => round($throughput, 2),
                'bound_by' => $bound,
                'ses_ceiling_per_second' => $pacerRate,
                'worker_ceiling_per_second' => round($workerCeiling, 2),
                'optimal_mail_workers' => $optimalMailWorkers,
                'wasted_mail_workers' => max(0, $mailWorkers - $optimalMailWorkers),
                'seconds_per_email' => round($secondsPerEmail, 3),
            ],
            'memory' => [
                'total_mb' => $totalMb,
                'baseline_mb' => $baseline,
                'overhead_mb' => $overhead,
                'rss_per_worker_mb' => $rssPerWorker,
                'typical_queue_mb' => $typicalQueueMb,
                'worst_queue_mb' => $worstQueueMb,
                'typical_free_mb' => $typicalFreeMb,
                'worst_free_mb' => $worstFreeMb,
                'verdict' => $this->memoryVerdict($worstFreeMb, $totalMb),
            ],
            'cpu' => [
                'cores' => $cores,
                'queue_load' => round($queueCpu, 2),
                'web_budget' => round($webBudget, 2),
                'verdict' => $queueCpu > $cores
                    ? 'critical'
                    : ($queueCpu > $webBudget ? 'tight' : 'ok'),
            ],
            'campaign' => [
                'size' => $campaignSize,
                'send_seconds' => $sendSeconds,
                'exceeds_daily_quota' => $exceedsDailyQuota,
                'daily_remaining' => $dailyRemaining,
                // Nothing can beat this, whatever the worker count.
                'floor_seconds' => $pacerRate > 0 ? (int) ceil($campaignSize / $pacerRate) : null,
            ],
        ];
    }

    private function memoryVerdict(int $worstFreeMb, int $totalMb): string
    {
        if ($totalMb <= 0) {
            return 'unknown';
        }

        if ($worstFreeMb < 0) {
            return 'critical';
        }

        $share = $worstFreeMb / $totalMb;

        return $share < 0.1 ? 'critical' : ($share < 0.2 ? 'tight' : 'ok');
    }
}
