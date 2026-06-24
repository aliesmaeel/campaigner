<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FormSubmissionTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    private string $plainKey;

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        $this->workspace = Workspace::create([
            'name' => 'Test Workspace',
            'slug' => 'test-ws',
            'owner_id' => $user->id,
            'require_gdpr_consent' => true,
        ]);

        $generated = WorkspaceApiKey::generate($this->workspace, 'Contact Form');
        $this->plainKey = $generated['plain_key'];
    }

    public function test_form_submission_with_first_and_last_name(): void
    {
        $response = $this->postJson('/api/form-submissions', [
            'email' => 'john@example.com',
            'first_name' => 'John',
            'last_name' => 'Doe',
            'phone' => '555-1234',
            'gdpr_consent' => true,
            'gdpr_consent_version' => '1.0',
            'form_type' => 'contact_form',
        ], [
            'Authorization' => 'Bearer ' . $this->plainKey,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('name_format', 'first_last');

        $contact = Contact::first();
        $this->assertEquals('John', $contact->first_name);
        $this->assertEquals('Doe', $contact->last_name);
        $this->assertEquals('555-1234', $contact->phone);
        $this->assertNotNull($contact->consents()->first());
    }

    public function test_form_submission_with_single_name_field(): void
    {
        $response = $this->postJson('/api/form-submissions', [
            'email' => 'jane@example.com',
            'name' => 'Jane Smith',
            'gdpr_consent' => true,
            'form_type' => 'newsletter',
        ], [
            'Authorization' => 'Bearer ' . $this->plainKey,
        ]);

        $response->assertStatus(201);

        $contact = Contact::first();
        $this->assertEquals('Jane', $contact->first_name);
        $this->assertEquals('Smith', $contact->last_name);
    }

    public function test_rejects_without_gdpr_consent(): void
    {
        $response = $this->postJson('/api/form-submissions', [
            'email' => 'no@example.com',
            'name' => 'No Consent',
            'gdpr_consent' => false,
            'form_type' => 'contact_form',
        ], [
            'Authorization' => 'Bearer ' . $this->plainKey,
        ]);

        $response->assertStatus(400)
            ->assertJsonPath('field', 'gdpr_consent');
    }

    public function test_rejects_invalid_api_key(): void
    {
        $response = $this->postJson('/api/form-submissions', [
            'email' => 'test@example.com',
            'gdpr_consent' => true,
            'form_type' => 'contact_form',
        ], [
            'Authorization' => 'Bearer pk_live_invalid',
        ]);

        $response->assertStatus(401);
    }
}
