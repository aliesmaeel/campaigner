<?php

namespace Tests\Feature;

use App\Jobs\ProcessFormLifecycleStep;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\EmailTemplate;
use App\Models\FormLifecycleEnrollment;
use App\Models\FormLifecycleStep;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class FormAutomationTest extends TestCase
{
    use RefreshDatabase;

    private Workspace $workspace;

    private WorkspaceApiKey $apiKey;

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
        $this->apiKey = $generated['model'];
        $this->plainKey = $generated['plain_key'];
    }

    public function test_form_submission_applies_configured_tags(): void
    {
        $tag = ContactTag::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Website lead',
            'color' => '#6366f1',
        ]);

        $this->apiKey->update(['submission_tag_ids' => [$tag->id]]);

        $this->postJson('/api/form-submissions', [
            'email' => 'lead@example.com',
            'first_name' => 'Lead',
            'gdpr_consent' => true,
            'form_type' => 'contact_form',
        ], [
            'Authorization' => 'Bearer ' . $this->plainKey,
        ])->assertStatus(201);

        $contact = Contact::where('email', 'lead@example.com')->first();
        $this->assertTrue($contact->tags()->where('contact_tags.id', $tag->id)->exists());
    }

    public function test_form_submission_enrolls_contact_in_lifecycle(): void
    {
        Queue::fake();

        $template = EmailTemplate::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Welcome',
            'content_html' => '<p>Hello {{first_name}}</p>',
        ]);

        $this->apiKey->update([
            'lifecycle_from_name' => 'Acme',
            'lifecycle_from_email' => 'hello@example.com',
            'submission_tag_ids' => [],
        ]);

        FormLifecycleStep::create([
            'workspace_api_key_id' => $this->apiKey->id,
            'position' => 1,
            'name' => 'Welcome',
            'delay_days' => 0,
            'email_template_id' => $template->id,
            'subject' => 'Welcome!',
        ]);

        FormLifecycleStep::create([
            'workspace_api_key_id' => $this->apiKey->id,
            'position' => 2,
            'name' => 'Reminder',
            'delay_days' => 3,
            'email_template_id' => $template->id,
            'subject' => 'Just checking in',
        ]);

        $this->postJson('/api/form-submissions', [
            'email' => 'new@example.com',
            'first_name' => 'New',
            'gdpr_consent' => true,
            'form_type' => 'contact_form',
        ], [
            'Authorization' => 'Bearer ' . $this->plainKey,
        ])->assertStatus(201);

        $this->assertDatabaseHas('form_lifecycle_enrollments', [
            'workspace_api_key_id' => $this->apiKey->id,
            'status' => 'active',
            'next_step_position' => 1,
        ]);

        Queue::assertPushed(ProcessFormLifecycleStep::class, function ($job) {
            return $job->stepPosition === 1;
        });
    }

    public function test_api_key_update_syncs_lifecycle_steps(): void
    {
        $user = $this->workspace->owner;
        $template = EmailTemplate::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Welcome',
            'content_html' => '<p>Hi</p>',
        ]);

        $response = $this->actingAs($user)->putJson(
            "/api/workspaces/{$this->workspace->id}/api-keys/{$this->apiKey->id}",
            [
                'submission_tag_ids' => [],
                'lifecycle_from_name' => 'Acme',
                'lifecycle_from_email' => 'hello@example.com',
                'lifecycle_steps' => [
                    [
                        'name' => 'Welcome',
                        'delay_days' => 0,
                        'email_template_id' => $template->id,
                        'subject' => 'Welcome!',
                    ],
                ],
            ]
        );

        $response->assertOk();
        $this->assertEquals(1, FormLifecycleStep::where('workspace_api_key_id', $this->apiKey->id)->count());
    }

    public function test_lifecycle_send_blocked_when_monthly_email_limit_reached(): void
    {
        $owner = $this->workspace->owner;
        $plan = \App\Models\Plan::create([
            'name' => 'Tiny',
            'slug' => 'tiny-test-' . uniqid(),
            'price_cents' => 0,
            'contacts_limit' => 100,
            'emails_per_month_limit' => 1,
            'workspaces_limit' => 1,
            'is_active' => true,
        ]);
        $owner->update(['plan_id' => $plan->id, 'subscription_status' => 'active']);
        $owner->ses_verified = true;
        $owner->ses_domain = 'example.com';
        $owner->save();

        $template = EmailTemplate::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Welcome',
            'content_html' => '<p>Hello</p>',
        ]);

        $enrollment = \App\Models\FormLifecycleEnrollment::create([
            'workspace_id' => $this->workspace->id,
            'workspace_api_key_id' => $this->apiKey->id,
            'contact_id' => Contact::create([
                'workspace_id' => $this->workspace->id,
                'email' => 'existing@example.com',
                'subscribed_at' => now(),
            ])->id,
            'next_step_position' => 1,
            'status' => 'active',
        ]);

        $step = FormLifecycleStep::create([
            'workspace_api_key_id' => $this->apiKey->id,
            'position' => 1,
            'name' => 'Welcome',
            'delay_days' => 0,
            'email_template_id' => $template->id,
            'subject' => 'Hi',
        ]);

        \App\Models\FormLifecycleSend::create([
            'form_lifecycle_enrollment_id' => $enrollment->id,
            'form_lifecycle_step_id' => $step->id,
            'contact_id' => $enrollment->contact_id,
            'email' => 'existing@example.com',
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        $this->apiKey->update([
            'lifecycle_from_name' => 'Acme',
            'lifecycle_from_email' => 'hello@example.com',
        ]);

        $contact = Contact::create([
            'workspace_id' => $this->workspace->id,
            'email' => 'blocked@example.com',
            'subscribed_at' => now(),
        ]);

        $blockedEnrollment = \App\Models\FormLifecycleEnrollment::create([
            'workspace_id' => $this->workspace->id,
            'workspace_api_key_id' => $this->apiKey->id,
            'contact_id' => $contact->id,
            'next_step_position' => 1,
            'status' => 'active',
        ]);

        (new ProcessFormLifecycleStep($blockedEnrollment->id, 1))->handle();

        $this->assertDatabaseHas('form_lifecycle_sends', [
            'form_lifecycle_enrollment_id' => $blockedEnrollment->id,
            'status' => 'failed',
        ]);
        $this->assertEquals('cancelled', $blockedEnrollment->fresh()->status);
    }
}
