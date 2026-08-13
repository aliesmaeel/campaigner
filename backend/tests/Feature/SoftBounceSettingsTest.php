<?php

namespace Tests\Feature;

use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Models\User;
use App\Services\SesWebhookProcessor;
use App\Support\SoftBounceSettings;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SoftBounceSettingsTest extends TestCase
{
    use RefreshDatabase;

    public function test_non_admin_cannot_read_or_update_soft_bounce_settings(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);

        $this->actingAsUser($user)
            ->getJson('/api/admin/deliverability/soft-bounce-settings')
            ->assertForbidden();

        $this->actingAsUser($user)
            ->putJson('/api/admin/deliverability/soft-bounce-settings', [
                'threshold' => 1,
                'window_days' => 30,
                'cooldown_days' => 30,
            ])
            ->assertForbidden();
    }

    public function test_super_admin_can_read_and_update_soft_bounce_settings(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAsUser($admin)
            ->getJson('/api/admin/deliverability/soft-bounce-settings')
            ->assertOk()
            ->assertJson([
                'threshold' => 2,
                'window_days' => 14,
                'cooldown_days' => 7,
            ]);

        $this->actingAsUser($admin)
            ->putJson('/api/admin/deliverability/soft-bounce-settings', [
                'threshold' => 1,
                'window_days' => 30,
                'cooldown_days' => 30,
            ])
            ->assertOk()
            ->assertJsonPath('settings.threshold', 1)
            ->assertJsonPath('settings.window_days', 30)
            ->assertJsonPath('settings.cooldown_days', 30);

        $this->assertSame([
            'threshold' => 1,
            'window_days' => 30,
            'cooldown_days' => 30,
        ], SoftBounceSettings::get());
    }

    public function test_configured_threshold_one_triggers_cooldown_on_first_transient_bounce(): void
    {
        SoftBounceSettings::update([
            'threshold' => 1,
            'window_days' => 30,
            'cooldown_days' => 30,
        ]);

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'once-month@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-soft-cfg-1',
            'sent_at' => now(),
        ]);

        app(SesWebhookProcessor::class)->handleNotification([
            'eventType' => 'Bounce',
            'mail' => ['messageId' => 'ses-msg-soft-cfg-1'],
            'bounce' => [
                'bounceType' => 'Transient',
                'bounceSubType' => 'MailboxFull',
                'bouncedRecipients' => [
                    ['emailAddress' => 'once-month@example.com'],
                ],
            ],
        ]);

        $this->assertTrue(EmailSuppression::isSuppressed('once-month@example.com'));
        $row = EmailSuppression::where('email', 'once-month@example.com')->first();
        $this->assertSame(EmailSuppression::REASON_SOFT_BOUNCE, $row->reason);
        $this->assertNotNull($row->expires_at);
        $this->assertTrue($row->expires_at->greaterThan(now()->addDays(29)));
        $this->assertTrue((bool) $contact->fresh()->is_active);
    }
}
