<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\EmailEngagementEvent;
use App\Models\Segment;
use App\Models\User;
use App\Models\Workspace;
use App\Support\CampaignAudience;
use App\Support\SegmentRuleEvaluator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

class SegmentAudienceTest extends TestCase
{
    use RefreshDatabase;

    private User $user;
    private Workspace $workspace;
    private Campaign $campaign;

    protected function setUp(): void
    {
        parent::setUp();

        $this->user = User::factory()->create();
        $this->workspace = Workspace::create([
            'name' => 'Test WS',
            'slug' => 'test-ws',
            'owner_id' => $this->user->id,
        ]);
        $this->campaign = Campaign::create([
            'workspace_id' => $this->workspace->id,
            'user_id' => $this->user->id,
            'name' => 'Welcome',
            'subject' => 'Hello',
            'from_name' => 'Test',
            'from_email' => 'test@example.com',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
        ]);
    }

    private function makeContact(string $email, array $attrs = []): Contact
    {
        return Contact::create(array_merge([
            'workspace_id' => $this->workspace->id,
            'email' => $email,
            'is_active' => true,
            'subscribed_at' => now()->subDays(30),
            'unsubscribed_at' => null,
        ], $attrs));
    }

    private function recordEvent(Contact $contact, string $type, array $attrs = []): EmailEngagementEvent
    {
        return EmailEngagementEvent::create(array_merge([
            'workspace_id' => $this->workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'event_type' => $type,
            'sendable_type' => 'campaign',
            'sendable_id' => $this->campaign->id,
            'occurred_at' => now()->subDays(2),
        ], $attrs));
    }

    private function audienceCampaign(array $rules): Campaign
    {
        $segment = Segment::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Seg ' . uniqid(),
            'rules' => $rules,
        ]);

        return Campaign::create([
            'workspace_id' => $this->workspace->id,
            'user_id' => $this->user->id,
            'name' => 'Blast',
            'subject' => 'Subj',
            'from_name' => 'Test',
            'from_email' => 'test@example.com',
            'status' => 'draft',
            'audience_type' => 'segment',
            'audience_segment_id' => $segment->id,
            'is_test' => false,
        ]);
    }

    public function test_opened_campaign_but_did_not_click(): void
    {
        $openedOnly = $this->makeContact('open@example.com');
        $openedAndClicked = $this->makeContact('both@example.com');
        $never = $this->makeContact('never@example.com');

        $this->recordEvent($openedOnly, 'open');
        $this->recordEvent($openedAndClicked, 'open');
        $this->recordEvent($openedAndClicked, 'click');

        $blast = $this->audienceCampaign([
            'match' => 'all',
            'conditions' => [
                [
                    'type' => 'campaign_engagement',
                    'campaign_id' => $this->campaign->id,
                    'event' => 'open',
                    'operator' => 'did',
                ],
                [
                    'type' => 'campaign_engagement',
                    'campaign_id' => $this->campaign->id,
                    'event' => 'click',
                    'operator' => 'did_not',
                ],
            ],
        ]);

        $emails = CampaignAudience::query($blast)->pluck('email')->sort()->values()->all();
        $this->assertSame(['open@example.com'], $emails);
        $this->assertSame(1, CampaignAudience::count($blast));
    }

    public function test_clicked_any_link_in_last_30_days(): void
    {
        $recent = $this->makeContact('recent@example.com');
        $old = $this->makeContact('old@example.com');
        $none = $this->makeContact('none@example.com');

        $this->recordEvent($recent, 'click', ['occurred_at' => now()->subDays(5)]);
        $this->recordEvent($old, 'click', ['occurred_at' => now()->subDays(45)]);

        $blast = $this->audienceCampaign([
            'match' => 'all',
            'conditions' => [
                [
                    'type' => 'engagement_window',
                    'event' => 'click',
                    'operator' => 'did',
                    'within_days' => 30,
                ],
            ],
        ]);

        $emails = CampaignAudience::query($blast)->pluck('email')->sort()->values()->all();
        $this->assertSame(['recent@example.com'], $emails);
    }

    public function test_subscribed_in_last_7_days(): void
    {
        $this->makeContact('new@example.com', ['subscribed_at' => now()->subDays(2)]);
        $this->makeContact('old@example.com', ['subscribed_at' => now()->subDays(20)]);

        $blast = $this->audienceCampaign([
            'match' => 'all',
            'conditions' => [
                ['type' => 'subscribed', 'within_days' => 7],
            ],
        ]);

        $emails = CampaignAudience::query($blast)->pluck('email')->sort()->values()->all();
        $this->assertSame(['new@example.com'], $emails);
    }

    public function test_never_opened_anything(): void
    {
        $opened = $this->makeContact('opened@example.com');
        $never = $this->makeContact('never@example.com');
        $this->recordEvent($opened, 'open');

        $blast = $this->audienceCampaign([
            'match' => 'all',
            'conditions' => [
                [
                    'type' => 'engagement_window',
                    'event' => 'open',
                    'operator' => 'never',
                ],
            ],
        ]);

        $emails = CampaignAudience::query($blast)->pluck('email')->sort()->values()->all();
        $this->assertSame(['never@example.com'], $emails);
    }

    public function test_match_any_ors_conditions(): void
    {
        $tagged = $this->makeContact('tag@example.com');
        $clicked = $this->makeContact('click@example.com');
        $neither = $this->makeContact('neither@example.com');

        $tag = ContactTag::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'VIP',
            'color' => '#111111',
        ]);
        $tagged->tags()->attach($tag->id);
        $this->recordEvent($clicked, 'click', ['occurred_at' => now()->subDay()]);

        $blast = $this->audienceCampaign([
            'match' => 'any',
            'conditions' => [
                [
                    'type' => 'tag',
                    'operator' => 'has_any',
                    'tag_ids' => [$tag->id],
                ],
                [
                    'type' => 'engagement_window',
                    'event' => 'click',
                    'operator' => 'did',
                    'within_days' => 30,
                ],
            ],
        ]);

        $emails = CampaignAudience::query($blast)->pluck('email')->sort()->values()->all();
        $this->assertSame(['click@example.com', 'tag@example.com'], $emails);
        $this->assertNotContains('neither@example.com', $emails);
    }

    public function test_missing_segment_yields_zero_recipients(): void
    {
        $this->makeContact('a@example.com');

        $segment = Segment::create([
            'workspace_id' => $this->workspace->id,
            'name' => 'Temporary',
            'rules' => [
                'match' => 'all',
                'conditions' => [
                    ['type' => 'subscribed', 'within_days' => 7],
                ],
            ],
        ]);

        $blast = Campaign::create([
            'workspace_id' => $this->workspace->id,
            'user_id' => $this->user->id,
            'name' => 'Orphan',
            'subject' => 'Subj',
            'from_name' => 'Test',
            'from_email' => 'test@example.com',
            'status' => 'draft',
            'audience_type' => 'segment',
            'audience_segment_id' => $segment->id,
            'is_test' => false,
        ]);

        $segment->delete();
        $blast->refresh();

        $this->assertNull($blast->audience_segment_id);
        $this->assertSame(0, CampaignAudience::count($blast));
        $this->assertStringContainsString('missing or was deleted', CampaignAudience::zeroRecipientsMessage($blast));
    }

    public function test_validate_rejects_empty_conditions(): void
    {
        $this->expectException(ValidationException::class);
        SegmentRuleEvaluator::validate(['match' => 'all', 'conditions' => []], $this->workspace->id);
    }
}
