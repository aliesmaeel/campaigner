<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Models\FormLifecycleSend;
use App\Models\User;
use App\Services\PaygMeterService;
use Illuminate\Support\Carbon;

class PlanLimits
{
    // Free / demo tier defaults when the user has no plan attached.
    public const FREE_WORKSPACES = 1;
    public const FREE_CONTACTS = 100;
    public const FREE_EMAILS_PER_MONTH = 500;
    public const SUPER_ADMIN_WORKSPACES = 10;

    public static function for(User $user): array
    {
        $plan = $user->plan;
        // active + trialing get plan caps. past_due keeps paid caps during Stripe grace
        // (matches User::ACTIVE_SUBSCRIPTION_STATUSES) so billing UI and limits agree.
        $isPaid = $plan && in_array($user->subscription_status, User::ACTIVE_SUBSCRIPTION_STATUSES, true);

        if ($isPaid) {
            // On a paid plan: null = unlimited. Don't fall back to free-tier defaults.
            $limits = [
                'plan' => $plan->slug,
                'plan_name' => $plan->name,
                'contacts_limit' => $plan->contacts_limit,
                'emails_per_month_limit' => $plan->emails_per_month_limit,
                'workspaces_limit' => $plan->workspaces_limit,
            ];
        } else {
            // Free / canceled / incomplete — fall back to free defaults.
            $limits = [
                'plan' => $plan?->slug ?? 'free',
                'plan_name' => $plan?->name ?? 'Free',
                'contacts_limit' => self::FREE_CONTACTS,
                'emails_per_month_limit' => self::FREE_EMAILS_PER_MONTH,
                'workspaces_limit' => self::FREE_WORKSPACES,
            ];
        }

        if ($user->isSuperAdmin()) {
            $limits['contacts_limit'] = null;
            $limits['emails_per_month_limit'] = null;
            $limits['workspaces_limit'] = self::SUPER_ADMIN_WORKSPACES;
        }

        return $limits;
    }

    public static function workspacesUsed(User $user): int
    {
        return (int) $user->ownedWorkspaces()->count();
    }

    public static function contactsUsed(User $user): int
    {
        $workspaceIds = $user->ownedWorkspaces()->pluck('id');
        if ($workspaceIds->isEmpty()) return 0;
        return (int) Contact::whereIn('workspace_id', $workspaceIds)->count();
    }

    public static function emailsUsedThisMonth(User $user): int
    {
        return self::emailsUsedBetween($user, Carbon::now()->startOfMonth(), Carbon::now()->endOfMonth());
    }

    /**
     * Count metered sends in an inclusive window (campaigns, newsletter runs,
     * workflow EmailSend rows, and form lifecycle sends).
     */
    public static function emailsUsedBetween(User $user, Carbon $start, Carbon $end): int
    {
        return self::campaignEmailsUsedBetween($user, $start, $end)
            + self::integrationEmailsUsedBetween($user, $start, $end);
    }

    public static function campaignEmailsUsedThisMonth(User $user): int
    {
        return self::campaignEmailsUsedBetween(
            $user,
            Carbon::now()->startOfMonth(),
            Carbon::now()->endOfMonth(),
        );
    }

    public static function campaignEmailsUsedBetween(User $user, Carbon $start, Carbon $end): int
    {
        $workspaceIds = $user->ownedWorkspaces()->pluck('id');
        if ($workspaceIds->isEmpty()) {
            return 0;
        }

        return (int) EmailSend::whereIn('workspace_id', $workspaceIds)
            ->where('status', 'sent')
            ->whereBetween('created_at', [$start, $end])
            ->whereIn('sendable_type', ['campaign', 'newsletter_run'])
            ->count();
    }

    public static function integrationEmailsUsedThisMonth(User $user): int
    {
        return self::integrationEmailsUsedBetween(
            $user,
            Carbon::now()->startOfMonth(),
            Carbon::now()->endOfMonth(),
        );
    }

    public static function integrationEmailsUsedBetween(User $user, Carbon $start, Carbon $end): int
    {
        $workspaceIds = $user->ownedWorkspaces()->pluck('id');
        if ($workspaceIds->isEmpty()) {
            return 0;
        }

        $lifecycle = (int) FormLifecycleSend::where('status', 'sent')
            ->whereBetween('created_at', [$start, $end])
            ->whereHas('enrollment', fn ($q) => $q->whereIn('workspace_id', $workspaceIds))
            ->count();

        $workflows = (int) EmailSend::whereIn('workspace_id', $workspaceIds)
            ->where('status', 'sent')
            ->whereBetween('created_at', [$start, $end])
            ->where('sendable_type', 'workflow')
            ->count();

        return $lifecycle + $workflows;
    }

