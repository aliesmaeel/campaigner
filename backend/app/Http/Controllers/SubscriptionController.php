<?php

namespace App\Http\Controllers;

use App\Models\Plan;
use App\Models\User;
use App\Support\Demo;
use App\Support\DemoUsage;
use App\Support\InvoiceBranding;
use App\Support\Permissions;
use App\Support\PlanLimits;
use App\Services\CommissionService;
use App\Services\StripeInvoiceBrandingService;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Stripe\Exception\SignatureVerificationException;
use Stripe\StripeClient;
use Stripe\Webhook;

class SubscriptionController extends Controller
{
    // Downgrades are restricted to once per this many days.
    // Upgrades are not throttled — revenue-positive moves should never be blocked.
    private const DOWNGRADE_COOLDOWN_DAYS = 30;

    private function stripe(): StripeClient
    {
        if (app()->bound(StripeClient::class)) {
            return app(StripeClient::class);
        }

        return new StripeClient(config('services.stripe.secret'));
    }

    /**
     * In Stripe API 2024-09+, current_period_end moved off the Subscription
     * onto each SubscriptionItem. Resolve it defensively from a few candidate
     * fields so we keep working across API versions.
     */
    private static function periodEndFrom($subscription): ?Carbon
    {
        if (!$subscription) return null;
        $ts = $subscription->items->data[0]->current_period_end
            ?? $subscription->current_period_end
            ?? $subscription->cancel_at
            ?? null;
        return $ts ? Carbon::createFromTimestamp($ts) : null;
    }

