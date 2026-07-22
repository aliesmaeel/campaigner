<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Workspace;
use App\Services\PaygMeterService;

class CampaignSendGuard
{
    /**
     * Returns a machine-readable reason string when a blast cannot be sent,
     * or null when sending is allowed. Used by both the controller (to build
     * JSON errors) and the newsletter scheduler (to skip + log occurrences).
     *
     * Possible reasons: ses_not_verified, from_email_mismatch, no_recipients,
     * monthly_limit, payg_spend_cap, payg_billing_hold
     */
    public static function blockReason(Workspace $workspace, Sendable $blast): ?string
    {
        if (! WorkspaceSending::canSendCampaigns($workspace)) {
            return 'ses_not_verified';
        }

        if (WorkspaceSending::fromEmailError($workspace, $blast->from_email)) {
            return 'from_email_mismatch';
        }

        if (CampaignAudience::count($blast) === 0) {
            return 'no_recipients';
        }

        $info = self::monthlyLimitInfo($workspace, $blast);
        if ($info !== null) {
            return $info['reason'] ?? 'monthly_limit';
        }

        return null;
    }

    /**
     * When sending the blast would exceed the owner's monthly email limit
     * (or PAYG spend/billing hold), returns the limit context; otherwise null.
     *
     * @return array{used:int,limit:int,remaining:int,audience:int,plan_name:string,reason?:string,overage_cost_cents?:int}|null
     */
    public static function monthlyLimitInfo(Workspace $workspace, Sendable $blast): ?array
    {
        $owner = $workspace->owner;
        if (! $owner) {
            return null;
        }

        $audience = PlanLimits::recipientsForCampaign($blast);
        $block = PlanLimits::monthlyEmailLimitBlock($owner, max(1, $audience));
        if ($block === null) {
            return null;
        }

        return [
            'used' => $block['used'],
            'limit' => $block['limit'],
            'remaining' => $block['remaining'],
            'audience' => $audience,
            'plan_name' => $block['plan_name'],
            'reason' => $block['reason'] ?? 'monthly_limit',
            'overage_cost_cents' => $block['overage_cost_cents'] ?? null,
        ];
    }

    /**
     * After sends are recorded, refresh PAYG meters for the workspace owner.
     */
    public static function refreshPaygMeter(Workspace $workspace): void
    {
        $owner = $workspace->owner;
        if (!$owner || !$owner->payg_enabled) {
            return;
        }

        app(PaygMeterService::class)->syncMeterFromActualUsage($owner);
    }
}
