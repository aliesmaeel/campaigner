<?php

namespace App\Support;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Models\User;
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
        $isPaid = $plan && $user->subscription_status === 'active';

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
            // Free / trial / canceled — fall back to free defaults.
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
        $workspaceIds = $user->ownedWorkspaces()->pluck('id');
        if ($workspaceIds->isEmpty()) return 0;

        $start = Carbon::now()->startOfMonth();
        return (int) EmailSend::whereHas('campaign', fn ($q) => $q->whereIn('workspace_id', $workspaceIds))
            ->where('created_at', '>=', $start)
            ->count();
    }

    public static function recipientsForCampaign(Campaign $campaign): int
    {
        return CampaignAudience::count($campaign);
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
            ],
        ];
    }
}