    public function createCheckoutSession(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');

        $request->validate([
            'plan_id' => 'required|exists:plans,id',
            'billing_interval' => 'nullable|in:month,year',
        ]);
        $user = $request->user();
        $plan = Plan::findOrFail($request->plan_id);
        $billingInterval = $request->input('billing_interval', $user->billing_interval ?: 'month');

        $stripePriceId = $plan->stripePriceIdForInterval($billingInterval);
        if (!$stripePriceId) {
            return response()->json(['message' => 'Plan is not synced to Stripe yet for this billing period'], 422);
        }

        $hasActiveSub = $user->stripe_subscription_id
            && in_array($user->subscription_status, ['active', 'trialing', 'past_due'], true);

        // ─────── Active subscription: upgrade now OR schedule downgrade ───────
        if ($hasActiveSub) {
            if ((int) $user->plan_id === (int) $plan->id) {
                return response()->json(['message' => 'You are already on this plan'], 422);
            }

            $currentPlan = $user->plan;
            $currentInterval = $user->billing_interval ?: 'month';
            $isUpgrade = $currentPlan
                && $plan->monthlyEquivalentCents($billingInterval) > $currentPlan->monthlyEquivalentCents($currentInterval);

            // ─── Downgrade path: schedule for the next renewal (no Stripe call) ───
            if (!$isUpgrade) {
                // Cooldown — applies to downgrades only.
                if ($user->last_plan_change_at) {
                    $elapsed = $user->last_plan_change_at->diffInDays(now(), false);
                    if ($elapsed < self::DOWNGRADE_COOLDOWN_DAYS) {
                        $available = $user->last_plan_change_at->copy()->addDays(self::DOWNGRADE_COOLDOWN_DAYS);
                        return response()->json([
                            'message' => "Downgrades are limited to once every " . self::DOWNGRADE_COOLDOWN_DAYS . " days. Try again on " . $available->toFormattedDateString() . ".",
                            'cooldown' => true,
                            'available_at' => $available->toIso8601String(),
                        ], 429);
                    }
                }

                $user->update([
                    'next_plan_id' => $plan->id,
                    'last_plan_change_at' => now(),
                ]);

                $effectiveDate = $user->current_period_end?->toFormattedDateString() ?? 'your next renewal';
                return response()->json([
                    'scheduled' => true,
                    'message' => "Your plan will switch to {$plan->name} on {$effectiveDate}. You'll keep your current plan's features until then.",
                    'next_plan' => $plan,
                    'effective_at' => $user->current_period_end,
                ]);
            }

            // ─── Upgrade path: change immediately with proration charge ───
            $stripe = $this->stripe();
            try {
                $sub = $stripe->subscriptions->retrieve($user->stripe_subscription_id, []);
                $itemId = $sub->items->data[0]->id ?? null;
                if (!$itemId) {
                    return response()->json(['message' => 'Could not locate subscription item'], 500);
                }

                $updated = $stripe->subscriptions->update($user->stripe_subscription_id, [
                    'items' => [['id' => $itemId, 'price' => $stripePriceId]],
                    'proration_behavior' => 'always_invoice',
                    'metadata' => [
                        'user_id' => (string) $user->id,
                        'plan_id' => (string) $plan->id,
                        'billing_interval' => $billingInterval,
                    ],
                ]);

                $user->update([
                    'plan_id' => $plan->id,
                    'billing_interval' => $billingInterval,
                    'next_plan_id' => null, // upgrading clears any pending downgrade
                    'subscription_status' => $updated->status,
                    'current_period_end' => self::periodEndFrom($updated) ?? $user->current_period_end,
                    'last_plan_change_at' => now(),
                ]);

                // Pull the invoice Stripe just generated.
                $charge = null;
                try {
                    if (!empty($updated->latest_invoice)) {
                        $invoice = $stripe->invoices->retrieve($updated->latest_invoice, []);
                        $charge = [
                            'amount_paid' => (int) ($invoice->amount_paid ?? 0),
                            'amount_due' => (int) ($invoice->amount_due ?? 0),
                            'currency' => $invoice->currency ?? null,
                            'status' => $invoice->status ?? null,
                            'hosted_invoice_url' => $invoice->hosted_invoice_url ?? null,
                        ];
                    }
                } catch (\Throwable $e) { /* best-effort */ }

                $message = "You're now on the {$plan->name} plan.";
                if ($charge && $charge['amount_paid'] > 0) {
                    $amount = number_format($charge['amount_paid'] / 100, 2);
                    $cur = strtoupper($charge['currency'] ?: 'USD');
                    $message = "Upgrade successful. Your card was charged {$cur} {$amount} for the prorated difference.";
                } elseif ($charge && $charge['status'] === 'open' && $charge['amount_due'] > 0) {
                    $message = "Plan switched to {$plan->name}, but the invoice for the prorated difference is still open. Please complete payment to keep your subscription active.";
                }

                return response()->json([
                    'switched' => true,
                    'message' => $message,
                    'plan' => $user->fresh()->load('plan')->plan,
                    'charge' => $charge,
                ]);
            } catch (\Throwable $e) {
                return response()->json(['message' => 'Upgrade failed: ' . $e->getMessage()], 502);
            }
        }

        // First-time subscription — customer can pick any plan.
        $stripe = $this->stripe();

        // Create Stripe customer if missing.
        if (!$user->stripe_customer_id) {
            $customer = $stripe->customers->create([
                'email' => $user->email,
                'name' => $user->name,
                'metadata' => ['user_id' => $user->id],
            ]);
            $user->update(['stripe_customer_id' => $customer->id]);
        }

        $frontend = rtrim(config('services.frontend.url'), '/');
        $session = $stripe->checkout->sessions->create([
            'mode' => 'subscription',
            'customer' => $user->stripe_customer_id,
            'line_items' => [['price' => $stripePriceId, 'quantity' => 1]],
            'success_url' => "$frontend/billing/plans?checkout=success&session_id={CHECKOUT_SESSION_ID}",
            'cancel_url' => "$frontend/billing/plans?checkout=cancel",
            'metadata' => [
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'billing_interval' => $billingInterval,
            ],
            'subscription_data' => [
                'metadata' => [
                    'user_id' => $user->id,
                    'plan_id' => $plan->id,
                    'billing_interval' => $billingInterval,
                ],
            ],
        ]);

        return response()->json(['url' => $session->url, 'session_id' => $session->id]);
    }

