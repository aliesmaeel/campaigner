<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Services\SendTimeOptimizationService;
use App\Support\AsyncOutcomeNotifier;
use App\Support\CampaignAudience;
use App\Support\EmailHtml;
use App\Support\WorkspaceSending;
use Illuminate\Bus\Batch;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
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

    /** Page size when streaming audience into the bus batch. */
    public const AUDIENCE_PAGE_SIZE = 500;

    public const QUEUE = 'mail';

    /**
     * @param  'a'|'b'|null  $onlyVariant  Restrict send-time A/B to one wave; null = all recipients.
     */
    public function __construct(
        public Sendable $blast,
        public ?string $onlyVariant = null,
    ) {
        $this->onQueue(self::QUEUE);
    }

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
            $this->markFailed($blast, 'Sending domain is not verified.');

            return;
        }

        if (\App\Support\Demo::isDemoWorkspace($workspace)) {
            Log::warning('Blast send aborted: demo workspace', $logCtx);
            $this->markFailed($blast, 'Demo workspaces cannot send live campaigns.');

            return;
        }

        if (WorkspaceSending::fromEmailError($workspace, $blast->from_email)) {
            Log::warning('Blast send aborted: from_email does not match verified domain', $logCtx);
            $this->markFailed($blast, 'From email does not match your verified sending domain.');

            return;
        }

        try {
            if (!empty($blast->content_html)) {
                $blast->update([
                    'content_html' => EmailHtml::hostImagesInHtml($blast->content_html, $workspace->id),
                ]);
                $blast->refresh();
            }

            [$sent, $failed] = static::reconcileCounts($blast);

            $sendingUpdate = [
                'status'         => 'sending',
                'sent_count'     => $sent,
                'failed_count'   => $failed,
                'failure_reason' => null,
            ];
            // Fallback when click-time stamp was not set (older rows / edge paths).
            if ($blast instanceof Campaign && $blast->sending_started_at === null) {
                $sendingUpdate['sending_started_at'] = now();
            }

            $blast->update($sendingUpdate);

            $added = CampaignAudience::isEmailAudience($blast)
                ? $this->dispatchEmailChunkBatch($blast, $logCtx)
                : $this->dispatchContactChunkBatch($blast, $logCtx);

            if (!$added) {
                return;
            }
        } catch (Throwable $e) {
            $this->preserveOnError($blast);
            Log::error('Blast send failed', $logCtx + ['error' => $e->getMessage()]);
            throw $e;
        }
    }

    /**
     * Stream pending contacts into a mail-queue batch (first page creates the batch).
     *
     * @return bool True when at least one chunk job was queued
     */
    private function dispatchContactChunkBatch(Sendable $blast, array $logCtx): bool
    {
        $pendingQuery = CampaignAudience::queryPending($blast);
        $totalAudience = CampaignAudience::count($blast);
        $blast->update(['total_recipients' => $totalAudience]);

        if ($blast instanceof Campaign && $blast->usesSendTimeOptimization()) {
            return $this->dispatchOptimizedContactChunkBatch($blast, $pendingQuery, $logCtx);
        }

        $batch = null;
        $queued = 0;

        (clone $pendingQuery)
            ->orderBy('id')
            ->select(['id', 'email'])
            ->chunkById(self::AUDIENCE_PAGE_SIZE, function (Collection $contacts) use ($blast, &$batch, &$queued) {
                $ids = $this->filterContactsByVariant($blast, $contacts);
                if ($ids === []) {
                    return;
                }

                $jobs = array_map(
                    fn (array $chunk) => new SendBlastChunk($blast, contactIds: $chunk),
                    array_chunk($ids, self::CHUNK_SIZE),
                );

                $batch = $this->addJobsToBatch($batch, $blast, $jobs);
                $queued += count($jobs);
            });

        if ($queued === 0) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return false;
        }

        return true;
    }

    /**
     * Page pending contacts and add delayed chunk jobs by resolved send-time bucket.
     *
     * @return bool
     */
    private function dispatchOptimizedContactChunkBatch(Campaign $blast, $pendingQuery, array $logCtx): bool
    {
        $windowStart = ($blast->sending_started_at ?? now())->copy();
        $now = now();
        $batch = null;
        $queued = 0;
        $recipientCount = 0;
        $bucketKeys = [];

        (clone $pendingQuery)
            ->orderBy('id')
            ->select(['id', 'email', 'best_send_hour'])
            ->chunkById(self::AUDIENCE_PAGE_SIZE, function (Collection $rows) use (
                $blast,
                $windowStart,
                $now,
                &$batch,
                &$queued,
                &$recipientCount,
                &$bucketKeys,
            ) {
                if ($this->onlyVariant !== null) {
                    $rows = $rows->filter(
                        fn (Contact $c) => $blast->abVariantForEmail((string) $c->email) === $this->onlyVariant
                    )->values();
                }

                if ($rows->isEmpty()) {
                    return;
                }

                /** @var array<int, list<int>> $byTimestamp */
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

                $jobs = [];
                foreach ($byTimestamp as $ts => $ids) {
                    $bucketKeys[$ts] = true;
                    $delayUntil = Carbon::createFromTimestamp($ts);
                    foreach (array_chunk($ids, self::CHUNK_SIZE) as $chunk) {
                        $job = new SendBlastChunk($blast, contactIds: $chunk);
                        if ($delayUntil->isFuture()) {
                            $job->delay($delayUntil);
                        }
                        $jobs[] = $job;
                    }
                }

                $recipientCount += $rows->count();
                $batch = $this->addJobsToBatch($batch, $blast, $jobs);
                $queued += count($jobs);
            });

        if ($queued === 0) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return false;
        }

        Log::info('Optimized send-time blast queued', $logCtx + [
            'recipients' => $recipientCount,
            'time_buckets' => count($bucketKeys),
            'window_start' => $windowStart->toIso8601String(),
        ]);

        return true;
    }

    /**
     * @return bool
     */
    private function dispatchEmailChunkBatch(Sendable $blast, array $logCtx): bool
    {
        $allEmails = CampaignAudience::emails($blast);
        $blast->update(['total_recipients' => count($allEmails)]);

        $emails = CampaignAudience::emailsPending($blast);
        $emails = $this->filterEmailsByVariant($blast, $emails);

        if ($emails === []) {
            static::finalizeFromCounts($blast, $logCtx, $this->onlyVariant);

            return false;
        }

        $batch = null;
        foreach (array_chunk($emails, self::AUDIENCE_PAGE_SIZE) as $page) {
            $jobs = array_map(
                fn (array $chunk) => new SendBlastChunk($blast, emails: $chunk),
                array_chunk($page, self::CHUNK_SIZE),
            );
            $batch = $this->addJobsToBatch($batch, $blast, $jobs);
        }

        return true;
    }

    /**
     * @param  list<SendBlastChunk>  $jobs
     */
    private function addJobsToBatch(?Batch $batch, Sendable $blast, array $jobs): Batch
    {
        if ($jobs === []) {
            if ($batch === null) {
                throw new \InvalidArgumentException('Cannot create an empty blast batch.');
            }

            return $batch;
        }

        if ($batch === null) {
            $type = $blast->getMorphClass();
            $id = $blast->getKey();

            return Bus::batch($jobs)
                ->name("blast:{$type}:{$id}" . ($this->onlyVariant ? ":{$this->onlyVariant}" : ''))
                ->onQueue(self::QUEUE)
                ->allowFailures()
                // Invokable class — avoid inline closures (SerializableClosure can
                // store an empty function body, leaving campaigns stuck in "sending").
                ->finally(new FinalizeBlastBatch($type, $id, $this->onlyVariant))
                ->dispatch();
        }

        $batch->add($jobs);

        return $batch;
    }

    /**
     * @param  Collection<int, Contact>  $contacts
     * @return list<int>
     */
    private function filterContactsByVariant(Sendable $blast, Collection $contacts): array
    {
        if ($this->onlyVariant === null || !($blast instanceof Campaign)) {
            return $contacts->pluck('id')->map(fn ($id) => (int) $id)->all();
        }

        $filtered = [];
        foreach ($contacts as $contact) {
            $email = (string) ($contact->email ?? '');
            if ($email !== '' && $blast->abVariantForEmail($email) === $this->onlyVariant) {
                $filtered[] = (int) $contact->id;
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

            if (in_array($blast->status, ['sent', 'failed'], true)) {
                return;
            }

            [$sent, $failed] = static::reconcileCounts($blast);

            if ($sent > 0) {
                if (static::shouldRescheduleSendTimeWaveB($blast, $onlyVariant)) {
                    /** @var Campaign $blast */
                    $blast->update([
                        'status'         => 'scheduled',
                        'scheduled_at'   => $blast->scheduled_at_b,
                        'sent_count'     => $sent,
                        'failed_count'   => $failed,
                        'failure_reason' => null,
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
                    'status'         => 'sent',
                    'sent_at'        => $blast->sent_at ?? static::lastEmailSentAt($blast) ?? now(),
                    'sent_count'     => $sent,
                    'failed_count'   => $failed,
                    'failure_reason' => $failed > 0
                        ? "Completed with {$failed} failed recipient(s)."
                        : null,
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

                if ($failed > 0) {
                    static::notifyBlastOutcome($blast, 'partial', $sent, $failed);
                }

                return;
            }

            $blast->update([
                'status'         => 'failed',
                'sent_at'        => null,
                'sent_count'     => 0,
                'failed_count'   => $failed,
                'failure_reason' => $failed > 0
                    ? static::zeroDeliveryReason($blast)
                    : 'No eligible recipients to send to.',
            ]);

            Log::warning('Blast batch finished with zero successful sends', [
                'type'       => $type,
                'id'         => $id,
                'batch_id'   => $batch->id,
                'failedJobs' => $batch->failedJobs,
            ]);

            static::notifyBlastOutcome($blast, 'failed', 0, $failed);
        } finally {
            optional($lock)->release();
        }
    }

    private static function notifyBlastOutcome(Sendable $blast, string $outcome, int $sent, int $failed): void
    {
        $workspace = $blast->workspace ?? null;
        if (! $workspace) {
            return;
        }

        $name = e((string) ($blast->name ?? 'Campaign'));
        $wsName = e($workspace->name);
        if ($outcome === 'partial') {
            $subject = "Campaign finished with failures: {$blast->name}";
            $body = "<p><strong>{$name}</strong> in <strong>{$wsName}</strong> finished with "
                . "<strong>{$sent}</strong> delivered and <strong>{$failed}</strong> failed.</p>";
        } else {
            $reason = e((string) ($blast->failure_reason ?: 'Send failed.'));
            $subject = "Campaign failed: {$blast->name}";
            $body = "<p><strong>{$name}</strong> in <strong>{$wsName}</strong> failed to send.</p><p>{$reason}</p>";
        }

        $path = $blast instanceof Campaign && $blast->is_test
            ? "workspaces/{$workspace->id}/test-emails"
            : "workspaces/{$workspace->id}/campaigns";

        AsyncOutcomeNotifier::notifyWorkspaceOwner(
            $workspace,
            $subject,
            $body,
            'Open campaigns',
            AsyncOutcomeNotifier::appUrl($path),
        );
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
                    'status'         => 'scheduled',
                    'scheduled_at'   => $blast->scheduled_at_b,
                    'sent_count'     => $sent,
                    'failed_count'   => $failed,
                    'failure_reason' => null,
                ]);

                return;
            }

            $blast->update([
                'status'         => 'sent',
                'sent_at'        => $blast->sent_at ?? static::lastEmailSentAt($blast) ?? now(),
                'sent_count'     => $sent,
                'failed_count'   => $failed,
                'failure_reason' => null,
            ]);

            return;
        }

        $blast->update([
            'status'         => 'failed',
            'sent_at'        => null,
            'sent_count'     => 0,
            'failed_count'   => $failed,
            'failure_reason' => 'No eligible recipients to send to.',
        ]);
        Log::warning('Blast send skipped: no eligible recipients', $logCtx);
        static::notifyBlastOutcome($blast->fresh() ?? $blast, 'failed', 0, $failed);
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

    public static function zeroDeliveryReason(Sendable $blast): string
    {
        $error = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('status', 'failed')
            ->whereNotNull('error')
            ->orderByDesc('id')
            ->value('error');

        $error = is_string($error) ? trim($error) : '';

        return $error !== ''
            ? $error
            : 'No emails were delivered. Check recipient addresses and sending domain.';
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
                'status'         => 'sending',
                'sent_count'     => $sent,
                'failed_count'   => $failed,
                'failure_reason' => null,
            ]);

            return;
        }

        $this->markFailed($blast, 'Send failed before any emails were delivered. Check logs and try again.');
        $blast->update([
            'sent_count'   => 0,
            'failed_count' => $failed,
        ]);
    }

    private function markFailed(Sendable $blast, string $reason): void
    {
        $blast->update([
            'status'         => 'failed',
            'failure_reason' => mb_substr($reason, 0, 500),
        ]);
        static::notifyBlastOutcome($blast->fresh() ?? $blast, 'failed', 0, (int) ($blast->failed_count ?? 0));
    }
}
