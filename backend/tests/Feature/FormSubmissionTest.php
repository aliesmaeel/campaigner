<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\FormSubmission;
use App\Models\WorkspaceApiKey;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FormSubmissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_rejects_invalid_api_key(): void
    {
        $this->postJson('/api/form-submissions', [
            'email' => 'form@example.com',
            'form_type' => 'newsletter',
            'gdpr_consent' => true,
        ], [
            'Authorization' => 'Bearer pk_live_bad',
        ])->assertUnauthorized();
    }

    public function test_creates_contact_from_form(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Embed');

        $this->postJson('/api/form-submissions', [
            'email' => 'form@example.com',
            'form_type' => 'newsletter',
            'gdpr_consent' => true,
            'first_name' => 'Form',
        ], [
            'Authorization' => 'Bearer '.$generated['plain_key'],
        ])
            ->assertCreated()
            ->assertJsonPath('success', true);

        $this->assertTrue(
            Contact::where('workspace_id', $workspace->id)->where('email', 'form@example.com')->exists()
        );
        $this->assertTrue(
            FormSubmission::where('workspace_id', $workspace->id)->exists()
        );
    }

    public function test_requires_gdpr_consent_field(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $generated = WorkspaceApiKey::generate($workspace, 'Embed');

        $this->postJson('/api/form-submissions', [
            'email' => 'form@example.com',
            'form_type' => 'newsletter',
        ], [
            'Authorization' => 'Bearer '.$generated['plain_key'],
        ])->assertStatus(422);
    }
}
