<?php

namespace Tests\Unit;

use App\Models\ContactTag;
use App\Models\EmailSuppression;
use App\Support\CampaignAudience;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CampaignAudienceTest extends TestCase
{
    use RefreshDatabase;

    public function test_count_includes_active_subscribed_contacts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'a@example.com']);
        $this->makeContact($workspace, ['email' => 'b@example.com']);
        $campaign = $this->makeCampaign($workspace, $user);

        $this->assertSame(2, CampaignAudience::count($campaign));
    }

    public function test_excludes_unsubscribed_and_inactive(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'ok@example.com']);
        $this->makeContact($workspace, [
            'email' => 'unsub@example.com',
            'unsubscribed_at' => now(),
            'is_active' => false,
        ]);
        $this->makeContact($workspace, [
            'email' => 'inactive@example.com',
            'is_active' => false,
            'subscribed_at' => now(),
        ]);
        $campaign = $this->makeCampaign($workspace, $user);

        $this->assertSame(1, CampaignAudience::count($campaign));
    }

    public function test_excludes_suppressed_emails(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'good@example.com']);
        $this->makeContact($workspace, ['email' => 'bad@example.com']);
        EmailSuppression::suppress('bad@example.com', 'hard_bounce');
        $campaign = $this->makeCampaign($workspace, $user);

        $this->assertSame(1, CampaignAudience::count($campaign));
        $this->assertSame(
            ['good@example.com'],
            CampaignAudience::query($campaign)->pluck('email')->all()
        );
    }

    public function test_tag_audience_filters_contacts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111',
        ]);
        $vip = $this->makeContact($workspace, ['email' => 'vip@example.com']);
        $this->makeContact($workspace, ['email' => 'plain@example.com']);
        $vip->tags()->attach($tag->id);

        $campaign = $this->makeCampaign($workspace, $user, [
            'audience_type' => 'tags',
            'audience_tag_ids' => [$tag->id],
        ]);

        $this->assertSame(1, CampaignAudience::count($campaign));
    }

    public function test_email_audience_counts_valid_addresses(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => ['one@example.com', 'bad', 'two@example.com', 'one@example.com'],
        ]);

        $this->assertSame(2, CampaignAudience::count($campaign));
    }
}
