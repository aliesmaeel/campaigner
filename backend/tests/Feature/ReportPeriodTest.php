<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ReportPeriodTest extends TestCase
{
    use RefreshDatabase;

    public function test_engagement_can_be_filtered_by_from_and_to_dates(): void
    {
        ['user' => $user, 'workspace' => $workspace, 'campaign' => $campaign] = $this->setupSentCampaign();

        $this->recordOpen($workspace, $campaign, 'early@example.com', '2026-07-31 12:00:00');
        $this->recordOpen($workspace, $campaign, 'mid@example.com', '2026-08-10 12:00:00');
        $this->recordOpen($workspace, $campaign, 'late@example.com', '2026-09-01 12:00:00');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement")
            ->assertOk()
            ->assertJsonPath('summary.opens', 3)
            ->assertJsonPath('summary.unique_opens', 3)
            ->assertJsonPath('period.from', null)
            ->assertJsonPath('period.to', null);

        $filtered = $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement?from=2026-08-01&to=2026-08-31")
            ->assertOk()
            ->assertJsonPath('summary.opens', 1)
            ->assertJsonPath('summary.unique_opens', 1);

        $this->assertStringStartsWith('2026-08-01', (string) $filtered->json('period.from'));
        $this->assertStringStartsWith('2026-08-31', (string) $filtered->json('period.to'));
    }

    public function test_rejects_end_date_before_start_date(): void
    {
        ['user' => $user, 'workspace' => $workspace, 'campaign' => $campaign] = $this->setupSentCampaign();

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement?from=2026-08-10&to=2026-08-01")
            ->assertStatus(422)
            ->assertJsonValidationErrors(['to']);
    }

    public function test_open_export_respects_date_window(): void
    {
        ['user' => $user, 'workspace' => $workspace, 'campaign' => $campaign] = $this->setupSentCampaign();
        $this->recordOpen($workspace, $campaign, 'early@example.com', '2026-07-31 12:00:00');
        $this->recordOpen($workspace, $campaign, 'mid@example.com', '2026-08-10 12:00:00');

        $csv = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/export?type=opens&from=2026-08-01&to=2026-08-31")
            ->assertOk()
            ->streamedContent();

        $this->assertStringContainsString('mid@example.com', $csv);
        $this->assertStringNotContainsString('early@example.com', $csv);
    }

    public function test_delivery_problems_respect_date_window(): void
    {
        ['user' => $user, 'workspace' => $workspace, 'campaign' => $campaign] = $this->setupSentCampaign();

        $oldFail = EmailSend::create([
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'workspace_id' => $workspace->id,
            'email' => 'old-fail@example.com',
            'status' => 'failed',
            'error' => 'old',
        ]);
        $oldFail->forceFill([
            'created_at' => '2026-07-01 10:00:00',
            'updated_at' => '2026-07-01 10:00:00',
        ])->save();

        $newFail = EmailSend::create([
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'workspace_id' => $workspace->id,
            'email' => 'new-fail@example.com',
            'status' => 'failed',
            'error' => 'new',
        ]);
        $newFail->forceFill([
            'created_at' => '2026-08-12 10:00:00',
            'updated_at' => '2026-08-12 10:00:00',
        ])->save();

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/delivery-problems?type=failed&from=2026-08-01&to=2026-08-31")
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.email', 'new-fail@example.com');
    }

    public function test_period_report_aggregates_campaigns_sent_in_the_window(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $july = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'July blast',
            'subject' => 'July',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>July</p>',
            'content_fingerprint' => 'july-design',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 1,
            'sent_count' => 1,
            'sent_at' => '2026-07-15 10:00:00',
        ]);
        $august = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'August blast',
            'subject' => 'August',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>August</p>',
            'content_fingerprint' => 'august-design',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 1,
            'sent_count' => 1,
            'sent_at' => '2026-08-12 10:00:00',
        ]);

        $this->recordOpen($workspace, $july, 'july@example.com', '2026-07-16 12:00:00');
        $this->recordOpen($workspace, $august, 'august@example.com', '2026-08-13 12:00:00');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/engagement/period")
            ->assertStatus(422);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/engagement/period?from=2026-08-01&to=2026-08-31")
            ->assertOk()
            ->assertJsonPath('summary.opens', 1)
            ->assertJsonPath('summary.campaign_count', 1)
            ->assertJsonPath('campaigns.0.id', $august->id)
            ->assertJsonMissing(['name' => 'July blast']);
    }

    public function test_newsletter_engagement_filters_runs_by_sent_at(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $newsletter = Newsletter::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Weekly',
            'subject' => 'Hi',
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
            'runs_count' => 2,
        ]);

        NewsletterRun::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'newsletter_id' => $newsletter->id,
            'name' => 'July send',
            'subject' => 'Hi',
            'from_name' => 'NL',
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'total_recipients' => 1,
            'sent_count' => 1,
            'sent_at' => '2026-07-15 09:00:00',
        ]);
        $august = NewsletterRun::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'newsletter_id' => $newsletter->id,
            'name' => 'August send',
            'subject' => 'Hi',
            'from_name' => 'NL',
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'total_recipients' => 1,
            'sent_count' => 1,
            'sent_at' => '2026-08-12 09:00:00',
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/newsletters/{$newsletter->id}/engagement?from=2026-08-01&to=2026-08-31")
            ->assertOk()
            ->assertJsonPath('summary.runs', 1)
            ->assertJsonPath('runs.0.run_id', $august->id)
            ->assertJsonPath('runs.0.name', 'August send');
    }

    /**
     * @return array{user: \App\Models\User, workspace: \App\Models\Workspace, campaign: Campaign}
     */
    private function setupSentCampaign(): array
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Launch',
            'subject' => 'Hello',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 3,
            'sent_count' => 3,
            'sent_at' => '2026-08-01 10:00:00',
        ]);

        return compact('user', 'workspace', 'campaign');
    }

    private function recordOpen($workspace, Campaign $campaign, string $email, string $occurredAt): void
    {
        EmailEngagementEvent::create([
            'workspace_id' => $workspace->id,
            'email' => $email,
            'event_type' => 'open',
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'occurred_at' => $occurredAt,
        ]);
    }
}
