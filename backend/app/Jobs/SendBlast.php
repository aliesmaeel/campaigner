<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Services\SendTimeOptimizationService;
use App\Support\CampaignAudience;
use App\Support\WorkspaceSending;
use Illuminate\Bus\Batch;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Throwable;

class SendBlast implements ShouldQueue
{
    use Queueable;

    public int $timeout = 600;

    public int $tries = 1;

    /** Smaller chunks so Horizon workers can run blasts in parallel under SES pacing. */
    public const CHUNK_SIZE = 25;

    /**
     * @param  'a'|'b'|null  $onlyVariant  Restrict send-time A/B to one wave; null = all recipients.
     */
    public function __construct(
        public Sendable $blast,
        public ?string $onlyVariant = null,
    ) {}

    public function handle(): void
    {
        $blast = $this->blast;
        $workspace = $blast->workspace?->loadMissing('owner');

        $logCtx = [
            'type'         => $blast->getMorphClass(),
            'id'           => $blast->getKey(),
            'only_variant' => $this->onlyVariant,
        ];

        if (!$workspace || !WorkspaceSending::canSendCampaigns($workspace)) {
            Log::warning('Blast send aborted: sending domain not verified', $logCtx);
            $blast->update(['status' => 'draft']);

            return;
        }

        if (\App\Support\Demo::isDemoWorkspace($workspace)) {
            Log::warning('Blast send aborted: demo workspace', $logCtx);
            $blast->update(['status' => 'draft']);

            return;
        }

        if (WorkspaceSending::fromEmailError($workspace, $blast->from_email)) {
            Log::warning('Blast send aborted: from_email does not match verified domain', $logCtx);
            $blast->update(['status' => 'draft']);

            return;
        }

        try {
            [$sent, $failed] = static::reconcileCounts($blast);

            $sendingUpdate = [
                'status'       => 'sending',
                'sent_count'   => $sent,
                'failed_count' => $failed,
            ];
            // Fallback when click-time stamp was not set (older rows / edge paths).
            if ($blast instanceof Campaign && $blast->sending_started_at === null) {
                $sendingUpdate['sending_started_at'] = now();
            }

            $blast->update($sendingUpdate);

            $jobs = CampaignAudience::isEmailAudience($blast)
                ? $this->emailChunkJobs($blast, $logCtx)
                : $this->contactChunkJobs($blast, $logCtx);

            if ($jobs === []) {
                return;
            }

            $type = $blast->getMorphClass();
            $id = $blast->getKey();

            Bus::batch($jobs)
                ->name("blast:{$type}:{$id}" . ($this->onlyVariant ? ":{$this->onlyVariant}" : ''))
                ->allowFailures()
                // Invokable class — avoid inline closures (SerializableClosure can
                // store an empty function body, leaving campaigns stuck in "sending").
                ->finally(new FinalizeBlastBatch($type, $id, $this->onlyVariant))
                ->dispatch();
        } catch (Throwable $e) {
            $this->preserveOnError($blast);
            Log::error('Blast send failed', $logCtx + ['error' => $e->getMessage()]);
            throw $e;
        }
    }

    /**
     * @return list<SendBlastChunk>
     */
    private function contactChunkJobs(Sendable $blast, array $logCtx): array
    {
        $pendingQuery = CampaignAudience::queryPending($blast);
        $totalAudience = CampaignAudience::count($blast);
        $blast->update(['total_recipients' => $totalAudience]);

        if ($blast instanceof Campaign && $blast->usesSendTimeOptimization()) {
            return $this->optimizedContactChunkJobs($blast, $pendingQuery, $logCtx);
        }

        $contactIds = $pendingQuery->orderBy('id')->pluck('id')->all();
        $contactIds = $this->filterContactIdsByVariant($blast, $contactIds);

        if ($contactIds === []) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return [];
        }

        $chunks = array_chunk($contactIds, self::CHUNK_SIZE);

