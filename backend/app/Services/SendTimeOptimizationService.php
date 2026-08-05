<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\Workspace;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class SendTimeOptimizationService
{
    /** Minimum first-opens before a contact gets a best-hour assignment. */
    public const MIN_SAMPLES = 3;

    /** Only consider opens from this rolling window. */
    public const HISTORY_DAYS = 180;

    /**
     * Next send instant for a contact within a 24h window starting at $windowStart.
     * Contacts without a trusted best hour send at $windowStart (fallback).
     */
    public static function resolveSendAt(
        Carbon $windowStart,
        ?int $bestSendHour,
        ?Carbon $now = null,
    ): Carbon {
        $now = $now ?? now();
        $start = $windowStart->copy()->utc();

        if ($bestSendHour === null || $bestSendHour < 0 || $bestSendHour > 23) {
            return $start->greaterThan($now) ? $start : $now->copy();
        }

        $candidate = $start->copy()->startOfDay()->addHours($bestSendHour);
        if ($candidate->lt($start)) {
            $candidate->addDay();
        }

        if ($candidate->lt($now)) {
            return $now->copy();
        }

        return $candidate;
    }

    public function refreshAll(): int
    {
        $updated = 0;

        Workspace::query()->orderBy('id')->chunkById(50, function ($workspaces) use (&$updated) {
            foreach ($workspaces as $workspace) {
                $updated += $this->refreshWorkspace($workspace);
            }
        });

        return $updated;
    }

    public function refreshWorkspace(Workspace $workspace): int
    {
        $since = now()->subDays(self::HISTORY_DAYS);

        // First open per contact per sendable (avoids reopen bias).
        $firstOpens = EmailEngagementEvent::query()
            ->where('workspace_id', $workspace->id)
            ->where('event_type', 'open')
            ->whereNotNull('contact_id')
            ->where('occurred_at', '>=', $since)
            ->select([
                'contact_id',
                'sendable_type',
                'sendable_id',
                DB::raw('MIN(occurred_at) as first_open'),
            ])
            ->groupBy('contact_id', 'sendable_type', 'sendable_id')
            ->get();

        /** @var array<int, array<int, int>> $hourCounts contact_id => [hour => count] */
        $hourCounts = [];

        foreach ($firstOpens as $row) {
            $contactId = (int) $row->contact_id;
            $hour = (int) Carbon::parse($row->first_open)->utc()->format('G');
            $hourCounts[$contactId][$hour] = ($hourCounts[$contactId][$hour] ?? 0) + 1;
        }

        $computedAt = now();
        $updated = 0;
        $seen = [];

        foreach ($hourCounts as $contactId => $counts) {
            $samples = array_sum($counts);
            $seen[$contactId] = true;

            if ($samples < self::MIN_SAMPLES) {
                $updated += Contact::query()
                    ->where('workspace_id', $workspace->id)
                    ->where('id', $contactId)
                    ->where(function ($q) {
                        $q->whereNotNull('best_send_hour')
                            ->orWhere('best_send_hour_samples', '>', 0);
                    })
                    ->update([
                        'best_send_hour'             => null,
                        'best_send_hour_samples'     => $samples,
                        'best_send_hour_computed_at' => $computedAt,
                    ]);

                continue;
            }

            arsort($counts);
            $bestHour = (int) array_key_first($counts);

            $updated += Contact::query()
                ->where('workspace_id', $workspace->id)
                ->where('id', $contactId)
                ->update([
                    'best_send_hour'             => $bestHour,
                    'best_send_hour_samples'     => $samples,
                    'best_send_hour_computed_at' => $computedAt,
                ]);
        }

        // Clear stale assignments for contacts with no recent opens in this pass.
        Contact::query()
            ->where('workspace_id', $workspace->id)
            ->whereNotNull('best_send_hour')
            ->when($seen !== [], fn ($q) => $q->whereNotIn('id', array_keys($seen)))
            ->update([
                'best_send_hour'             => null,
                'best_send_hour_samples'     => 0,
                'best_send_hour_computed_at' => $computedAt,
            ]);

        Log::info('Send-time optimization refresh', [
            'workspace_id' => $workspace->id,
            'contacts_scored' => count($hourCounts),
            'rows_updated' => $updated,
        ]);

        return $updated;
    }
}
