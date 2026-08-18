<?php

namespace Tests\Concerns;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceUser;
use App\Support\Permissions;

trait InteractsWithWorkspaces
{
    /**
     * @param  list<string>|null  $permissions  Explicit permission overrides (non-owner roles).
     * @return array{user: User, workspace: Workspace, membership: WorkspaceUser}
     */
    protected function createUserWithWorkspace(
        string $role = 'owner',
        ?array $permissions = null,
        ?string $workspaceName = null,
    ): array {
        $user = User::factory()->create();
        $workspace = Workspace::factory()->create([
            'owner_id' => $user->id,
            'name' => $workspaceName ?? 'Test Workspace',
        ]);

        $membership = WorkspaceUser::create([
            'user_id' => $user->id,
            'workspace_id' => $workspace->id,
            'role' => $role,
            'permissions' => $permissions,
            'joined_at' => now(),
        ]);

        return compact('user', 'workspace', 'membership');
    }

    /**
     * Add a non-owner member to an existing workspace.
     *
     * @param  list<string>|null  $permissions
     * @return array{user: User, membership: WorkspaceUser}
     */
    protected function addWorkspaceMember(
        Workspace $workspace,
        string $role = 'member',
        ?array $permissions = null,
    ): array {
        $user = User::factory()->create();
        $membership = WorkspaceUser::create([
            'user_id' => $user->id,
            'workspace_id' => $workspace->id,
            'role' => $role,
            'permissions' => $permissions,
            'joined_at' => now(),
        ]);

        return compact('user', 'membership');
    }

    protected function actingAsUser(User $user): static
    {
        return $this->actingAs($user, 'sanctum');
    }

    /** Mark the account owner as SES-verified so campaigns can be sent. */
    protected function enableSending(User $owner, string $domain = 'example.com'): void
    {
        $owner->forceFill([
            'ses_domain' => $domain,
            'ses_verified' => true,
            'ses_sender_email' => 'noreply@'.$domain,
            'ses_sender_name' => 'SwiftCampaign Test',
        ])->save();
    }

    protected function makeContact(Workspace $workspace, array $overrides = []): Contact
    {
        return Contact::factory()->create(array_merge([
            'workspace_id' => $workspace->id,
        ], $overrides));
    }

    protected function makeCampaign(Workspace $workspace, User $user, array $overrides = []): Campaign
    {
        return Campaign::factory()->create(array_merge([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
        ], $overrides));
    }

    /** @param  list<string>  $extra */
    protected function memberPermissions(array $extra = []): array
    {
        return array_values(array_unique(array_merge(
            Permissions::defaultsForRole('member'),
            $extra,
        )));
    }
}
