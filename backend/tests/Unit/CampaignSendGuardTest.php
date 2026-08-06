<?php

namespace Tests\Unit;

use App\Models\EmailSend;
use App\Models\Plan;
use App\Support\CampaignSendGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CampaignSendGuardTest extends TestCase
{
    use RefreshDatabase;

    public function test_blocks_when_ses_not_verified(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user);

        $this->assertSame('ses_not_verified', CampaignSendGuard::blockReason($workspace, $campaign));
    }

    public function test_blocks_when_no_recipients(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
        ]);

        $this->assertSame('no_recipients', CampaignSendGuard::blockReason($workspace, $campaign));
    }

    public function test_blocks_when_monthly_limit_exceeded(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);

        $plan = Plan::create([
            'name' => 'Tiny',
            'slug' => 'tiny-'.uniqid(),
            'price_cents' => 100,
            'currency' => 'usd',
            'contacts_limit' => 100,
            'emails_per_month_limit' => 1,
            'workspaces_limit' => 1,
            'is_active' => true,
            'stripe_price_id' => 'price_tiny',
        ]);
        $user->forceFill([
            'plan_id' => $plan->id,
            'subscription_status' => 'active',
        ])->save();

        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
            'status' => 'sent',
        ]);
        $contact = $this->makeContact($workspace);
        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        $next = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
        ]);
        $this->makeContact($workspace, ['email' => 'another@example.com']);

        $this->assertSame('monthly_limit', CampaignSendGuard::blockReason($workspace, $next));
        $info = CampaignSendGuard::monthlyLimitInfo($workspace, $next);
        $this->assertNotNull($info);
        $this->assertSame(1, $info['used']);
        $this->assertSame(1, $info['limit']);
    }

    public function test_allows_send_when_verified_with_audience(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user);
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@example.com',
        ]);

        $this->assertNull(CampaignSendGuard::blockReason($workspace, $campaign));
    }

    public function test_blocks_from_email_domain_mismatch(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->enableSending($user, 'example.com');
        $this->makeContact($workspace);
        $campaign = $this->makeCampaign($workspace, $user, [
            'from_email' => 'noreply@other.com',
        ]);

        $this->assertSame('from_email_mismatch', CampaignSendGuard::blockReason($workspace, $campaign));
    }
}
