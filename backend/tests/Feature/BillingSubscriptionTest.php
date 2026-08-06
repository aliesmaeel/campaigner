<?php

namespace Tests\Feature;

use App\Models\Plan;
use App\Services\CommissionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Stripe\Checkout\Session as StripeSession;
use Stripe\Customer;
use Stripe\Invoice;
use Stripe\StripeClient;
use Stripe\Subscription;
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

    public function test_active_subscriber_can_upgrade_immediately(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $starter = Plan::create([
            'name' => 'Starter',
            'slug' => 'starter-'.uniqid(),
            'price_cents' => 1900,
            'currency' => 'usd',
            'contacts_limit' => 1000,
            'emails_per_month_limit' => 5000,
            'workspaces_limit' => 1,
            'is_active' => true,
            'stripe_price_id' => 'price_starter',
        ]);
        $pro = Plan::create([
            'name' => 'Pro',
            'slug' => 'pro-'.uniqid(),
            'price_cents' => 4900,
            'currency' => 'usd',
            'contacts_limit' => 5000,
            'emails_per_month_limit' => 20000,
            'workspaces_limit' => 5,
            'is_active' => true,
            'stripe_price_id' => 'price_pro',
        ]);

        $periodEnd = now()->addMonth()->timestamp;
        $user->forceFill([
            'plan_id' => $starter->id,
            'billing_interval' => 'month',
            'stripe_customer_id' => 'cus_upgrade',
            'stripe_subscription_id' => 'sub_upgrade',
            'subscription_status' => 'active',
            'current_period_end' => now()->addMonth(),
            'next_plan_id' => $starter->id, // should be cleared on upgrade
        ])->save();

        $subscriptions = Mockery::mock();
        $subscriptions->shouldReceive('retrieve')
            ->once()
            ->with('sub_upgrade', [])
            ->andReturn(Subscription::constructFrom([
                'id' => 'sub_upgrade',
                'object' => 'subscription',
                'status' => 'active',
                'items' => [
                    'object' => 'list',
                    'data' => [['id' => 'si_upgrade', 'object' => 'subscription_item']],
                ],
            ]));
        $subscriptions->shouldReceive('update')
            ->once()
            ->andReturn(Subscription::constructFrom([
                'id' => 'sub_upgrade',
                'object' => 'subscription',
                'status' => 'active',
                'latest_invoice' => 'in_upgrade',
                'items' => [
                    'object' => 'list',
                    'data' => [[
                        'id' => 'si_upgrade',
                        'object' => 'subscription_item',
                        'current_period_end' => $periodEnd,
                    ]],
                ],
            ]));

        $invoices = Mockery::mock();
        $invoices->shouldReceive('retrieve')
            ->once()
            ->with('in_upgrade', [])
            ->andReturn(Invoice::constructFrom([
                'id' => 'in_upgrade',
                'object' => 'invoice',
                'amount_paid' => 3000,
                'amount_due' => 0,
                'currency' => 'usd',
                'status' => 'paid',
                'hosted_invoice_url' => 'https://invoice.stripe.com/i/test',
            ]));

        $stripe = Mockery::mock(StripeClient::class);
        $stripe->shouldReceive('getService')->with('subscriptions')->andReturn($subscriptions);
        $stripe->shouldReceive('getService')->with('invoices')->andReturn($invoices);
        $this->app->instance(StripeClient::class, $stripe);

        $this->actingAsUser($user)
            ->postJson('/api/billing/checkout', [
                'plan_id' => $pro->id,
                'billing_interval' => 'month',
            ])
            ->assertOk()
            ->assertJsonPath('switched', true)
            ->assertJsonPath('plan.id', $pro->id);

        $user->refresh();
        $this->assertSame($pro->id, $user->plan_id);
        $this->assertNull($user->next_plan_id);
        $this->assertSame('active', $user->subscription_status);
    }

    public function test_active_subscriber_downgrade_is_scheduled(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();

        $pro = Plan::create([
            'name' => 'Pro',
            'slug' => 'pro-'.uniqid(),
            'price_cents' => 4900,
            'currency' => 'usd',
            'contacts_limit' => 5000,
            'emails_per_month_limit' => 20000,
            'workspaces_limit' => 5,
            'is_active' => true,
            'stripe_price_id' => 'price_pro_down',
        ]);
        $starter = Plan::create([
            'name' => 'Starter',
            'slug' => 'starter-'.uniqid(),
            'price_cents' => 1900,
            'currency' => 'usd',
            'contacts_limit' => 1000,
            'emails_per_month_limit' => 5000,
            'workspaces_limit' => 1,
            'is_active' => true,
            'stripe_price_id' => 'price_starter_down',
        ]);

        $user->forceFill([
            'plan_id' => $pro->id,
            'billing_interval' => 'month',
            'stripe_subscription_id' => 'sub_downgrade',
            'subscription_status' => 'active',
            'current_period_end' => now()->addDays(20),
            'last_plan_change_at' => null,
        ])->save();

        $this->actingAsUser($user)
            ->postJson('/api/billing/checkout', [
                'plan_id' => $starter->id,
                'billing_interval' => 'month',
            ])
            ->assertOk()
            ->assertJsonPath('scheduled', true)
            ->assertJsonPath('next_plan.id', $starter->id);

        $user->refresh();
        $this->assertSame($pro->id, $user->plan_id);
        $this->assertSame($starter->id, $user->next_plan_id);
        $this->assertNotNull($user->last_plan_change_at);
    }

    public function test_cancel_at_period_end_and_reactivate(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $periodEnd = now()->addDays(15)->timestamp;

        $user->forceFill([
            'stripe_subscription_id' => 'sub_cancel',
            'subscription_status' => 'active',
            'current_period_end' => now()->addDays(15),
            'canceled_at' => null,
            'next_plan_id' => null,
        ])->save();

        $subscriptions = Mockery::mock();
        $subscriptions->shouldReceive('update')
            ->once()
            ->with('sub_cancel', ['cancel_at_period_end' => true])
            ->andReturn(Subscription::constructFrom([
                'id' => 'sub_cancel',
                'object' => 'subscription',
                'status' => 'active',
                'cancel_at_period_end' => true,
                'current_period_end' => $periodEnd,
                'items' => [
                    'object' => 'list',
                    'data' => [[
                        'id' => 'si_cancel',
                        'current_period_end' => $periodEnd,
                    ]],
                ],
            ]));
        $subscriptions->shouldReceive('update')
            ->once()
            ->with('sub_cancel', ['cancel_at_period_end' => false])
            ->andReturn(Subscription::constructFrom([
                'id' => 'sub_cancel',
                'object' => 'subscription',
                'status' => 'active',
                'cancel_at_period_end' => false,
            ]));

        $stripe = Mockery::mock(StripeClient::class);
        $stripe->shouldReceive('getService')->with('subscriptions')->andReturn($subscriptions);
        $this->app->instance(StripeClient::class, $stripe);

        $this->actingAsUser($user)
            ->postJson('/api/billing/cancel-at-period-end')
            ->assertOk()
            ->assertJsonStructure(['canceled_at', 'access_ends_at']);

        $this->assertNotNull($user->fresh()->canceled_at);

        $this->actingAsUser($user)
            ->postJson('/api/billing/reactivate')
            ->assertOk()
            ->assertJsonFragment(['message' => "Welcome back. Your subscription will continue to renew normally."]);

        $this->assertNull($user->fresh()->canceled_at);
    }

    public function test_reactivate_without_pending_cancel_returns_422(): void
    {
        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill([
            'stripe_subscription_id' => 'sub_active',
            'subscription_status' => 'active',
            'canceled_at' => null,
        ])->save();

        $this->actingAsUser($user)
            ->postJson('/api/billing/reactivate')
            ->assertStatus(422)
            ->assertJsonFragment(['message' => 'No pending cancellation to reverse.']);
    }
}
