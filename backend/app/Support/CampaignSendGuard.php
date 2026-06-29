<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Workspace;

class CampaignSendGuard
{
    /**
     * Returns a machine-readable reason string when a blast cannot be sent,
     * or null when sending is allowed. Used by both the controller (to build
     * JSON errors) and the newsletter scheduler (to skip + log occurrences).
     *
     * Possible reasons: ses_not_verified, from_email_mismatch, no_recipients, monthly_limit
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

        if (self::monthlyLimitInfo($workspace, $blast) !== null) {
            return 'monthly_limit';
        }

        return null;
    }

    /**
     * When sending the blast would exceed the owner's monthly email limit,
     * returns the limit context; otherwise null.
     *
     * @return array{used:int,limit:int,remaining:int,audience:int,plan_name:string}|null
     */
    public static function monthlyLimitInfo(Workspace $workspace, Sendable $blast): ?array
    {
        $owner = $workspace->owner;
        if (! $owner) {
            return null;
        }

        $limits = PlanLimits::for($owner);
        $monthlyLimit = $limits['emails_per_month_limit'];
        if ($monthlyLimit === null) {
            return null;
        }

        $used = PlanLimits::emailsUsedThisMonth($owner);
        $audience = PlanLimits::recipientsForCampaign($blast);

        if (($used + $audience) > $monthlyLimit) {
            return [
                'used'      => $used,
                'limit'     => $monthlyLimit,
                'remaining' => max(0, $monthlyLimit - $used),
                'audience'  => $audience,
                'plan_name' => $limits['plan_name'],
            ];
        }

        return null;
    }
}