    public function billingStatus(Request $request)
    {
        $user = $request->user()->fresh()->load(['plan', 'nextPlan']);

        if (Demo::isDemoUser($user)) {
            return response()->json(DemoUsage::billingStatus());
        }

        if (!Permissions::userHasAnyOf($user, [Permissions::BILLING_READ, Permissions::USAGE_READ])) {
            abort(403);
        }

        $balance = null;
        $availableCredit = null; // in cents, always positive (amount of credit the customer has)

        if ($user->stripe_customer_id) {
            $stripe = $this->stripe();

            try {
                $customer = $stripe->customers->retrieve($user->stripe_customer_id, []);
                $balance = (int) $customer->balance; // negative = pre-applied credit
            } catch (\Throwable $e) {
                // ignore — balance stays null
            }

            // Pending proration credit lives in the upcoming invoice's line items.
            // ending_balance is the customer balance *after* the next invoice processes;
            // a negative ending_balance means credit will carry forward.
            if ($user->stripe_subscription_id) {
                try {
                    $preview = $stripe->invoices->createPreview([
                        'customer' => $user->stripe_customer_id,
                        'subscription' => $user->stripe_subscription_id,
                    ]);
                    if (isset($preview->ending_balance) && $preview->ending_balance < 0) {
                        $availableCredit = abs((int) $preview->ending_balance);
                    }
                } catch (\Throwable $e) {
                    // no upcoming invoice — ignore
                }
            }

            // Fallback when there's no live subscription preview but the customer has a
            // pre-applied negative balance (e.g. after a refund).
            if ($availableCredit === null && $balance !== null && $balance < 0) {
                $availableCredit = abs($balance);
            }
        }

        $usage = PlanLimits::usage($user);
        $payg = app(\App\Services\PaygMeterService::class)->statusPayload($user);

        return response()->json([
            'plan' => $user->plan,
            'billing_interval' => $user->billing_interval ?: 'month',
            'next_plan' => $user->nextPlan,                // pending downgrade target (or null)
            'next_change_at' => $user->current_period_end, // when the pending change applies
            'canceled_at' => $user->canceled_at,           // when the user requested cancel (or null)
            'stripe_customer_id' => $user->stripe_customer_id,
            'stripe_subscription_id' => $user->stripe_subscription_id,
            'subscription_status' => $user->subscription_status,
            'current_period_end' => $user->current_period_end,
            'customer_balance' => $balance,
            'available_credit' => $availableCredit,
            'usage' => $usage,
            'payg' => $payg,
            // Single email story for PlanStrip + Plan & usage (PAYG period vs calendar month).
            'email_quota' => PlanLimits::emailQuota($user, $payg, $usage),
        ]);
    }

    /**
     * Preview enabling PAYG (confirmation dialog data).
     */
    public function previewPayg(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');
        $user = $request->user()->fresh()->load('plan');

        if (Demo::isDemoUser($user)) {
            return response()->json(['message' => 'PAYG is not available in demo mode.'], 422);
        }

        if ($user->subscription_status !== 'active' || !$user->plan || (int) $user->plan->price_cents === 0) {
            return response()->json(['message' => 'PAYG requires an active paid plan.'], 422);
        }

        $payg = app(\App\Services\PaygMeterService::class);
        $unusedCredit = $payg->estimateUnusedPrepaidCents($user);
        $price = $payg->resolveOveragePrice($user);
        $usage = PlanLimits::usage($user);
        $emails = $usage['emails_this_month'];

        return response()->json([
            'overage_unit_price_cents' => $price?->unit_price_cents,
            'overage_currency' => $price?->currency ?? ($user->plan->currency ?? 'usd'),
            'emails_used' => $emails['used'],
            'emails_included' => $emails['limit'],
            'emails_remaining' => max(0, ($emails['limit'] ?? 0) - ($emails['used'] ?? 0)),
            'unused_prepaid_credit_cents' => $unusedCredit,
            'will_apply_conversion_credit' => $unusedCredit > 0,
            'payg_spend_cap_cents' => $user->payg_spend_cap_cents,
            'max_spend_cap_cents' => $payg->maxSpendCapCents($user),
            'effective_spend_cap_cents' => $payg->effectiveSpendCapCents($user),
        ]);
    }

