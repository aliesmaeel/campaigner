<?php

namespace Tests\Unit;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\User;
use App\Models\Workspace;
use App\Services\PurchaseAttributionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PurchaseAttributionTest extends TestCase
{
    use RefreshDatabase;

    private function seedClickContext(): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::create([
            'name' => 'Attr WS',
            'slug' => 'attr-ws-'.uniqid(),
            'owner_id' => $user->id,
        ]);
        $contact = Contact::create([
            'workspace_id' => $workspace->id,
            'email' => 'buyer@example.com',
            'is_active' => true,
            'subscribed_at' => now(),
        ]);
        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Promo',
            'subject' => 'Hi',
            'from_name' => 'Store',
            'from_email' => 'store@example.com',
            'status' => 'sent',
            'audience_type' => 'all',
            'sent_at' => now()->subDays(2),
            'total_recipients' => 1,
            'sent_count' => 1,
        ]);

        return compact('user', 'workspace', 'contact', 'campaign');
    }

    public function test_picks_latest_campaign_click_inside_window(): void
    {
        ['workspace' => $workspace, 'contact' => $contact, 'campaign' => $campaign] = $this->seedClickContext();

        $olderCampaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $workspace->owner_id,
            'name' => 'Older',
            'subject' => 'Old',
            'from_name' => 'Store',
            'from_email' => 'store@example.com',
            'status' => 'sent',
            'audience_type' => 'all',
        ]);

        EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'click',
            'sendable_type' => 'campaign',
            'sendable_id' => $olderCampaign->id,
            'occurred_at' => Carbon::parse('2026-08-01 10:00:00'),
        ]);

        $latest = EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'click',
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'occurred_at' => Carbon::parse('2026-08-03 15:00:00'),
        ]);

        $attr = app(PurchaseAttributionService::class)->attributeCampaignClick(
            (int) $workspace->id,
            (int) $contact->id,
            $contact->email,
            Carbon::parse('2026-08-05 12:00:00'),
        );

        $this->assertNotNull($attr);
        $this->assertSame((int) $campaign->id, $attr['campaign_id']);
        $this->assertSame((int) $latest->id, $attr['click_event_id']);
    }

    public function test_ignores_clicks_outside_window(): void
    {
        ['workspace' => $workspace, 'contact' => $contact, 'campaign' => $campaign] = $this->seedClickContext();

        EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'click',
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'occurred_at' => Carbon::parse('2026-07-20 10:00:00'),
        ]);

        $attr = app(PurchaseAttributionService::class)->attributeCampaignClick(
            (int) $workspace->id,
            (int) $contact->id,
            $contact->email,
            Carbon::parse('2026-08-05 12:00:00'),
        );

        $this->assertNull($attr);
    }

    public function test_ignores_non_campaign_sendables(): void
    {
        ['workspace' => $workspace, 'contact' => $contact] = $this->seedClickContext();

        EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'click',
            'sendable_type' => 'newsletter_run',
            'sendable_id' => 999,
            'occurred_at' => Carbon::parse('2026-08-04 10:00:00'),
        ]);

        $attr = app(PurchaseAttributionService::class)->attributeCampaignClick(
            (int) $workspace->id,
            (int) $contact->id,
            $contact->email,
            Carbon::parse('2026-08-05 12:00:00'),
        );

        $this->assertNull($attr);
    }
}
