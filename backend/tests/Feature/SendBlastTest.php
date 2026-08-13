<?php

namespace Tests\Feature;

use App\Jobs\SendBlast;
use App\Jobs\SendBlastChunk;
use App\Models\EmailSend;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class SendBlastTest extends TestCase
{
    use RefreshDatabase;

    public function test_aborts_to_failed_when_ses_not_verified(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'status' => 'draft',
            'sending_started_at' => now(),
        ]);

        (new SendBlast($campaign))->handle();

        $fresh = $campaign->fresh();
        $this->assertSame('failed', $fresh->status);
        $this->assertNotEmpty($fresh->failure_reason);
    }

    public function test_finalizes_failed_when_no_eligible_recipients(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'status' => 'draft',
            'sending_started_at' => now(),
        ]);

        (new SendBlast($campaign))->handle();

        $fresh = $campaign->fresh();
        $this->assertSame('failed', $fresh->status);
        $this->assertNotEmpty($fresh->failure_reason);
        Bus::assertNothingBatched();
    }

    public function test_dispatches_chunk_batch_for_eligible_contacts(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace, ['email' => 'one@example.com']);
        $this->makeContact($workspace, ['email' => 'two@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'draft',
            'sending_started_at' => now(),
        ]);

        (new SendBlast($campaign))->handle();

        $campaign->refresh();
        $this->assertSame('sending', $campaign->status);
        $this->assertSame(2, $campaign->total_recipients);

        Bus::assertBatched(function ($batch) {
            return ($batch->options['queue'] ?? null) === SendBlast::QUEUE
                && $batch->jobs->count() === 1
                && $batch->jobs->first() instanceof SendBlastChunk
                && count($batch->jobs->first()->contactIds) === 2
                && $batch->jobs->first()->queue === SendBlast::QUEUE;
        });
    }

    public function test_pages_audience_into_multiple_chunk_jobs(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);

        $count = SendBlast::CHUNK_SIZE + 5;
        for ($i = 0; $i < $count; $i++) {
            $this->makeContact($workspace, ['email' => "user{$i}@example.com"]);
        }

        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi {{first_name}}</p>',
            'status' => 'draft',
            'sending_started_at' => now(),
        ]);

        (new SendBlast($campaign))->handle();

        Bus::assertBatched(function ($batch) use ($count) {
            $expectedChunks = (int) ceil($count / SendBlast::CHUNK_SIZE);

            return ($batch->options['queue'] ?? null) === SendBlast::QUEUE
                && $batch->jobs->count() === $expectedChunks
                && $batch->jobs->every(fn ($job) => $job instanceof SendBlastChunk);
        });
    }

    public function test_skips_contacts_already_queued_or_sent(): void
    {
        Bus::fake();

        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $sent = $this->makeContact($workspace, ['email' => 'sent@example.com']);
        $pending = $this->makeContact($workspace, ['email' => 'pending@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'draft',
            'sending_started_at' => now(),
        ]);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $sent->id,
            'email' => $sent->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        (new SendBlast($campaign))->handle();

        Bus::assertBatched(function ($batch) use ($pending) {
            $job = $batch->jobs->first();

            return $job instanceof SendBlastChunk
                && $job->contactIds === [$pending->id];
        });
    }

    public function test_send_blast_job_uses_mail_queue(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user);

        $this->assertSame(SendBlast::QUEUE, (new SendBlast($campaign))->queue);
        $this->assertSame(SendBlast::QUEUE, (new SendBlastChunk($campaign, contactIds: [1]))->queue);
    }

    public function test_http_send_blocked_by_monthly_limit(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);

        $plan = \App\Models\Plan::create([
            'name' => 'Tiny',
            'slug' => 'tiny-http-'.uniqid(),
            'price_cents' => 100,
            'currency' => 'usd',
            'contacts_limit' => 100,
            'emails_per_month_limit' => 0,
            'workspaces_limit' => 1,
            'is_active' => true,
            'stripe_price_id' => 'price_tiny_http',
        ]);
        $user->forceFill([
            'plan_id' => $plan->id,
            'subscription_status' => 'active',
        ])->save();

        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'content_html' => '<p>Hi</p>',
        ]);

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/send")
            ->assertStatus(402)
            ->assertJsonPath('limit_reached', 'emails_per_month');
    }
}
