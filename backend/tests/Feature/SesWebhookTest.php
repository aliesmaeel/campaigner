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

    public function test_transient_bounce_applies_cooldown_after_threshold(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'soft@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'bounced',
            'bounce_type' => 'Transient',
            'bounce_sub_type' => 'MailboxFull',
            'ses_message_id' => 'ses-msg-soft-0',
            'sent_at' => now()->subDay(),
            'created_at' => now()->subDay(),
        ]);

        $send = EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-soft-1',
            'sent_at' => now(),
        ]);

        app(SesWebhookProcessor::class)->handleNotification([
            'eventType' => 'Bounce',
            'mail' => ['messageId' => 'ses-msg-soft-1'],
            'bounce' => [
                'bounceType' => 'Transient',
                'bounceSubType' => 'MailboxFull',
                'bouncedRecipients' => [
                    [
                        'emailAddress' => 'soft@example.com',
                        'diagnosticCode' => '452 mailbox full',
                    ],
                ],
            ],
        ]);

        $this->assertSame('bounced', $send->fresh()->status);
        $this->assertTrue(EmailSuppression::isSuppressed('soft@example.com'));
        $row = EmailSuppression::where('email', 'soft@example.com')->first();
        $this->assertSame(EmailSuppression::REASON_SOFT_BOUNCE, $row->reason);
        $this->assertNotNull($row->expires_at);
        $this->assertTrue($row->expires_at->isFuture());
        // Soft cool-down does not deactivate the contact permanently.
        $this->assertTrue((bool) $contact->fresh()->is_active);
    }

    public function test_single_transient_bounce_does_not_suppress(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'once@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-soft-once',
            'sent_at' => now(),
        ]);

        app(SesWebhookProcessor::class)->handleNotification([
            'eventType' => 'Bounce',
            'mail' => ['messageId' => 'ses-msg-soft-once'],
            'bounce' => [
                'bounceType' => 'Transient',
                'bounceSubType' => 'General',
                'bouncedRecipients' => [
                    ['emailAddress' => 'once@example.com'],
                ],
            ],
        ]);

        $this->assertFalse(EmailSuppression::isSuppressed('once@example.com'));
    }

    public function test_expired_soft_bounce_cooldown_is_not_active(): void
    {
        EmailSuppression::create([
            'email' => 'expired@example.com',
            'reason' => EmailSuppression::REASON_SOFT_BOUNCE,
            'first_seen_at' => now()->subDays(10),
            'last_seen_at' => now()->subDays(10),
            'expires_at' => now()->subDay(),
        ]);

        $this->assertFalse(EmailSuppression::isSuppressed('expired@example.com'));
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

    public function test_duplicate_bounce_does_not_reprocess_side_effects(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'dup-bounce@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $send = EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-dup-bounce',
            'sent_at' => now(),
        ]);

        $payload = [
            'eventType' => 'Bounce',
            'mail' => ['messageId' => 'ses-msg-dup-bounce'],
            'bounce' => [
                'bounceType' => 'Permanent',
                'bounceSubType' => 'General',
                'timestamp' => '2026-12-24T09:00:00.000Z',
                'bouncedRecipients' => [
                    [
                        'emailAddress' => 'dup-bounce@example.com',
                        'diagnosticCode' => '550 user unknown',
                    ],
                ],
            ],
        ];

        $processor = app(SesWebhookProcessor::class);
        $processor->handleNotification($payload);
        $processor->handleNotification($payload);

        $this->assertTrue(EmailSuppression::isSuppressed('dup-bounce@example.com'));
        $this->assertSame('bounced', $send->fresh()->status);
        $this->assertFalse((bool) $contact->fresh()->is_active);
        $this->assertSame(1, \App\Models\SesEventReceipt::count());
    }
}