    /**
     * Enable / disable PAYG and optional spend cap.
     */
    public function updatePayg(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');
        $user = $request->user()->fresh()->load('plan');

        if (Demo::isDemoUser($user)) {
            return response()->json(['message' => 'PAYG is not available in demo mode.'], 422);
        }

        $data = $request->validate([
            'payg_enabled' => 'required|boolean',
            'payg_spend_cap_cents' => 'nullable|integer|min:0',
            'apply_conversion_credit' => 'nullable|boolean',
        ]);

        $enabling = $data['payg_enabled'] && !$user->payg_enabled;

        if ($data['payg_enabled']) {
            if ($user->subscription_status !== 'active' || !$user->plan || (int) $user->plan->price_cents === 0) {
                return response()->json(['message' => 'PAYG requires an active paid plan.'], 422);
            }
            $price = app(\App\Services\PaygMeterService::class)->resolveOveragePrice($user);
            if (!$price) {
                return response()->json(['message' => 'Overage pricing is not configured yet. Contact support.'], 422);
            }
        }

        $payg = app(\App\Services\PaygMeterService::class);
        $maxCap = $payg->maxSpendCapCents($user);

        if (
            $data['payg_enabled']
            && array_key_exists('payg_spend_cap_cents', $data)
            && $data['payg_spend_cap_cents'] !== null
            && (int) $data['payg_spend_cap_cents'] > $maxCap
        ) {
            $maxDollars = number_format($maxCap / 100, 2);
            return response()->json([
                'message' => "Spend cap cannot exceed \${$maxDollars} (2× your monthly plan price).",
                'max_spend_cap_cents' => $maxCap,
            ], 422);
        }

        $creditRecord = null;
        $creditedCents = 0;

        if ($enabling && ($data['apply_conversion_credit'] ?? false)) {
            $creditedCents = $payg->estimateUnusedPrepaidCents($user);
            if ($creditedCents > 0) {
                try {
                    $creditRecord = $payg->applyPlanConversionCredit($user, $creditedCents, $this->stripe());
                } catch (\Throwable $e) {
                    return response()->json([
                        'message' => 'Could not apply conversion credit: ' . $e->getMessage(),
                    ], 502);
                }
            }
        }

        $user->update([
            'payg_enabled' => $data['payg_enabled'],
            'payg_spend_cap_cents' => $data['payg_enabled']
                ? (array_key_exists('payg_spend_cap_cents', $data)
                    ? $data['payg_spend_cap_cents']
                    : $user->payg_spend_cap_cents)
                : $user->payg_spend_cap_cents,
        ]);

        if ($data['payg_enabled']) {
            $payg->syncMeterFromActualUsage($user->fresh());
        }

        return response()->json([
            'message' => $data['payg_enabled']
                ? 'Pay-as-you-go enabled for email overage.'
                : 'Pay-as-you-go disabled. Monthly email quota hard cap applies again.',
            'payg' => $payg->statusPayload($user->fresh()->load('plan')),
            'conversion_credit_cents' => $creditRecord ? $creditedCents : 0,
        ]);
    }

    /**
     * Confirm a Stripe Checkout session on return from the hosted checkout page.
     * Fallback for when webhooks are delayed or not configured (e.g. local dev).
     * Safe to call multiple times — it's idempotent.
     */
    public function confirmCheckout(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');

        $request->validate(['session_id' => 'required|string']);
        $user = $request->user();

        try {
            $session = $this->stripe()->checkout->sessions->retrieve($request->session_id, []);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Could not verify session: ' . $e->getMessage()], 422);
        }

        // Make sure this session belongs to the calling user.
        $sessionUserId = $session->metadata->user_id ?? null;
        if ($sessionUserId && (int) $sessionUserId !== (int) $user->id) {
            return response()->json(['message' => 'Session does not belong to this user'], 403);
        }

        if (($session->payment_status ?? null) !== 'paid' || ($session->mode ?? null) !== 'subscription') {
            return response()->json(['message' => 'Checkout is not complete'], 422);
        }

        $update = [
            'stripe_customer_id' => $session->customer,
            'stripe_subscription_id' => $session->subscription,
            'subscription_status' => 'active',
            'last_plan_change_at' => now(),
        ];

        $planId = $session->metadata->plan_id ?? null;
        if ($planId && Plan::whereKey($planId)->exists()) {
            $update['plan_id'] = $planId;
        }
        $interval = $session->metadata->billing_interval ?? null;
        if (in_array($interval, ['month', 'year'], true)) {
            $update['billing_interval'] = $interval;
        }

        // Pull current_period_end straight from the subscription if available.
        try {
            if ($session->subscription) {
                $sub = $this->stripe()->subscriptions->retrieve($session->subscription, []);
                if ($end = self::periodEndFrom($sub)) {
                    $update['current_period_end'] = $end;
                }
                if (!empty($sub->status)) {
                    $update['subscription_status'] = $sub->status;
                }
            }
        } catch (\Throwable $e) {
            // best-effort — the basic activation above is enough
        }

        $user->update($update);

        if (! empty($session->subscription)) {
            try {
                app(CommissionService::class)->recordFromCheckout(
                    $user->fresh(),
                    (string) $session->subscription,
                );
            } catch (\Throwable $e) {
                Log::warning('Commission record after confirmCheckout failed: '.$e->getMessage(), [
                    'user_id' => $user->id,
                    'subscription_id' => $session->subscription,
                ]);
            }
        }

        return response()->json([
            'message' => 'Subscription confirmed',
            'plan' => $user->fresh()->load('plan')->plan,
            'subscription_status' => $user->subscription_status,
        ]);
    }

