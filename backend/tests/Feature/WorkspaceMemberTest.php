<?php

namespace Tests\Feature;

use App\Jobs\SendWorkspaceInvitation;
use App\Models\User;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceUser;
use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class WorkspaceMemberTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_workspace(): void
    {
        $user = User::factory()->create();

        $this->actingAsUser($user)
            ->postJson('/api/workspaces', ['name' => 'Acme Mail'])
            ->assertCreated()
            ->assertJsonPath('name', 'Acme Mail');

        $this->assertDatabaseHas('workspace_users', [
            'user_id' => $user->id,
            'role' => 'owner',
        ]);
    }

    public function test_owner_can_invite_member(): void
    {
        Bus::fake([SendWorkspaceInvitation::class]);
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/members/invite", [
                'email' => 'teammate@example.com',
                'role' => 'member',
            ])
            ->assertCreated()
            ->assertJsonPath('email', 'teammate@example.com');

        Bus::assertDispatched(SendWorkspaceInvitation::class);
    }

    public function test_accept_invite_adds_membership(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $invitee = User::factory()->create(['email' => 'invitee@example.com']);

        $invitation = WorkspaceInvitation::create([
            'workspace_id' => $workspace->id,
            'email' => $invitee->email,
            'role' => 'member',
            'token' => 'accept-token-123',
            'expires_at' => now()->addDays(7),
        ]);

        $this->actingAsUser($invitee)
            ->postJson('/api/workspaces/invitations/accept', [
                'token' => $invitation->token,
            ])
            ->assertOk();

        $this->assertTrue(
            WorkspaceUser::where('workspace_id', $workspace->id)
                ->where('user_id', $invitee->id)
                ->exists()
        );
    }

    public function test_non_member_cannot_list_members(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $stranger = User::factory()->create();

        $this->actingAsUser($stranger)
            ->getJson("/api/workspaces/{$workspace->id}/members")
            ->assertForbidden();
    }

    public function test_owner_can_revoke_pending_invitation(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $invitation = WorkspaceInvitation::create([
            'workspace_id' => $workspace->id,
            'email' => 'pending@example.com',
            'role' => 'member',
            'token' => 'revoke-token-abc',
            'expires_at' => now()->addDays(7),
        ]);

        $this->actingAsUser($user)
            ->deleteJson("/api/workspaces/{$workspace->id}/members/invitations/{$invitation->id}")
            ->assertOk()
            ->assertJsonFragment(['message' => 'Invitation revoked']);

        $this->assertDatabaseMissing('workspace_invitations', ['id' => $invitation->id]);
    }

    public function test_cannot_revoke_invitation_from_another_workspace(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['workspace' => $wsB] = $this->createUserWithWorkspace();

        $invitation = WorkspaceInvitation::create([
            'workspace_id' => $wsB->id,
            'email' => 'other@example.com',
            'role' => 'member',
            'token' => 'cross-ws-token',
            'expires_at' => now()->addDays(7),
        ]);

        $this->actingAsUser($userA)
            ->deleteJson("/api/workspaces/{$wsA->id}/members/invitations/{$invitation->id}")
            ->assertNotFound();
    }

    public function test_owner_can_change_member_role(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        ['membership' => $membership] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($owner)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$membership->id}", [
                'role' => 'admin',
            ])
            ->assertOk()
            ->assertJsonPath('role', 'admin');

        $this->assertSame('admin', $membership->fresh()->role);
    }

    public function test_admin_cannot_change_owner_role(): void
    {
        ['user' => $owner, 'workspace' => $workspace, 'membership' => $ownerMembership] = $this->createUserWithWorkspace();
        ['user' => $admin] = $this->addWorkspaceMember($workspace, 'admin');

        $this->actingAsUser($admin)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$ownerMembership->id}", [
                'role' => 'member',
            ])
            ->assertForbidden()
            ->assertJsonFragment(['message' => 'Cannot change owner role']);

        $this->assertSame('owner', $ownerMembership->fresh()->role);
        $this->assertSame($owner->id, $ownerMembership->fresh()->user_id);
    }

    public function test_owner_can_set_and_reset_member_permission_overrides(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        ['membership' => $membership] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($owner)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$membership->id}/permissions", [
                'permissions' => [
                    Permissions::CONTACTS_READ,
                    Permissions::CAMPAIGNS_SEND,
                ],
            ])
            ->assertOk()
            ->assertJsonPath('permissions_overridden', true);

        $this->assertEqualsCanonicalizing(
            [Permissions::CONTACTS_READ, Permissions::CAMPAIGNS_SEND],
            $membership->fresh()->permissions,
        );

        $this->actingAsUser($owner)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$membership->id}/permissions", [
                'permissions' => null,
            ])
            ->assertOk()
            ->assertJsonPath('permissions_overridden', false);

        $this->assertNull($membership->fresh()->permissions);
    }

    public function test_owner_permissions_cannot_be_modified(): void
    {
        ['user' => $owner, 'workspace' => $workspace, 'membership' => $ownerMembership] = $this->createUserWithWorkspace();

        $this->actingAsUser($owner)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$ownerMembership->id}/permissions", [
                'permissions' => [Permissions::CONTACTS_READ],
            ])
            ->assertForbidden()
            ->assertJsonFragment(['message' => 'Owner permissions cannot be modified']);
    }
}
