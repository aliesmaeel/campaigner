<?php

namespace App\Services;

use App\Models\Campaign;
use App\Models\EmailSend;
use App\Models\EmailSuppression;
use Carbon\Carbon;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class BounceBreakdownService
{
    private const RECENT_DEFAULT_LIMIT = 25;
    private const RECENT_FILTERED_LIMIT = 100;
    public const UNKNOWN_FILTER = '__unknown__';

    public function fetch(
        string $range,
        ?string $start = null,
        ?string $end = null,
        ?string $tenant = null,
        ?string $bounceType = null,
        ?string $bounceSubType = null,
        string $suppressed = 'all',
    ): array {
        [$startAt, $endAt] = $this->resolveWindow($range, $start, $end);

        $campaignId = null;
        $workspaceId = null;
        $userId = null;

        if ($tenant && str_starts_with($tenant, 'campaign:')) {
            $campaignId = (int) substr($tenant, 9);
        } elseif ($tenant && str_starts_with($tenant, 'workspace:')) {
            $workspaceId = (int) substr($tenant, 10);
        } elseif ($tenant && str_starts_with($tenant, 'user:')) {
            $userId = (int) substr($tenant, 5);
        } elseif ($tenant) {
            throw new \InvalidArgumentException('Invalid tenant filter');
        }

        $base = $this->bouncedQuery($campaignId, $workspaceId, $userId, $startAt, $endAt);

        $totalBounces = (clone $base)->count();

        $byType = (clone $base)
            ->select([
                'email_sends.bounce_type',
                DB::raw('COUNT(*) as count'),
            ])
            ->groupBy('email_sends.bounce_type')
            ->orderByDesc('count')
            ->get()
            ->map(fn ($row) => [
                'bounce_type' => $row->bounce_type,
                'count' => (int) $row->count,
            ])
            ->values()
            ->all();

        $bySubtype = (clone $base)
            ->select([
                'email_sends.bounce_type',
                'email_sends.bounce_sub_type',
                DB::raw('COUNT(*) as count'),
            ])
            ->groupBy('email_sends.bounce_type', 'email_sends.bounce_sub_type')
            ->orderByDesc('count')
            ->get()
            ->map(fn ($row) => [
                'bounce_type' => $row->bounce_type,
                'bounce_sub_type' => $row->bounce_sub_type,
                'count' => (int) $row->count,
            ])
            ->values()
            ->all();

        $hasRecentFilters = $bounceType !== null
            || $bounceSubType !== null
            || ($suppressed !== 'all' && $suppressed !== '');

        $recentLimit = $hasRecentFilters ? self::RECENT_FILTERED_LIMIT : self::RECENT_DEFAULT_LIMIT;

        $recentQuery = $this->applyRecentFilters(
            clone $base,
            $bounceType,
            $bounceSubType,
            $suppressed,
        );

        $recentTotal = (clone $recentQuery)->count();

        $recentRows = (clone $recentQuery)
            ->select([
                'email_sends.email',
                'email_sends.bounce_type',
                'email_sends.bounce_sub_type',
                'email_sends.error',
                'email_sends.created_at as created_at',
            ])
            ->orderByDesc('email_sends.created_at')
            ->limit($recentLimit)
            ->get();

        $suppressedEmails = EmailSuppression::query()
            ->whereIn(
                'email',
                $recentRows
                    ->pluck('email')
                    ->map(fn (string $email) => EmailSuppression::normalizeEmail($email))
                    ->filter()
                    ->unique()
                    ->values()
                    ->all(),
            )
            ->pluck('email')
            ->flip();

        $recent = $recentRows
            ->map(fn (EmailSend $send) => [
                'email' => $send->email,
                'bounce_type' => $send->bounce_type,
                'bounce_sub_type' => $send->bounce_sub_type,
                'error' => $send->error,
                'created_at' => $send->created_at?->toIso8601String(),
                'is_suppressed' => $suppressedEmails->has(EmailSuppression::normalizeEmail($send->email)),
            ])
            ->all();

        return [
            'start' => $startAt->toIso8601String(),
            'end' => $endAt->toIso8601String(),
            'range' => $range,
            'total_bounces' => $totalBounces,
            'by_type' => $byType,
            'by_subtype' => $bySubtype,
            'recent' => $recent,
            'recent_total' => $recentTotal,
            'recent_limit' => $recentLimit,
        ];
    }

    private function applyRecentFilters(
        Builder $query,
        ?string $bounceType,
        ?string $bounceSubType,
        string $suppressed,
    ): Builder {
        if ($bounceType !== null) {
            if ($bounceType === self::UNKNOWN_FILTER) {
                $query->whereNull('email_sends.bounce_type');
            } else {
                $query->where('email_sends.bounce_type', $bounceType);
            }
        }

        if ($bounceSubType !== null) {
            if ($bounceSubType === self::UNKNOWN_FILTER) {
                $query->whereNull('email_sends.bounce_sub_type');
            } else {
                $query->where('email_sends.bounce_sub_type', $bounceSubType);
            }
        }

        if ($suppressed === 'yes') {
            $query->whereExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('email_suppressions')
                    ->whereRaw('email_suppressions.email = LOWER(TRIM(email_sends.email))');
                EmailSuppression::constrainActive($sub);
            });
        } elseif ($suppressed === 'no') {
            $query->whereNotExists(function ($sub) {
                $sub->select(DB::raw(1))
                    ->from('email_suppressions')
                    ->whereRaw('email_suppressions.email = LOWER(TRIM(email_sends.email))');
                EmailSuppression::constrainActive($sub);
            });
        }

        return $query;
    }

    private function bouncedQuery(
        ?int $campaignId,
        ?int $workspaceId,
        ?int $userId,
        Carbon $startAt,
        Carbon $endAt,
    ): Builder {
        $query = EmailSend::query()
            ->where('email_sends.status', 'bounced')
            ->whereBetween('email_sends.created_at', [$startAt, $endAt]);

        if ($campaignId) {
            $query->where('email_sends.sendable_type', (new Campaign)->getMorphClass())
                ->where('email_sends.sendable_id', $campaignId);
        } elseif ($workspaceId) {
            $query->where('email_sends.workspace_id', $workspaceId);
        } elseif ($userId) {
            $query->join('workspaces', 'workspaces.id', '=', 'email_sends.workspace_id')
                ->where('workspaces.owner_id', $userId);
        }

        return $query;
    }

  /** @return array{0: Carbon, 1: Carbon} */
    private function resolveWindow(string $range, ?string $start, ?string $end): array
    {
        $endAt = $end ? Carbon::parse($end) : now();

        if ($range === 'custom') {
            if (!$start) {
                throw new \InvalidArgumentException('start is required for custom range');
            }

            return [Carbon::parse($start), $endAt];
        }

        $startAt = match ($range) {
            '1h' => $endAt->copy()->subHour(),
            '3h' => $endAt->copy()->subHours(3),
            '12h' => $endAt->copy()->subHours(12),
            '1d' => $endAt->copy()->subDay(),
            '3d' => $endAt->copy()->subDays(3),
            '1w' => $endAt->copy()->subWeek(),
            '1month' => $endAt->copy()->subMonth(),
            default => throw new \InvalidArgumentException('Invalid range'),
        };

        return [$startAt, $endAt];
    }
}
