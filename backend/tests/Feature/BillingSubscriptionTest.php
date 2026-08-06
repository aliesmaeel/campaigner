<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Services\CommissionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Stripe\Checkout\Session as StripeSession;
use Stripe\Customer;
use Stripe\StripeClient;
use Tests\Concerns\SignsStripeWebhooks;
use Tests\TestCase;

class BillingSubscriptionTest extends TestCase
{
    use RefreshDatabase;
    use SignsStripeWebhooks;

    protected function tearDown(): void
    {
        Mockery::close();
        parent::tearDown();
    }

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

    public function test_checkout_returns_stripe_session_url(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $plan = Plan::create([
            'name' => 'Pro',
            'slug' => 'pro-'.uniqid(),
            'price_cents' => 4900,
            'currency' => 'usd',
            'contacts_limit' => 5000,
            'emails_per_month_limit' => 20000,
            'workspaces_limit' => 5,
            'is_active' => true,
            'stripe_price_id' => 'price_test_monthly',
        ]);

        $customers = Mockery::mock();
        $customers->shouldReceive('create')
            ->once()
            ->andReturn(Customer::constructFrom([
                'id' => 'cus_test_checkout',
                'object' => 'customer',
            ]));

        $sessions = Mockery::mock();
        $sessions->shouldReceive('create')
            ->once()
            ->andReturn(StripeSession::constructFrom([
                'id' => 'cs_test_123',
                'object' => 'checkout.session',
                'url' => 'https://checkout.stripe.com/c/pay/cs_test_123',
            ]));

        $checkout = Mockery::mock();
        $checkout->sessions = $sessions;

        $stripe = Mockery::mock(StripeClient::class);
        $stripe->shouldReceive('getService')
            ->with('customers')
            ->andReturn($customers);
        $stripe->shouldReceive('getService')
            ->with('checkout')
            ->andReturn($checkout);

        $this->app->instance(StripeClient::class, $stripe);

        $this->actingAsUser($user)
            ->postJson('/api/billing/checkout', [
                'plan_id' => $plan->id,
                'billing_interval' => 'month',
            ])
            ->assertOk()
            ->assertJsonPath('session_id', 'cs_test_123')
            ->assertJsonPath('url', 'https://checkout.stripe.com/c/pay/cs_test_123');

        $this->assertSame('cus_test_checkout', $user->fresh()->stripe_customer_id);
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

    public function test_webhook_rejects_invalid_signature(): void
    {
        config(['services.stripe.webhook_secret' => 'whsec_real']);

        $this->call(
            'POST',
            '/api/stripe/webhook',
            [],
            [],
            [],
            [
                'CONTENT_TYPE' => 'application/json',
                'HTTP_Stripe-Signature' => 't=1,v1=bad',
            ],
            json_encode(['type' => 'checkout.session.completed']),
        )->assertStatus(400);
    }

    public function test_checkout_session_completed_activates_subscription(): void
    {
        $this->mock(CommissionService::class, function ($mock) {
            $mock->shouldReceive('recordFromCheckout')->once();
        });

        ['user' => $user] = $this->createUserWithWorkspace();
        $plan = Plan::create([
            'name' => 'Growth',
            'slug' => 'growth-'.uniqid(),
            'price_cents' => 9900,
            'currency' => 'usd',
            'contacts_limit' => 10000,
            'emails_per_month_limit' => 50000,
            'workspaces_limit' => 10,
            'is_active' => true,
            'stripe_price_id' => 'price_growth',
        ]);

        $this->postStripeWebhook([
            'id' => 'evt_checkout_1',
            'object' => 'event',
            'type' => 'checkout.session.completed',
            'data' => [
                'object' => [
                    'id' => 'cs_completed_1',
                    'object' => 'checkout.session',
                    'customer' => 'cus_from_webhook',
                    'subscription' => 'sub_from_webhook',
                    'metadata' => [
                        'user_id' => (string) $user->id,
                        'plan_id' => (string) $plan->id,
                        'billing_interval' => 'month',
                    ],
                ],
            ],
        ])->assertOk()->assertJsonPath('received', true);

        $user->refresh();
        $this->assertSame('active', $user->subscription_status);
        $this->assertSame('cus_from_webhook', $user->stripe_customer_id);
        $this->assertSame('sub_from_webhook', $user->stripe_subscription_id);
        $this->assertSame($plan->id, $user->plan_id);
        $this->assertSame('month', $user->billing_interval);
    }

    public function test_subscription_deleted_marks_user_canceled(): void
    {
        $this->mock(CommissionService::class, function ($mock) {
            $mock->shouldReceive('voidPendingForCustomer')->once();
        });

        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill([
            'stripe_subscription_id' => 'sub_to_delete',
            'subscription_status' => 'active',
        ])->save();

        $this->postStripeWebhook([
            'id' => 'evt_sub_deleted',
            'object' => 'event',
            'type' => 'customer.subscription.deleted',
            'data' => [
                'object' => [
                    'id' => 'sub_to_delete',
                    'object' => 'subscription',
                    'status' => 'canceled',
                ],
            ],
        ])->assertOk();

        $this->assertSame('canceled', $user->fresh()->subscription_status);
    }

    public function test_invoice_payment_failed_blocks_payg_overage(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill([
            'stripe_customer_id' => 'cus_payg',
            'payg_enabled' => true,
            'payg_overage_blocked' => false,
        ])->save();

        $this->postStripeWebhook([
            'id' => 'evt_pay_fail',
            'object' => 'event',
            'type' => 'invoice.payment_failed',
            'data' => [
                'object' => [
                    'id' => 'in_fail',
                    'object' => 'invoice',
                    'customer' => 'cus_payg',
                ],
            ],
        ])->assertOk();

        $this->assertTrue((bool) $user->fresh()->payg_overage_blocked);
    }
}
