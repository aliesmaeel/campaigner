<?php

namespace Tests\Feature;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SimulateSesEventCommandTest extends TestCase
{
    use RefreshDatabase;

    public function test_open_event_is_recorded_for_a_local_send(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'open-sim@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        $send = EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-sim-open',
            'sent_at' => now(),
        ]);

        $this->artisan('ses:simulate-event', [
            'event' => 'open',
            '--send' => $send->id,
        ])->assertSuccessful();

        $this->assertSame(1, EmailEngagementEvent::where('event_type', 'open')->count());
        $this->assertSame($send->id, EmailEngagementEvent::where('event_type', 'open')->value('email_send_id'));
    }

    public function test_command_refuses_unknown_events(): void
    {
        $this->artisan('ses:simulate-event', ['event' => 'send'])
            ->assertFailed();
    }
}
