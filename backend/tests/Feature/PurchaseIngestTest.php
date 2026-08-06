<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailEngagementEvent;
use App\Models\PurchaseEvent;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use App\Services\CampaignEngagementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

class PurchaseIngestTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{workspace: Workspace, plainKey: string, contact: Contact, campaign: Campaign}
     */
    private function setupWorkspaceWithClick(): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::create([
            'name' => 'Shop WS',
            'slug' => 'shop-ws-'.uniqid(),
            'owner_id' => $user->id,
        ]);
        $generated = WorkspaceApiKey::generate($workspace, 'Zapier');
        $contact = Contact::create([
            'workspace_id' => $workspace->id,
            'email' => 'buyer@example.com',
            'is_active' => true,
            'subscribed_at' => now(),
        ]);
        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Sale',
            'subject' => 'Sale',
            'from_name' => 'Shop',
            'from_email' => 'shop@example.com',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'sent_at' => now()->subDay(),
            'total_recipients' => 1,
            'sent_count' => 1,
        ]);

        EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => 'click',
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'occurred_at' => Carbon::now()->subDays(2),
        ]);

        return [
            'workspace' => $workspace,
            'plainKey' => $generated['plain_key'],
            'contact' => $contact,
            'campaign' => $campaign,
        ];
    }

    public function test_rejects_invalid_api_key(): void
    {
        $this->postJson('/api/purchases', [
            'email' => 'a@b.com',
            'amount' => 10,
        ], [
            'Authorization' => 'Bearer pk_live_invalid',
        ])->assertStatus(401);
    }

    public function test_rejects_missing_amount(): void
    {
        ['plainKey' => $key, 'contact' => $contact] = $this->setupWorkspaceWithClick();

        $this->postJson('/api/purchases', [
            'email' => $contact->email,
            'order_id' => 'ORD-NO-AMT',
        ], [
            'Authorization' => 'Bearer '.$key,
            'Accept' => 'application/json',
        ])->assertStatus(422);
    }

    public function test_creates_and_attributes_purchase(): void
    {
        ['plainKey' => $key, 'campaign' => $campaign, 'contact' => $contact] = $this->setupWorkspaceWithClick();

        $res = $this->postJson('/api/purchases', [
            'email' => $contact->email,
            'amount' => 49.99,
            'currency' => 'usd',
            'order_id' => 'ORD-1',
            'source' => 'shopify',
        ], [
            'Authorization' => 'Bearer '.$key,
            'Accept' => 'application/json',
        ]);

        $res->assertCreated()
            ->assertJsonPath('success', true)
            ->assertJsonPath('attributed_campaign_id', $campaign->id)
            ->assertJsonPath('amount_cents', 4999)
            ->assertJsonPath('currency', 'USD');

        $this->assertDatabaseHas('purchase_events', [
            'order_id' => 'ORD-1',
            'attributed_campaign_id' => $campaign->id,
            'amount_cents' => 4999,
        ]);
    }

    public function test_order_id_is_idempotent(): void
    {
        ['plainKey' => $key, 'contact' => $contact] = $this->setupWorkspaceWithClick();

        $payload = [
            'email' => $contact->email,
            'amount' => 20,
            'order_id' => 'ORD-DUP',
        ];
        $headers = [
            'Authorization' => 'Bearer '.$key,
            'Accept' => 'application/json',
        ];

        $first = $this->postJson('/api/purchases', $payload, $headers);
        $first->assertCreated();

        $second = $this->postJson('/api/purchases', $payload, $headers);
        $second->assertOk()
            ->assertJsonPath('purchase_id', $first->json('purchase_id'))
            ->assertJsonPath('created', false);

        $this->assertSame(1, PurchaseEvent::where('order_id', 'ORD-DUP')->count());
    }

    public function test_engagement_summary_includes_revenue(): void
    {
        ['campaign' => $campaign, 'contact' => $contact] = $this->setupWorkspaceWithClick();

        PurchaseEvent::create([
            'workspace_id' => $campaign->workspace_id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'amount_cents' => 2500,
            'currency' => 'USD',
            'order_id' => 'ORD-R',
            'occurred_at' => now(),
            'source' => 'zapier',
            'attributed_campaign_id' => $campaign->id,
        ]);

        $summary = app(CampaignEngagementService::class)->summary($campaign);

        $this->assertSame(1, $summary['purchases']);
        $this->assertSame(2500, $summary['revenue_cents']);
        $this->assertSame('USD', $summary['revenue_currency']);
        $this->assertSame(['USD' => 2500], $summary['revenue_by_currency']);
    }
}