    /**
     * Customer-initiated cancel: ends at current period end.
     * They keep access until the renewal date, then the subscription terminates.
     */
    public function cancelAtPeriodEnd(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');
        $user = $request->user();
        if (!$user->stripe_subscription_id || $user->subscription_status !== 'active') {
            return response()->json(['message' => 'No active subscription to cancel.'], 422);
        }
        try {
            $sub = $this->stripe()->subscriptions->update($user->stripe_subscription_id, [
                'cancel_at_period_end' => true,
            ]);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Cancel request failed: ' . $e->getMessage()], 502);
        }

        $user->update([
            'canceled_at' => now(),
            'current_period_end' => self::periodEndFrom($sub) ?? $user->current_period_end,
            'next_plan_id' => null, // a scheduled downgrade no longer makes sense once canceled
        ]);

        $ends = $user->current_period_end?->toFormattedDateString() ?? 'your next renewal';
        return response()->json([
            'message' => "Subscription canceled. You'll keep access until {$ends}. You can reactivate anytime before then.",
            'canceled_at' => $user->canceled_at,
            'access_ends_at' => $user->current_period_end,
        ]);
    }

    /**
     * Customer-initiated reactivate: undoes a pending cancel before the period ends.
     */
    public function reactivate(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');
        $user = $request->user();
        if (!$user->stripe_subscription_id || !$user->canceled_at) {
            return response()->json(['message' => 'No pending cancellation to reverse.'], 422);
        }
        try {
            $this->stripe()->subscriptions->update($user->stripe_subscription_id, [
                'cancel_at_period_end' => false,
            ]);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Reactivation failed: ' . $e->getMessage()], 502);
        }

        $user->update(['canceled_at' => null]);

        return response()->json([
            'message' => "Welcome back. Your subscription will continue to renew normally.",
        ]);
    }

    /**
     * Undo a scheduled downgrade — keep the current plan.
     * Cooldown is not refunded (the original decision still counts).
     */
    public function cancelScheduledChange(Request $request)
    {
        $this->authorizeAccountPermission('billing.write');
        $user = $request->user();
        if (!$user->next_plan_id) {
            return response()->json(['message' => 'No scheduled plan change to cancel.'], 422);
        }
        $user->update(['next_plan_id' => null]);
        return response()->json([
            'message' => "Scheduled plan change canceled. You'll stay on your current plan.",
        ]);
    }

    /**
     * Past invoices for the authenticated user, pulled directly from Stripe.
     */
    public function invoices(Request $request)
    {
        $this->authorizeAccountPermission('billing.read');
        $user = $request->user();

        try {
            $data = $this->listStripeInvoicesForUser($user);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Could not load invoices: ' . $e->getMessage()], 502);
        }

        return response()->json(['data' => $data]);
    }

    /**
     * Super-admin: list a customer's Stripe invoices (same shape as /billing/invoices).
     */
    public function adminUserInvoices(User $user)
    {
        try {
            $data = $this->listStripeInvoicesForUser($user);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Could not load invoices: ' . $e->getMessage()], 502);
        }

        return response()->json([
            'data' => $data,
            'stripe_customer_id' => $user->stripe_customer_id,
        ]);
    }

