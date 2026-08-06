<?php

namespace Tests\Feature;

use App\Models\Plan;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BillingSubscriptionTest extends TestCase
{
    use RefreshDatabase;

    public function test_billing_status_requires_auth(): void
    {
        $this->getJson('/api/billing/status')->assertUnauthorized();
    }

    public function test_owner_can_read_billing_status(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->getJson('/api/billing/status')
            ->assertOk()
            ->assertJsonStructure([
                'plan',
                'subscription_status',
                'usage',
                'payg',
            ]);
    }

    public function test_checkout_requires_valid_plan(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson('/api/billing/checkout', ['plan_id' => 999999])
            ->assertStatus(422);
    }

    public function test_checkout_rejects_plan_without_stripe_price(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $plan = Plan::create([
            'name' => 'Starter',
            'slug' => 'starter-'.uniqid(),
            'price_cents' => 2900,
            'currency' => 'usd',
            'contacts_limit' => 1000,
            'emails_per_month_limit' => 5000,
            'workspaces_limit' => 2,
            'is_active' => true,
            'stripe_price_id' => null,
            'stripe_annual_price_id' => null,
        ]);

        $this->actingAsUser($user)
            ->postJson('/api/billing/checkout', [
                'plan_id' => $plan->id,
                'billing_interval' => 'month',
            ])
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'Plan is not synced to Stripe yet for this billing period']);
    }

    public function test_cancel_without_subscription_returns_422(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson('/api/billing/cancel-at-period-end')
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'No active subscription to cancel.']);
    }

    public function test_member_without_billing_permission_cannot_checkout(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson('/api/billing/checkout', ['plan_id' => 1])
            ->assertForbidden();
    }
}
