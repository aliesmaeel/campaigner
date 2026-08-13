<?php

namespace App\Support;

use App\Models\Campaign;
use App\Models\User;

/**
 * Derives first-send onboarding progress from existing account data.
 * Only dismiss state is stored on the user (ui_preferences).
 */
class FirstSendChecklist
{
    /**
     * @return array{
     *   visible: bool,
     *   dismissed: bool,
     *   complete: bool,
     *   completed_count: int,
     *   total_count: int,
     *   steps: list<array{id: string, label: string, done: bool, href: string|null}>
     * }
     */
    public static function for(User $user, ?int $workspaceId = null): array
    {
        $prefs = is_array($user->ui_preferences) ? $user->ui_preferences : [];
        $checklistPrefs = is_array($prefs['first_send_checklist'] ?? null)
            ? $prefs['first_send_checklist']
            : [];
        $dismissed = ! empty($checklistPrefs['dismissed_at']);

        $workspaceIds = $user->ownedWorkspaces()->pluck('id')
            ->merge($user->workspaces()->pluck('workspaces.id'))
            ->unique()
            ->values();

        $hasWorkspace = $workspaceIds->isNotEmpty();
        $domainVerified = (bool) $user->ses_verified;
        $hasContacts = PlanLimits::contactsUsed($user) > 0;

        $campaignQuery = Campaign::query()
            ->whereIn('workspace_id', $workspaceIds->all())
            ->where('status', 'sent');

        $hasTestSend = (clone $campaignQuery)->where('is_test', true)->exists();
        $hasCampaignSend = (clone $campaignQuery)->where('is_test', false)->exists();

        $wsPath = $workspaceId
            ? "/workspaces/{$workspaceId}"
            : ($workspaceIds->first() ? '/workspaces/'.$workspaceIds->first() : '/workspaces');

        $steps = [
            [
                'id' => 'workspace',
                'label' => 'Create a workspace',
                'done' => $hasWorkspace,
                'href' => '/workspaces',
            ],
            [
                'id' => 'domain',
                'label' => 'Verify your sending domain',
                'done' => $domainVerified,
                'href' => '/email-setup',
            ],
            [
                'id' => 'contacts',
                'label' => 'Add or import contacts',
                'done' => $hasContacts,
                'href' => $hasWorkspace ? "{$wsPath}/contacts" : '/workspaces',
            ],
            [
                'id' => 'test_email',
                'label' => 'Send a test email',
                'done' => $hasTestSend,
                'href' => $hasWorkspace ? "{$wsPath}/test-emails" : '/workspaces',
            ],
            [
                'id' => 'campaign',
                'label' => 'Send your first campaign',
                'done' => $hasCampaignSend,
                'href' => $hasWorkspace ? "{$wsPath}/campaigns" : '/workspaces',
            ],
        ];

        $completedCount = count(array_filter($steps, fn (array $s) => $s['done']));
        $totalCount = count($steps);
        $complete = $completedCount === $totalCount;

        return [
            'visible' => ! $dismissed && ! $complete && ! $user->isSuperAdmin(),
            'dismissed' => $dismissed,
            'complete' => $complete,
            'completed_count' => $completedCount,
            'total_count' => $totalCount,
            'steps' => $steps,
        ];
    }

    public static function dismiss(User $user): User
    {
        $prefs = is_array($user->ui_preferences) ? $user->ui_preferences : [];
        $prefs['first_send_checklist'] = array_merge(
            is_array($prefs['first_send_checklist'] ?? null) ? $prefs['first_send_checklist'] : [],
            ['dismissed_at' => now()->toIso8601String()],
        );
        $user->ui_preferences = $prefs;
        $user->save();

        return $user->fresh();
    }
}
