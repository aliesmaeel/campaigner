<?php

namespace App\Services;

use App\Models\EmailEngagementEvent;
use Illuminate\Support\Carbon;

class PurchaseAttributionService
{
    public const WINDOW_DAYS = 7;

    /**
     * Find the most recent campaign click for this contact/email within the attribution window.
     *
     * @return array{campaign_id: int, click_event_id: int}|null
     */
    public function attributeCampaignClick(
        int $workspaceId,
        ?int $contactId,
        string $email,
        Carbon $purchasedAt,
    ): ?array {
        $windowStart = $purchasedAt->copy()->subDays(self::WINDOW_DAYS);

        $query = EmailEngagementEvent::query()
            ->where('workspace_id', $workspaceId)
            ->where('event_type', 'click')
            ->where('sendable_type', 'campaign')
            ->where('occurred_at', '>=', $windowStart)
            ->where('occurred_at', '<=', $purchasedAt)
            ->orderByDesc('occurred_at')
            ->orderByDesc('id');

        if ($contactId !== null) {
            $query->where(function ($q) use ($contactId, $email) {
                $q->where('contact_id', $contactId)
                    ->orWhere('email', $email);
            });
        } else {
            $query->where('email', $email);
        }

        $click = $query->first(['id', 'sendable_id']);

        if (! $click || ! $click->sendable_id) {
            return null;
        }

        return [
            'campaign_id'     => (int) $click->sendable_id,
            'click_event_id'  => (int) $click->id,
        ];
    }
}
