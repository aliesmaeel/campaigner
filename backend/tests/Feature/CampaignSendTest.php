<?php

namespace Tests\Feature;

use App\Jobs\SendBlast;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class CampaignSendTest extends TestCase
{
    use RefreshDatabase;

    public function test_send_requires_verified_ses_domain(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertStatus(422)
            ->assertJsonFragment(['ses_not_verified' => true]);
    }

    public function test_send_queues_blast_when_ready(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'draft',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertOk()
            ->assertJsonFragment(['recipients' => 1]);

        Bus::assertDispatched(SendBlast::class, fn (SendBlast $job) => $job->queue === SendBlast::QUEUE);
        $this->assertNotNull($campaign->fresh()->sending_started_at);
    }

    public function test_send_rejects_campaign_without_content(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'content_html' => null,
            'from_email' => 'noreply@example.com',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'Email has no content. Please design your email first.']);
    }

    public function test_schedule_sets_campaign_to_scheduled(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, [
            'content_html' => '<p>Later</p>',
        ]);

        $when = now()->addDay()->setTimezone('UTC')->format('Y-m-d H:i:s');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/schedule", [
                'scheduled_at' => $when,
                'timezone' => 'UTC',
            ])
            ->assertOk()
            ->assertJsonFragment(['message' => 'Campaign scheduled successfully']);

        $this->assertSame('scheduled', $campaign->fresh()->status);
    }

    public function test_non_member_cannot_send(): void
    {
        ['user' => $owner, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($owner);
        $campaign = $this->makeCampaign($workspace, $owner);
        $stranger = \App\Models\User::factory()->create();

        $this->actingAsUser($stranger)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertForbidden();
    }
}
