<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\WorkspaceApiKey;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ApiContactIngestTest extends TestCase
{
    use RefreshDatabase;

    public function test_rejects_invalid_api_key(): void
    {
        $this->postJson('/api/contacts', [
            'email' => 'a@b.com',
        ], [
            'Authorization' => 'Bearer pk_live_invalid',
        ])->assertUnauthorized();
    }

    public function test_creates_contact_with_valid_key(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Zapier');

        $this->postJson('/api/contacts', [
            'email' => 'zap@example.com',
            'first_name' => 'Zap',
            'last_name' => 'Ier',
            'gdpr_consent' => true,
        ], [
            'Authorization' => 'Bearer '.$generated['plain_key'],
        ])
            ->assertCreated();

        $this->assertTrue(
            Contact::where('workspace_id', $workspace->id)->where('email', 'zap@example.com')->exists()
        );
    }

    public function test_owner_can_create_api_key(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/api-keys", [
                'name' => 'Website form',
            ])
            ->assertCreated()
            ->assertJsonStructure(['key', 'plain_key']);
    }

    public function test_member_without_integrations_write_cannot_create_key(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/api-keys", [
                'name' => 'Nope',
            ])
            ->assertForbidden();
    }
}