    /**
     * Super-admin: create a one-off Stripe invoice for a customer.
     * The invoice appears in the customer's Billing history like subscription invoices.
     */
    public function adminCreateInvoice(Request $request, User $user)
    {
        $data = $request->validate([
            'description' => 'required|string|max:500',
            'amount_cents' => 'required|integer|min:1',
            'currency' => 'required|string|in:usd,gbp,eur',
            'collection_method' => 'sometimes|in:send_invoice,charge_automatically',
            'days_until_due' => 'sometimes|integer|min:1|max:90',
        ]);

        $user->loadMissing('plan');
        $currency = strtolower($data['currency']);
        if ($user->plan?->currency) {
            $currency = strtolower($user->plan->currency);
        }

        try {
            $user = $this->ensureStripeCustomer($user);
            $stripe = $this->stripe();

            $collectionMethod = $data['collection_method'] ?? 'send_invoice';
            $invoiceParams = [
                'customer' => $user->stripe_customer_id,
                'auto_advance' => false,
                'collection_method' => $collectionMethod,
                'footer' => InvoiceBranding::footer(),
                'metadata' => [
                    'created_by' => 'admin',
                    'admin_user_id' => (string) $request->user()->id,
                    'user_id' => (string) $user->id,
                ],
            ];

            if ($collectionMethod === 'send_invoice') {
                $invoiceParams['days_until_due'] = $data['days_until_due'] ?? 30;
            }

            $invoice = $stripe->invoices->create($invoiceParams);

            $stripe->invoiceItems->create([
                'customer' => $user->stripe_customer_id,
                'invoice' => $invoice->id,
                'amount' => $data['amount_cents'],
                'currency' => $currency,
                'description' => $data['description'],
            ]);

            if ($invoice->status === 'draft') {
                $invoice = $stripe->invoices->finalizeInvoice($invoice->id, []);
            }

            $invoice = $stripe->invoices->retrieve($invoice->id, []);

            return response()->json([
                'message' => 'Invoice created. The customer can view it under Billing history.',
                'invoice' => $this->formatStripeInvoice($invoice),
            ], 201);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Could not create invoice: ' . $e->getMessage()], 502);
        }
    }

    private function ensureStripeCustomer(User $user): User
    {
        if ($user->stripe_customer_id) {
            return $user;
        }

        $customer = $this->stripe()->customers->create([
            'email' => $user->email,
            'name' => $user->name,
            'metadata' => ['user_id' => (string) $user->id],
        ]);

        $user->update(['stripe_customer_id' => $customer->id]);

        return $user->fresh();
    }

  /**
     * @return list<array<string, mixed>>
     */
    private function listStripeInvoicesForUser(User $user): array
    {
        if (!$user->stripe_customer_id) {
            return [];
        }

        $invoices = $this->stripe()->invoices->all([
            'customer' => $user->stripe_customer_id,
            'limit' => 50,
        ]);

        return collect($invoices->data ?? [])
            ->map(fn ($inv) => $this->formatStripeInvoice($inv))
            ->values()
            ->all();
    }

    private function formatStripeInvoice($inv): array
    {
        return [
            'id' => $inv->id,
            'number' => $inv->number,
            'status' => $inv->status,
            'amount_paid' => (int) ($inv->amount_paid ?? 0),
            'amount_due' => (int) ($inv->amount_due ?? 0),
            'total' => (int) ($inv->total ?? 0),
            'currency' => $inv->currency,
            'created' => $inv->created,
            'period_start' => $inv->period_start ?? null,
            'period_end' => $inv->period_end ?? null,
            'hosted_invoice_url' => $inv->hosted_invoice_url,
            'invoice_pdf' => $inv->invoice_pdf,
        ];
    }

    /**
     * Super-admin cancels a customer's subscription on their behalf
     * (customers can't self-cancel — they must contact support).
     */
    public function adminCancelSubscription(Request $request, \App\Models\User $user)
    {
        if (!$user->stripe_subscription_id) {
            return response()->json(['message' => 'This user has no active subscription'], 422);
        }
        try {
            $this->stripe()->subscriptions->cancel($user->stripe_subscription_id);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Cancel failed: ' . $e->getMessage()], 502);
        }

        // Webhook (customer.subscription.deleted) will set subscription_status = 'canceled'.
        // Stamp it locally too so the change is reflected immediately for admin UI.
        $user->update(['subscription_status' => 'canceled']);
        app(CommissionService::class)->voidPendingForCustomer($user);

        return response()->json(['message' => "Subscription canceled for {$user->email}"]);
    }

    public function webhook(Request $request)
    {
        $payload = $request->getContent();
        $sigHeader = $request->header('Stripe-Signature');
        $secret = config('services.stripe.webhook_secret');

        try {
            $event = Webhook::constructEvent($payload, $sigHeader, $secret);
        } catch (SignatureVerificationException $e) {
            return response()->json(['message' => 'Invalid signature'], 400);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Invalid payload'], 400);
        }

        try {
            switch ($event->type) {
                case 'checkout.session.completed':
                    $this->handleCheckoutCompleted($event->data->object);
                    break;
                case 'customer.subscription.updated':
                case 'customer.subscription.created':
                    $this->handleSubscriptionUpdated($event->data->object);
                    break;
                case 'customer.subscription.deleted':
                    $this->handleSubscriptionDeleted($event->data->object);
                    break;
                case 'invoice.created':
                    $this->handleInvoiceCreated($event->data->object);
                    break;
                case 'invoice.payment_failed':
                    $this->handleInvoicePaymentFailed($event->data->object);
                    break;
                case 'invoice.payment_succeeded':
                case 'invoice.paid':
                    $this->handleInvoicePaymentSucceeded($event->data->object);
                    break;
            }
        } catch (\Throwable $e) {
            Log::error('Stripe webhook handler error: ' . $e->getMessage(), ['type' => $event->type]);
            return response()->json(['message' => 'Handler error'], 500);
        }

        return response()->json(['received' => true]);
    }

