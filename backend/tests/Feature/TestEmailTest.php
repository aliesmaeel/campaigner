<?php

namespace Tests\Feature;

use App\Jobs\SendBlast;
use App\Models\Campaign;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class TestEmailTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_test_email(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/test-emails", [
                'name' => 'Preview send',
                'subject' => 'Hello',
                'from_name' => 'Sender',
                'from_email' => 'noreply@example.com',
            ])
            ->assertCreated()
            ->assertJsonPath('is_test', true)
            ->assertJsonPath('audience_type', 'emails');
    }

    public function test_send_requires_verified_ses(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => ['you@example.com'],
            'content_html' => '<p>Hi</p>',
            'from_email' => 'noreply@example.com',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/test-emails/{$campaign->id}/send")
            ->assertStatus(422)
            ->assertJsonFragment(['ses_not_verified' => true]);
    }

    public function test_send_queues_when_ready(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $campaign = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => ['you@example.com'],
            'content_html' => '<p>Hi</p>',
            'from_email' => 'noreply@example.com',
            'status' => 'draft',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/test-emails/{$campaign->id}/send")
            ->assertOk()
            ->assertJsonPath('recipients', 1);

        Bus::assertDispatched(SendBlast::class, fn (SendBlast $job) => $job->queue === SendBlast::QUEUE);
    }

    public function test_send_rejects_empty_audience(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $campaign = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => [],
            'content_html' => '<p>Hi</p>',
            'from_email' => 'noreply@example.com',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/test-emails/{$campaign->id}/send")
            ->assertStatus(422);
    }

    public function test_regular_campaign_route_hides_test_emails(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $test = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => ['a@b.com'],
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$test->id}")
            ->assertNotFound();

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/test-emails/{$test->id}")
            ->assertOk()
            ->assertJsonPath('id', $test->id);
    }

    public function test_update_rejects_too_many_recipients(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, [
            'is_test' => true,
            'audience_type' => 'emails',
            'audience_emails' => ['a@example.com'],
        ]);

        $emails = [];
        for ($i = 0; $i < Campaign::MAX_TEST_RECIPIENTS + 1; $i++) {
            $emails[] = "user{$i}@example.com";
        }

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/test-emails/{$campaign->id}", [
                'audience_emails' => $emails,
            ])
            ->assertStatus(422);
    }
}
