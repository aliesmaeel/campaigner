<?php

namespace Tests\Feature;

use App\Jobs\SendBlast;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Services\Rss\NewsletterRssService;
use App\Services\Rss\RssFeedException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class NewsletterTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $overrides
     */
    private function makeNewsletter($workspace, $user, array $overrides = []): Newsletter
    {
        return Newsletter::create(array_merge([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'NL',
            'subject' => 'Sub',
            'from_name' => 'NL',
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'content_source' => 'manual',
            'audience_type' => 'all',
            'frequency' => 'weekly',
            'day_of_week' => 1,
            'send_time' => '09:00',
            'timezone' => 'UTC',
            'status' => 'active',
            'runs_count' => 0,
        ], $overrides));
    }

    public function test_owner_can_create_newsletter(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters", [
                'name' => 'Weekly Digest',
                'subject' => 'This week',
                'from_name' => 'Digest',
                'from_email' => 'digest@example.com',
                'content_html' => '<p>Hello</p>',
                'frequency' => 'weekly',
                'day_of_week' => 1,
                'send_time' => '09:00',
                'timezone' => 'UTC',
                'status' => 'paused',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Weekly Digest');
    }

    public function test_send_now_requires_verified_ses(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $newsletter = $this->makeNewsletter($workspace, $user, [
            'from_email' => 'nl@example.com',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/send-now")
            ->assertStatus(422)
            ->assertJsonFragment(['ses_not_verified' => true]);
    }

    public function test_send_now_queues_blast_for_manual_newsletter(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace);
        $newsletter = $this->makeNewsletter($workspace, $user);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/send-now")
            ->assertOk()
            ->assertJsonFragment(['message' => 'Newsletter queued for sending'])
            ->assertJsonPath('recipients', 1);

        Bus::assertDispatched(SendBlast::class, fn (SendBlast $job) => $job->queue === SendBlast::QUEUE);
        $this->assertSame(1, NewsletterRun::where('newsletter_id', $newsletter->id)->count());
    }

    public function test_send_now_rejects_empty_audience(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $newsletter = $this->makeNewsletter($workspace, $user);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/send-now")
            ->assertStatus(422)
            ->assertJsonPath('recipients', 0);
    }

    public function test_send_now_rss_requires_feed_url(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace);
        $newsletter = $this->makeNewsletter($workspace, $user, [
            'content_source' => 'rss',
            'rss_feed_url' => null,
            'content_html' => null,
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/send-now")
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'RSS feed URL is required before sending.']);
    }

    public function test_test_feed_returns_rss_errors(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $newsletter = $this->makeNewsletter($workspace, $user, [
            'content_source' => 'rss',
            'rss_feed_url' => 'https://example.com/feed.xml',
        ]);

        $this->mock(NewsletterRssService::class, function ($mock) {
            $mock->shouldReceive('previewFeed')
                ->once()
                ->andThrow(new RssFeedException('Feed unreachable'));
        });

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/test-feed", [
                'rss_feed_url' => 'https://example.com/feed.xml',
            ])
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'Feed unreachable']);
    }

    public function test_pause_and_resume(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $newsletter = $this->makeNewsletter($workspace, $user, [
            'status' => 'active',
            'next_run_at' => now()->addDay(),
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/pause")
            ->assertOk()
            ->assertJsonPath('status', 'paused');

        $this->assertNull($newsletter->fresh()->next_run_at);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/resume")
            ->assertOk()
            ->assertJsonPath('status', 'active');

        $this->assertNotNull($newsletter->fresh()->next_run_at);
    }

    public function test_lists_newsletters_for_workspace(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeNewsletter($workspace, $user, [
            'frequency' => 'monthly',
            'day_of_month' => 1,
            'send_time' => '10:00',
            'status' => 'paused',
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/newsletters")
            ->assertOk()
            ->assertJsonPath('total', 1);
    }
}
