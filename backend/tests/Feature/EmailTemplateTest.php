<?php

namespace Tests\Feature;

use App\Models\EmailTemplate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class EmailTemplateTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_and_list_templates(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/email-templates", [
                'name' => 'Welcome',
                'content_html' => '<p>Welcome {{name}}</p>',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Welcome');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/email-templates")
            ->assertOk()
            ->assertJsonCount(1);
    }

    public function test_cannot_read_other_workspace_template(): void
    {
        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['user' => $userB, 'workspace' => $wsB] = $this->createUserWithWorkspace();

        $template = EmailTemplate::create([
            'workspace_id' => $wsA->id,
            'name' => 'Secret',
            'content_html' => '<p>x</p>',
            'category' => 'custom',
            'is_system' => false,
        ]);

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsA->id}/email-templates/{$template->id}")
            ->assertForbidden();

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsB->id}/email-templates")
            ->assertOk()
            ->assertJsonCount(0);
    }

    public function test_requires_content_html(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/email-templates", [
                'name' => 'Empty',
            ])
            ->assertStatus(422);
    }
}
