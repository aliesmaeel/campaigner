<?php

namespace App\Services;

use App\Models\DeliverabilityScore;
use App\Models\EmailSend;
use App\Models\User;
use App\Support\SimulatorEmailPatterns;
use Aws\Exception\AwsException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class DeliverabilityScoreService
{
    public const BOUNCE_WARN = 0.03;
    public const BOUNCE_CRIT = 0.05;
    public const COMPLAINT_WARN = 0.0005;
    public const COMPLAINT_CRIT = 0.001;

    public const RATE_WINDOW_DAYS = 14;

    public function __construct(
        private MxToolboxLookupService $mxToolbox,
        private SendingDomainDnsChecker $dnsChecker,
        private SesDomainVerificationService $ses,
    ) {}

    /**
     * Snapshot scores for every account with a sending domain.
     *
     * @return int Number of snapshots written
     */
    public function snapshotAll(): int
    {
        $count = 0;
        User::query()
            ->whereNotNull('ses_domain')
            ->where('ses_domain', '!=', '')
            ->orderBy('id')
            ->chunkById(50, function ($users) use (&$count) {
                foreach ($users as $user) {
                    try {
                        $this->snapshotForUser($user);
                        $count++;
                        // Soft throttle MXToolbox / SES across accounts.
                        usleep(250_000);
                    } catch (\Throwable $e) {
                        Log::warning('Deliverability score snapshot failed', [
                            'user_id' => $user->id,
                            'domain' => $user->ses_domain,
                            'error' => $e->getMessage(),
                        ]);
                    }
                }
            });

        return $count;
    }

    public function snapshotForUser(User $user): DeliverabilityScore
    {
        $domain = strtolower(rtrim((string) $user->ses_domain, '.'));
        $dkimTokens = $this->fetchDkimTokens($domain);
        $auth = $this->mxToolbox->emailAuthChecks($domain, $dkimTokens, useCache: false);

        $spf = $auth['spf']['status'] ?? 'unknown';
        $dmarc = $auth['dmarc']['status'] ?? 'unknown';
        $dkim = $this->worstDkimStatus($auth['dkim'] ?? []);

        if (!$auth['enabled'] || !$auth['available']) {
            $fallback = $this->localDnsStatuses($domain, $dkimTokens);
            if ($spf === 'unknown') {
                $spf = $fallback['spf'];
            }
            if ($dmarc === 'unknown') {
                $dmarc = $fallback['dmarc'];
            }
            if ($dkim === 'unknown') {
                $dkim = $fallback['dkim'];
            }
        }

        $rates = $this->ratesForUser($user);
        $score = $this->computeScore($spf, $dkim, $dmarc, $rates['bounce_rate'], $rates['complaint_rate']);

        return DeliverabilityScore::create([
            'user_id' => $user->id,
            'domain' => $domain,
            'score' => $score,
            'spf_status' => $spf,
            'dkim_status' => $dkim,
            'dmarc_status' => $dmarc,
            'bounce_rate' => $rates['bounce_rate'],
            'complaint_rate' => $rates['complaint_rate'],
            'details' => [
                'mxtoolbox_enabled' => (bool) ($auth['enabled'] ?? false),
                'mxtoolbox_available' => (bool) ($auth['available'] ?? false),
                'send_count' => $rates['send_count'],
                'window_days' => self::RATE_WINDOW_DAYS,
            ],
            'checked_at' => now(),
        ]);
    }

    /**
     * @return array{latest: ?array<string, mixed>, history: list<array<string, mixed>>}
     */
    public function historyForUser(User $user, int $days = 30): array
    {
        $since = now()->subDays(max(1, $days));
        $rows = DeliverabilityScore::query()
            ->where('user_id', $user->id)
            ->where('checked_at', '>=', $since)
            ->orderBy('checked_at')
            ->get();

        $history = $rows->map(fn (DeliverabilityScore $row) => [
            'timestamp' => $row->checked_at?->toIso8601String(),
            'value' => $row->score,
            'score' => $row->score,
            'spf_status' => $row->spf_status,
            'dkim_status' => $row->dkim_status,
            'dmarc_status' => $row->dmarc_status,
            'bounce_rate' => $row->bounce_rate,
            'complaint_rate' => $row->complaint_rate,
        ])->values()->all();

        $latestModel = DeliverabilityScore::query()
            ->where('user_id', $user->id)
            ->orderByDesc('checked_at')
            ->first();

        $latest = $latestModel ? [
            'domain' => $latestModel->domain,
            'score' => $latestModel->score,
            'spf_status' => $latestModel->spf_status,
            'dkim_status' => $latestModel->dkim_status,
            'dmarc_status' => $latestModel->dmarc_status,
            'bounce_rate' => $latestModel->bounce_rate,
            'complaint_rate' => $latestModel->complaint_rate,
            'checked_at' => $latestModel->checked_at?->toIso8601String(),
            'details' => $latestModel->details,
        ] : null;

        return [
            'latest' => $latest,
            'history' => $history,
        ];
    }

    /**
     * @return list<string>
     */
    private function fetchDkimTokens(string $domain): array
    {
        try {
            $client = $this->ses->client();
            $dkim = $client->getIdentityDkimAttributes([
                'Identities' => [$domain],
            ]);
            $tokens = $dkim['DkimAttributes'][$domain]['DkimTokens'] ?? [];

            return is_array($tokens) ? array_values(array_filter(array_map('strval', $tokens))) : [];
        } catch (AwsException|\Throwable $e) {
            Log::warning('Deliverability DKIM token fetch failed', [
                'domain' => $domain,
                'error' => $e->getMessage(),
            ]);

            return [];
        }
    }

    /**
     * @param  list<array{status?: string}>  $dkimEntries
     */
    private function worstDkimStatus(array $dkimEntries): string
    {
        if ($dkimEntries === []) {
            return 'unknown';
        }

        $rank = ['problem' => 3, 'warning' => 2, 'unknown' => 1, 'ok' => 0];
        $worst = 'ok';
        foreach ($dkimEntries as $entry) {
            $status = $entry['status'] ?? 'unknown';
            if (($rank[$status] ?? 1) > ($rank[$worst] ?? 0)) {
                $worst = $status;
            }
        }

        return $worst;
    }

    /**
     * @param  list<string>  $dkimTokens
     * @return array{spf: string, dkim: string, dmarc: string}
     */
    private function localDnsStatuses(string $domain, array $dkimTokens): array
    {
        $records = [];
        foreach ($dkimTokens as $token) {
            $records[] = [
                'type' => 'CNAME',
                'name' => $token . '._domainkey.' . $domain,
                'value' => $token . '.dkim.amazonses.com',
                'purpose' => 'DKIM signing',
            ];
        }
        $records[] = [
            'type' => 'TXT',
            'name' => $domain,
            'value' => 'v=spf1',
            'purpose' => 'SPF',
        ];
        $records[] = [
            'type' => 'TXT',
            'name' => '_dmarc.' . $domain,
            'value' => 'v=DMARC1',
            'purpose' => 'DMARC',
        ];

        $result = $this->dnsChecker->checkUncached($domain, $records);
        $checks = $result['dns_checks'] ?? [];

        return [
            'spf' => $this->mapDnsCheckStatus($checks['spf']['status'] ?? 'unknown'),
            'dkim' => $this->mapDnsCheckStatus($checks['dkim']['status'] ?? 'unknown'),
            'dmarc' => $this->mapDnsCheckStatus($checks['dmarc']['status'] ?? 'unknown'),
        ];
    }

    private function mapDnsCheckStatus(string $status): string
    {
        return match ($status) {
            'verified', 'ok' => 'ok',
            'partial', 'warning' => 'warning',
            'missing', 'mismatch', 'problem' => 'problem',
            default => 'unknown',
        };
    }

    /**
     * @return array{bounce_rate: float, complaint_rate: float, send_count: int}
     */
    private function ratesForUser(User $user): array
    {
        $start = now()->subDays(self::RATE_WINDOW_DAYS);
        $bounceSql = SimulatorEmailPatterns::bounceCountSql();
        $complaintSql = SimulatorEmailPatterns::complaintCountSql();

        $row = EmailSend::query()
            ->join('workspaces', 'workspaces.id', '=', 'email_sends.workspace_id')
            ->where('workspaces.owner_id', $user->id)
            ->where('email_sends.created_at', '>=', $start)
            ->select([
                DB::raw('COUNT(*) as total'),
                DB::raw("{$bounceSql} as bounces"),
                DB::raw("{$complaintSql} as complaints"),
            ])
            ->first();

        $total = (int) ($row->total ?? 0);
        $bounces = (int) ($row->bounces ?? 0);
        $complaints = (int) ($row->complaints ?? 0);

        return [
            'bounce_rate' => $total > 0 ? $bounces / $total : 0.0,
            'complaint_rate' => $total > 0 ? $complaints / $total : 0.0,
            'send_count' => $total,
        ];
    }

    private function computeScore(
        string $spf,
        string $dkim,
        string $dmarc,
        float $bounceRate,
        float $complaintRate,
    ): int {
        $authPoints = fn (string $status): int => match ($status) {
            'ok' => 20,
            'warning' => 10,
            'problem' => 0,
            default => 10,
        };

        $bouncePoints = 20;
        if ($bounceRate >= self::BOUNCE_CRIT) {
            $bouncePoints = 0;
        } elseif ($bounceRate >= self::BOUNCE_WARN) {
            $bouncePoints = 10;
        }

        $complaintPoints = 20;
        if ($complaintRate >= self::COMPLAINT_CRIT) {
            $complaintPoints = 0;
        } elseif ($complaintRate >= self::COMPLAINT_WARN) {
            $complaintPoints = 10;
        }

        return min(100, $authPoints($spf) + $authPoints($dkim) + $authPoints($dmarc) + $bouncePoints + $complaintPoints);
    }
}
