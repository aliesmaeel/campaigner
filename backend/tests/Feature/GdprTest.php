<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Tests\TestCase;

class GdprTest extends TestCase
{
    use RefreshDatabase;

    public function test_public_access_request_requires_valid_payload(): void
    {
        $this->postJson('/api/gdpr/access-request', [])
            ->assertStatus(422);
    }

    public function test_public_access_request_succeeds(): void
    {
        Mail::fake();
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'subject@example.com']);

        $this->postJson('/api/gdpr/access-request', [
            'email' => 'subject@example.com',
            'workspace_id' => $workspace->id,
        ])
            ->assertOk()
            ->assertJsonPath('success', true);
    }

    public function test_workspace_gdpr_settings_readable_by_owner(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/gdpr/settings")
            ->assertOk()
            ->assertJsonStructure(['require_gdpr_consent', 'gdpr_consent_text', 'privacy_policy_url']);
    }

    public function test_owner_can_update_gdpr_settings(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/gdpr/settings", [
                'require_gdpr_consent' => true,
                'gdpr_consent_text' => 'I agree to the privacy policy.',
            ])
            ->assertOk();

        $this->assertTrue((bool) $workspace->fresh()->require_gdpr_consent);
    }

    public function test_invalid_verification_token_returns_404(): void
    {
        $this->getJson('/api/gdpr/verify/not-a-real-token/status')
            ->assertNotFound();
    }
}
