<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AssistantAccessTest extends TestCase
{
    use RefreshDatabase;

    public function test_member_without_assistant_permission_is_forbidden(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/assistant/query", [
                'question' => 'How many opens last week?',
            ])
            ->assertForbidden();
    }

    public function test_owner_clear_pending_succeeds(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->deleteJson("/api/workspaces/{$workspace->id}/assistant/pending")
            ->assertOk();
    }

    public function test_query_requires_question(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/assistant/query", [])
            ->assertStatus(422);
    }
}