    private function handleInvoicePaymentFailed($invoice): void
    {
        $user = $this->userFromInvoice($invoice);
        if (!$user || !$user->payg_enabled) {
            return;
        }
        $user->update(['payg_overage_blocked' => true]);
    }

    private function handleInvoicePaymentSucceeded($invoice): void
    {
        $user = $this->userFromInvoice($invoice);
        if (! $user) {
            return;
        }

        if ($user->payg_overage_blocked) {
            $user->update(['payg_overage_blocked' => false]);
        }

        app(\App\Services\CommissionService::class)->recordFromInvoice($user, $invoice);
    }

    private function userFromInvoice($invoice): ?User
    {
        $customerId = $invoice->customer ?? null;
        if (!$customerId) {
            return null;
        }

        return User::where('stripe_customer_id', $customerId)->first();
    }

    private function handleCheckoutCompleted($session): void
    {
        $userId = $session->metadata->user_id ?? null;
        $planId = $session->metadata->plan_id ?? null;
        if (!$userId) return;

        $user = User::find($userId);
        if (!$user) return;

        $update = [
            'stripe_customer_id' => $session->customer,
            'stripe_subscription_id' => $session->subscription,
            'subscription_status' => 'active',
            'last_plan_change_at' => now(),
        ];
        if ($planId && Plan::whereKey($planId)->exists()) {
            $update['plan_id'] = $planId;
        }
        $interval = $session->metadata->billing_interval ?? null;
        if (in_array($interval, ['month', 'year'], true)) {
            $update['billing_interval'] = $interval;
        }
        $user->update($update);

        if (! empty($session->subscription)) {
            try {
                app(CommissionService::class)->recordFromCheckout(
                    $user->fresh(),
                    (string) $session->subscription,
                );
            } catch (\Throwable $e) {
                Log::warning('Commission record after checkout.session.completed failed: '.$e->getMessage(), [
                    'user_id' => $user->id,
                    'subscription_id' => $session->subscription,
                ]);
            }
        }
    }

    private function handleSubscriptionUpdated($subscription): void
    {
        $user = User::where('stripe_subscription_id', $subscription->id)->first();
        if (!$user && isset($subscription->metadata->user_id)) {
            $user = User::find($subscription->metadata->user_id);
        }
        if (!$user && isset($subscription->customer)) {
            $user = User::where('stripe_customer_id', $subscription->customer)->first();
        }
        if (!$user) return;

        $update = [
            'stripe_subscription_id' => $subscription->id,
            'subscription_status' => $subscription->status,
        ];
        if ($end = self::periodEndFrom($subscription)) {
            $update['current_period_end'] = $end;
        }
        if (isset($subscription->metadata->plan_id) && Plan::whereKey($subscription->metadata->plan_id)->exists()) {
            $update['plan_id'] = $subscription->metadata->plan_id;
        }
        $interval = $subscription->metadata->billing_interval ?? null;
        if (in_array($interval, ['month', 'year'], true)) {
            $update['billing_interval'] = $interval;
        }
        $user->update($update);
    }

    private function handleSubscriptionDeleted($subscription): void
    {
        $user = User::where('stripe_subscription_id', $subscription->id)->first();
        if (!$user) return;
        $user->update([
            'subscription_status' => 'canceled',
        ]);
        app(CommissionService::class)->voidPendingForCustomer($user);
    }

    private function handleInvoiceCreated($invoice): void
    {
        if (!isset($invoice->id)) {
            return;
        }

        try {
            app(StripeInvoiceBrandingService::class)->applyFooterToInvoice($invoice->id);
        } catch (\Throwable $e) {
            Log::warning('Failed to apply invoice branding footer: ' . $e->getMessage(), [
                'invoice_id' => $invoice->id,
            ]);
        }
    }
}
