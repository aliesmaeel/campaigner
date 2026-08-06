<?php

namespace Tests\Feature;

use App\Models\ContactDataRequest;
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

    public function test_public_delete_request_succeeds(): void
    {
        Mail::fake();
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'delete-me@example.com']);

        $this->postJson('/api/gdpr/delete-request', [
            'email' => 'delete-me@example.com',
            'workspace_id' => $workspace->id,
        ])
            ->assertOk()
            ->assertJsonPath('success', true);

        $this->assertDatabaseHas('contact_data_requests', [
            'workspace_id' => $workspace->id,
            'email' => 'delete-me@example.com',
            'request_type' => 'deletion',
            'status' => 'pending',
        ]);
    }

    public function test_verify_access_returns_contact_export(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, [
            'email' => 'export@example.com',
            'first_name' => 'Export',
        ]);

        $plain = 'access-token-'.uniqid();
        ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $contact->email,
            'request_type' => 'access',
            'status' => 'pending',
            'verification_token' => hash('sha256', $plain),
            'expires_at' => now()->addDays(7),
        ]);

        $this->postJson("/api/gdpr/verify/{$plain}")
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.contact.email', 'export@example.com')
            ->assertJsonPath('data.contact.first_name', 'Export');

        $this->assertDatabaseHas('contact_data_requests', [
            'email' => 'export@example.com',
            'status' => 'completed',
        ]);
    }

    public function test_verify_deletion_removes_contact(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'gone@example.com']);

        $plain = 'delete-token-'.uniqid();
        ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $contact->email,
            'request_type' => 'deletion',
            'status' => 'pending',
            'verification_token' => hash('sha256', $plain),
            'expires_at' => now()->addDays(7),
        ]);

        $this->postJson("/api/gdpr/verify/{$plain}")
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('deleted', true);

        $this->assertDatabaseMissing('contacts', ['id' => $contact->id]);
    }

    public function test_verify_rejects_expired_token(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'old@example.com']);

        $plain = 'expired-token';
        ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => 'old@example.com',
            'request_type' => 'access',
            'status' => 'pending',
            'verification_token' => hash('sha256', $plain),
            'expires_at' => now()->subDay(),
        ]);

        $this->postJson("/api/gdpr/verify/{$plain}")
            ->assertStatus(400);
    }

    public function test_verification_status_for_pending_request(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $plain = 'status-token';
        ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => 'status@example.com',
            'request_type' => 'access',
            'status' => 'pending',
            'verification_token' => hash('sha256', $plain),
            'expires_at' => now()->addDays(3),
        ]);

        $this->getJson("/api/gdpr/verify/{$plain}/status")
            ->assertOk()
            ->assertJsonPath('status', 'pending')
            ->assertJsonPath('request_type', 'access');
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
