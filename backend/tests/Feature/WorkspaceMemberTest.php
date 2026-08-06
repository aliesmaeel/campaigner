<?php

namespace Tests\Feature;

use App\Jobs\SendWorkspaceInvitation;
use App\Models\User;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceUser;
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
}
