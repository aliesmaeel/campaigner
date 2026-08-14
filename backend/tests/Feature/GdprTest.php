<?php

namespace Tests\Feature;

use App\Models\ContactConsent;
use App\Models\ContactDataRequest;
use App\Models\EmailEngagementEvent;
use App\Models\FormSubmission;
use App\Models\FormSubmissionBlock;
use App\Models\GdprAuditLog;
use App\Models\GdprRetentionPolicy;
use App\Models\PurchaseEvent;
use App\Services\GdprService;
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

    public function test_verify_deletion_erases_related_personal_data_without_logging_pii(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, [
            'email' => 'maya@example.com',
            'first_name' => 'Maya',
            'last_name' => 'Reed',
            'phone' => '555-0100',
        ]);
        $keeper = $this->makeContact($workspace, ['email' => 'keep@example.com']);

        ContactConsent::create([
            'contact_id' => $contact->id,
            'workspace_id' => $workspace->id,
            'consent_type' => 'marketing',
            'granted' => true,
            'consented_at' => now(),
        ]);

        $submission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'form_type' => 'newsletter',
            'raw_data' => ['email' => $contact->email, 'first_name' => 'Maya'],
            'normalized_data' => ['email' => $contact->email, 'first_name' => 'Maya'],
            'ip_address' => '203.0.113.10',
            'gdpr_consent' => true,
        ]);
        $keptSubmission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $keeper->id,
            'form_type' => 'newsletter',
            'raw_data' => ['email' => $keeper->email],
            'normalized_data' => ['email' => $keeper->email],
            'gdpr_consent' => true,
        ]);

        FormSubmissionBlock::create([
            'workspace_id' => $workspace->id,
            'block_reason' => 'email_rate_limit',
            'blocked_value' => $contact->email,
            'request_data' => ['email' => $contact->email, 'name' => 'Maya'],
            'http_status' => '429',
            'blocked_at' => now(),
        ]);

        $purchase = PurchaseEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'amount_cents' => 1999,
            'currency' => 'USD',
            'order_id' => 'ord-maya-1',
            'occurred_at' => now(),
            'raw_data' => ['email' => $contact->email, 'sku' => 'hoodie'],
        ]);

        $engagement = EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'open',
            'occurred_at' => now(),
            'ip_address' => '203.0.113.10',
        ]);

        ContactDataRequest::create([
            'workspace_id' => $workspace->id,
            'email' => $contact->email,
            'request_type' => 'access',
            'status' => 'completed',
            'verification_token' => hash('sha256', 'old-access-'.uniqid()),
            'expires_at' => now()->addDay(),
            'completed_at' => now(),
            'response_data' => ['contact' => ['email' => $contact->email, 'first_name' => 'Maya']],
        ]);

        GdprAuditLog::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'action' => 'data_accessed',
            'details' => [
                'email' => $contact->email,
                'data' => $contact->toArray(),
            ],
            'triggered_by' => 'system',
        ]);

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
            ->assertJsonPath('deleted', true);

        $this->assertDatabaseMissing('contacts', ['id' => $contact->id]);
        $this->assertDatabaseHas('contacts', ['id' => $keeper->id]);
        $this->assertDatabaseMissing('form_submissions', ['id' => $submission->id]);
        $this->assertDatabaseHas('form_submissions', ['id' => $keptSubmission->id]);
        $this->assertDatabaseMissing('purchase_events', ['id' => $purchase->id]);
        $this->assertDatabaseMissing('email_engagement_events', ['id' => $engagement->id]);
        $this->assertDatabaseMissing('contact_consents', ['contact_id' => $contact->id]);
        $this->assertDatabaseMissing('form_submission_blocks', [
            'workspace_id' => $workspace->id,
            'blocked_value' => 'maya@example.com',
        ]);

        $this->assertDatabaseHas('contact_data_requests', [
            'email' => 'maya@example.com',
            'request_type' => 'access',
            'response_data' => null,
        ]);

        $deletedLog = GdprAuditLog::query()
            ->where('workspace_id', $workspace->id)
            ->where('action', 'data_deleted')
            ->latest('id')
            ->first();

        $this->assertNotNull($deletedLog);
        $this->assertSame(1, $deletedLog->details['form_submissions_deleted'] ?? null);
        $this->assertArrayNotHasKey('email', $deletedLog->details);
        $this->assertArrayNotHasKey('data', $deletedLog->details);
        $this->assertStringNotContainsString('maya@example.com', json_encode($deletedLog->details));
        $this->assertStringNotContainsString('555-0100', json_encode($deletedLog->details));

        $oldAccessLog = GdprAuditLog::query()
            ->where('workspace_id', $workspace->id)
            ->where('action', 'data_accessed')
            ->first();
        $this->assertNotNull($oldAccessLog);
        $this->assertArrayNotHasKey('email', $oldAccessLog->details ?? []);
        $this->assertArrayNotHasKey('data', $oldAccessLog->details ?? []);
    }

    public function test_retention_delete_also_removes_form_submissions(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, [
            'email' => 'stale@example.com',
        ]);
        $contact->timestamps = false;
        $contact->updated_at = now()->subYears(3);
        $contact->save();

        $submission = FormSubmission::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'form_type' => 'newsletter',
            'raw_data' => ['email' => $contact->email],
            'normalized_data' => ['email' => $contact->email],
            'gdpr_consent' => true,
        ]);

        GdprRetentionPolicy::create([
            'workspace_id' => $workspace->id,
            'policy_type' => 'inactive_contact',
            'retention_days' => 365,
            'is_active' => true,
            'effective_from' => now()->subYear(),
        ]);

        $deleted = app(GdprService::class)->applyRetentionPolicies();

        $this->assertSame(1, $deleted);
        $this->assertDatabaseMissing('contacts', ['id' => $contact->id]);
        $this->assertDatabaseMissing('form_submissions', ['id' => $submission->id]);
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