        return array_map(
            fn (array $ids) => new SendBlastChunk($blast, contactIds: $ids),
            $chunks,
        );
    }

    /**
     * Group pending contacts by resolved send time and delay chunk jobs within a 24h window.
     *
     * @return list<SendBlastChunk>
     */
    private function optimizedContactChunkJobs(Campaign $blast, $pendingQuery, array $logCtx): array
    {
        $windowStart = ($blast->sending_started_at ?? now())->copy();
        $now = now();

        $rows = (clone $pendingQuery)
            ->orderBy('id')
            ->get(['id', 'email', 'best_send_hour']);

        if ($this->onlyVariant !== null) {
            $rows = $rows->filter(
                fn (Contact $c) => $blast->abVariantForEmail((string) $c->email) === $this->onlyVariant
            )->values();
        }

        if ($rows->isEmpty()) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return [];
        }

        /** @var array<int, list<int>> $byTimestamp unix ts => contact ids */
        $byTimestamp = [];

        foreach ($rows as $contact) {
            $sendAt = SendTimeOptimizationService::resolveSendAt(
                $windowStart,
                $contact->best_send_hour,
                $now,
            );
            $ts = $sendAt->copy()->startOfMinute()->getTimestamp();
            $byTimestamp[$ts][] = (int) $contact->id;
        }

        ksort($byTimestamp);

        $jobs = [];
        foreach ($byTimestamp as $ts => $ids) {
            $delayUntil = Carbon::createFromTimestamp($ts);
            foreach (array_chunk($ids, self::CHUNK_SIZE) as $chunk) {
                $job = new SendBlastChunk($blast, contactIds: $chunk);
                if ($delayUntil->isFuture()) {
                    $job->delay($delayUntil);
                }
                $jobs[] = $job;
            }
        }

        Log::info('Optimized send-time blast queued', $logCtx + [
            'recipients' => $rows->count(),
            'time_buckets' => count($byTimestamp),
            'window_start' => $windowStart->toIso8601String(),
        ]);

        return $jobs;
    }

    /**
     * @return list<SendBlastChunk>
     */
    private function emailChunkJobs(Sendable $blast, array $logCtx): array
    {
        $allEmails = CampaignAudience::emails($blast);
        $blast->update(['total_recipients' => count($allEmails)]);

        $emails = CampaignAudience::emailsPending($blast);
        $emails = $this->filterEmailsByVariant($blast, $emails);

        if ($emails === []) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return [];
        }

        $chunks = array_chunk($emails, self::CHUNK_SIZE);

        return array_map(
            fn (array $chunk) => new SendBlastChunk($blast, emails: $chunk),
            $chunks,
        );
    }

    /**
     * @param  list<int>  $contactIds
     * @return list<int>
     */
    private function filterContactIdsByVariant(Sendable $blast, array $contactIds): array
    {
        if ($this->onlyVariant === null || $contactIds === [] || !($blast instanceof Campaign)) {
            return $contactIds;
        }

        $emailsById = Contact::query()
            ->whereIn('id', $contactIds)
            ->pluck('email', 'id');

        $filtered = [];
        foreach ($contactIds as $id) {
            $email = $emailsById[$id] ?? null;
            if ($email && $blast->abVariantForEmail((string) $email) === $this->onlyVariant) {
                $filtered[] = $id;
            }
        }

        return $filtered;
    }

    /**
     * @param  list<string>  $emails
     * @return list<string>
     */
    private function filterEmailsByVariant(Sendable $blast, array $emails): array
    {
        if ($this->onlyVariant === null || $emails === [] || !($blast instanceof Campaign)) {
            return $emails;
        }

        return array_values(array_filter(
            $emails,
            fn (string $email) => $blast->abVariantForEmail($email) === $this->onlyVariant,
        ));
    }

    public static function finalizeBlast(string $type, int|string $id, Batch $batch, ?string $onlyVariant = null): void
    {
        $lock = Cache::lock("blast-finalize:{$type}:{$id}", 30);
        if (!$lock->get()) {
            return;
        }

        try {
            $blast = static::resolveBlast($type, $id);
            if (!$blast) {
                return;
            }

            if ($blast->status === 'sent') {
                return;
            }

            [$sent, $failed] = static::reconcileCounts($blast);

            if ($sent > 0) {
                if (static::shouldRescheduleSendTimeWaveB($blast, $onlyVariant)) {
                    /** @var Campaign $blast */
                    $blast->update([
                        'status'       => 'scheduled',
                        'scheduled_at' => $blast->scheduled_at_b,
                        'sent_count'   => $sent,
                        'failed_count' => $failed,
                    ]);

                    Log::info('Send-time A/B wave A complete; scheduled wave B', [
                        'type'           => $type,
                        'id'             => $id,
                        'scheduled_at_b' => $blast->scheduled_at_b?->toIso8601String(),
                        'sent'           => $sent,
                    ]);

                    return;
                }

                $blast->update([
                    'status'       => 'sent',
                    'sent_at'      => $blast->sent_at ?? static::lastEmailSentAt($blast) ?? now(),
                    'sent_count'   => $sent,
                    'failed_count' => $failed,
                ]);

                if ($batch->hasFailures()) {
                    Log::warning('Blast batch completed with some chunk failures', [
                        'type'       => $type,
                        'id'         => $id,
                        'sent'       => $sent,
                        'failed'     => $failed,
                        'failedJobs' => $batch->failedJobs,
                    ]);
                }

                return;
            }

            $blast->update([
                'status'       => 'draft',
                'sent_at'      => null,
                'sent_count'   => 0,
                'failed_count' => $failed,
            ]);

            Log::warning('Blast batch finished with zero successful sends', [
                'type'       => $type,
                'id'         => $id,
                'batch_id'   => $batch->id,
                'failedJobs' => $batch->failedJobs,
            ]);
        } finally {
            optional($lock)->release();
        }
    }

    private static function shouldRescheduleSendTimeWaveB(Sendable $blast, ?string $onlyVariant): bool
    {
        if (!($blast instanceof Campaign) || !$blast->isSendTimeAb()) {
            return false;
        }

        if ($onlyVariant !== 'a') {
            return false;
        }

        if ($blast->scheduled_at_b === null) {
            return false;
        }

        $hasVariantB = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('ab_variant', 'b')
            ->exists();

        return !$hasVariantB;
    }

    private static function finalizeFromCounts(Sendable $blast, array $logCtx, ?string $onlyVariant = null): void
    {
        [$sent, $failed] = static::reconcileCounts($blast);

        if ($sent > 0) {
            if (static::shouldRescheduleSendTimeWaveB($blast, $onlyVariant)) {
                /** @var Campaign $blast */
                $blast->update([
                    'status'       => 'scheduled',
                    'scheduled_at' => $blast->scheduled_at_b,
                    'sent_count'   => $sent,
                    'failed_count' => $failed,
                ]);

                return;
            }

            $blast->update([
                'status'       => 'sent',
                'sent_at'      => $blast->sent_at ?? static::lastEmailSentAt($blast) ?? now(),
                'sent_count'   => $sent,
                'failed_count' => $failed,
            ]);

            return;
        }

        $blast->update([
            'status'       => 'draft',
            'sent_at'      => null,
            'sent_count'   => 0,
            'failed_count' => $failed,
        ]);
        Log::warning('Blast send skipped: no eligible recipients', $logCtx);
    }

    /**
     * Wall-clock end of delivery: when the last recipient was actually sent.
     */
    public static function lastEmailSentAt(Sendable $blast): ?\Illuminate\Support\Carbon
    {
        $value = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('status', 'sent')
            ->whereNotNull('sent_at')
            ->max('sent_at');

        return $value ? \Illuminate\Support\Carbon::parse($value) : null;
    }

    /**
     * @return array{0: int, 1: int}
     */
    private static function reconcileCounts(Sendable $blast): array
    {
        $base = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey());

        $sent = (int) (clone $base)->where('status', 'sent')->count();
        $failed = (int) (clone $base)->where('status', 'failed')->count();

        return [$sent, $failed];
    }

    private static function resolveBlast(string $type, int|string $id): ?Sendable
    {
        $map = [
            'campaign'       => \App\Models\Campaign::class,
            'newsletter_run' => \App\Models\NewsletterRun::class,
        ];

        $class = $map[$type] ?? null;
        if (!$class) {
            return null;
        }

        /** @var Sendable|null $model */
        $model = $class::query()->find($id);

        return $model;
    }

    private function preserveOnError(Sendable $blast): void
    {
        [$sent, $failed] = static::reconcileCounts($blast);

        if ($sent > 0) {
            $blast->update([
                'status'       => 'sending',
                'sent_count'   => $sent,
                'failed_count' => $failed,
            ]);

            return;
        }

        $blast->update([
            'status'       => 'draft',
            'sent_count'   => 0,
            'failed_count' => $failed,
        ]);
    }
}
