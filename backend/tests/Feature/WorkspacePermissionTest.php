<?php

namespace Tests\Feature;

use App\Support\Permissions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class WorkspacePermissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_member_cannot_send_campaigns_by_default(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($owner);
        $campaign = $this->makeCampaign($workspace, $owner);
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertForbidden();
    }

    public function test_member_with_send_permission_can_send(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($owner);
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $owner, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Go</p>',
        ]);

        ['user' => $member] = $this->addWorkspaceMember(
            $workspace,
            'member',
            $this->memberPermissions([Permissions::CAMPAIGNS_SEND]),
        );

        \Illuminate\Support\Facades\Bus::fake();

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertOk();
    }

    public function test_member_cannot_escalate_own_permissions(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member, 'membership' => $membership] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->putJson("/api/workspaces/{$workspace->id}/members/{$membership->id}/permissions", [
                'permissions' => Permissions::all(),
            ])
            ->assertForbidden();
    }

    public function test_cross_workspace_access_denied(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['workspace' => $wsB] = $this->createUserWithWorkspace();
        $this->makeContact($wsB);

        $this->actingAsUser($userA)
            ->getJson("/api/workspaces/{$wsB->id}/contacts")
            ->assertForbidden();

        $this->actingAsUser($userA)
            ->getJson("/api/workspaces/{$wsA->id}/contacts")
            ->assertOk();
    }
}