    /**
     * @return array{used: int, limit: int, remaining: int, plan_name: string, reason?: string, overage_cost_cents?: int}|null
     */
    public static function monthlyEmailLimitBlock(User $user, int $additionalSends = 1): ?array
    {
        $limits = self::for($user);
        $monthlyLimit = $limits['emails_per_month_limit'];

        if ($monthlyLimit === null) {
            return null;
        }

        // PAYG: soft-cap — only block on spend cap or billing hold.
        if ($user->payg_enabled) {
            $paygBlock = app(PaygMeterService::class)->paygSendBlock($user, $additionalSends);
            if ($paygBlock === null) {
                return null;
            }

            return [
                'used' => $paygBlock['used'],
                'limit' => $paygBlock['limit'],
                'remaining' => $paygBlock['remaining'],
                'plan_name' => $paygBlock['plan_name'],
                'reason' => $paygBlock['reason'],
                'overage_cost_cents' => $paygBlock['overage_cost_cents'] ?? null,
            ];
        }

        $used = self::emailsUsedThisMonth($user);

        if ($used + $additionalSends > $monthlyLimit) {
            return [
                'used' => $used,
                'limit' => $monthlyLimit,
                'remaining' => max(0, $monthlyLimit - $used),
                'plan_name' => $limits['plan_name'],
                'reason' => 'monthly_limit',
            ];
        }

        return null;
    }

    public static function recipientsForCampaign(Sendable $blast): int
    {
        return CampaignAudience::count($blast);
    }

    public static function usage(User $user): array
    {
        $limits = self::for($user);
        return [
            'plan' => $limits['plan'],
            'plan_name' => $limits['plan_name'],
            'workspaces' => [
                'used' => self::workspacesUsed($user),
                'limit' => $limits['workspaces_limit'],
            ],
            'contacts' => [
                'used' => self::contactsUsed($user),
                'limit' => $limits['contacts_limit'],
            ],
            'emails_this_month' => [
                'used' => self::emailsUsedThisMonth($user),
                'limit' => $limits['emails_per_month_limit'],
                'from_campaigns' => self::campaignEmailsUsedThisMonth($user),
                'from_integrations' => self::integrationEmailsUsedThisMonth($user),
            ],
        ];
    }

    /**
     * One email-quota story for UI (PlanStrip + Plan & usage).
     * PAYG uses Stripe billing period; otherwise calendar month.
     *
     * @param  array<string, mixed>|null  $paygPayload  from PaygMeterService::statusPayload
     * @param  array<string, mixed>|null  $usage        from PlanLimits::usage (avoids recompute)
     * @return array{
     *   used: int,
     *   limit: int|null,
     *   overage: int,
     *   remaining: int|null,
     *   period: string,
     *   period_label: string,
     *   period_start: mixed,
     *   period_end: mixed,
     *   at_limit_behavior: string,
     *   can_send_more: bool
     * }
     */
    public static function emailQuota(User $user, ?array $paygPayload = null, ?array $usage = null): array
    {
        $payg = $paygPayload ?? app(PaygMeterService::class)->statusPayload($user);
        $meter = $payg['meter'] ?? null;

        if (! empty($payg['payg_enabled']) && is_array($meter)) {
            $used = (int) ($meter['used_quantity'] ?? 0);
            $limit = (int) ($meter['included_quantity'] ?? 0);
            $overage = (int) ($meter['overage_quantity'] ?? 0);

            return [
                'used' => $used,
                'limit' => $limit > 0 ? $limit : null,
                'overage' => $overage,
                'remaining' => $limit > 0 ? max(0, $limit - $used) : null,
                'period' => 'billing_period',
                'period_label' => 'this billing period',
                'period_start' => $meter['period_start'] ?? null,
                'period_end' => $meter['period_end'] ?? null,
                'at_limit_behavior' => 'payg',
                'can_send_more' => empty($payg['payg_overage_blocked']),
            ];
        }

        $emails = ($usage ?? self::usage($user))['emails_this_month'];
        $used = (int) $emails['used'];
        $limit = $emails['limit'];
        $unlimited = $limit === null;

        return [
            'used' => $used,
            'limit' => $unlimited ? null : (int) $limit,
            'overage' => 0,
            'remaining' => $unlimited ? null : max(0, (int) $limit - $used),
            'period' => 'calendar_month',
            'period_label' => 'this month',
            'period_start' => null,
            'period_end' => null,
            'at_limit_behavior' => $unlimited ? 'unlimited' : 'block',
            'can_send_more' => $unlimited || $used < (int) $limit,
        ];
    }
}
