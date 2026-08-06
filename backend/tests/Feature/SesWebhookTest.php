<?php

namespace Tests\Feature;

use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Services\SesWebhookProcessor;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SesWebhookTest extends TestCase
{
    use RefreshDatabase;

    public function test_rejects_invalid_sns_envelope(): void
    {
        $this->postJson('/api/webhooks/ses', ['not' => 'sns'])
            ->assertStatus(400)
            ->assertJsonFragment(['error' => 'invalid sns envelope']);
    }

    public function test_rejects_empty_body(): void
    {
        $this->call('POST', '/api/webhooks/ses', [], [], [], [
            'CONTENT_TYPE' => 'application/json',
        ], 'not-json')
            ->assertStatus(400);
    }

    public function test_permanent_bounce_suppresses_email_and_deactivates_contact(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'bounce@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $send = EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-bounce-1',
            'sent_at' => now(),
        ]);

        app(SesWebhookProcessor::class)->handleNotification([
            'eventType' => 'Bounce',
            'mail' => ['messageId' => 'ses-msg-bounce-1'],
            'bounce' => [
                'bounceType' => 'Permanent',
                'bounceSubType' => 'General',
                'bouncedRecipients' => [
                    [
                        'emailAddress' => 'bounce@example.com',
                        'diagnosticCode' => '550 user unknown',
                    ],
                ],
            ],
        ]);

        $this->assertTrue(EmailSuppression::isSuppressed('bounce@example.com'));
        $this->assertSame('bounced', $send->fresh()->status);
        $this->assertFalse((bool) $contact->fresh()->is_active);
    }

    public function test_complaint_suppresses_and_unsubscribes(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'spam@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-complaint-1',
            'sent_at' => now(),
        ]);

        app(SesWebhookProcessor::class)->handleNotification([
            'eventType' => 'Complaint',
            'mail' => ['messageId' => 'ses-msg-complaint-1'],
            'complaint' => [
                'complaintFeedbackType' => 'abuse',
                'timestamp' => now()->toIso8601String(),
                'complainedRecipients' => [
                    ['emailAddress' => 'spam@example.com'],
                ],
            ],
        ]);

        $this->assertTrue(EmailSuppression::isSuppressed('spam@example.com'));
        $contact->refresh();
        $this->assertFalse((bool) $contact->is_active);
        $this->assertNotNull($contact->unsubscribed_at);
    }
}
