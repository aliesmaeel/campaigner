<?php

namespace App\Http\Controllers;

use App\Models\OverageCharge;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;
use Stripe\StripeClient;

class AdminFinanceController extends Controller
{
    /**
     * Subscription statuses that count as an active, paying (or soon-to-pay)
     * customer. Mirrors the active-subscription check in SubscriptionController.
     */
    private const ACTIVE_STATUSES = ['active', 'trialing', 'past_due'];

    public function index(): JsonResponse
    {
        $subscribers = User::with(['plan', 'nextPlan'])
            ->whereNotNull('plan_id')
            ->whereIn('subscription_status', self::ACTIVE_STATUSES)
            ->orderByDesc('subscription_status')
            ->get();

        $mrr = [];
        $expected = [];
        $nextMonthEnd = now()->addMonth()->endOfDay();

        foreach ($subscribers as $user) {
            $plan = $user->plan;
            if (!$plan) {
                continue;
            }

            $currency = strtolower($plan->currency ?: 'usd');
            $mrr[$currency] = ($mrr[$currency] ?? 0) + $this->monthlyCents($plan);

            // Projection for next month: a scheduled downgrade (next_plan_id)
            // takes effect at period end; a pending cancellation drops the
            // subscription once the current period ends.
            $lapsing = $user->canceled_at !== null
                && $user->current_period_end !== null
                && $user->current_period_end->lte($nextMonthEnd);

            if ($lapsing) {
                continue;
            }

            $effectivePlan = $user->nextPlan ?: $plan;
            $effCurrency = strtolower(($effectivePlan->currency ?: 'usd'));
            $expected[$effCurrency] = ($expected[$effCurrency] ?? 0) + $this->monthlyCents($effectivePlan);
        }

        [$revenueToDate, $revenueError] = $this->revenueToDate();
        [$stripeBalances, $stripeBalancesError] = $this->stripeBalances();
        $overageRevenue = $this->overageRevenueByCurrency();

        return response()->json([
            'stripe_mode' => $this->stripeMode(),
            'active_subscriptions' => $subscribers->count(),
            'mrr' => $this->sortByCurrency($mrr),
            'expected_next_month' => $this->sortByCurrency($expected),
            'revenue_to_date' => $revenueToDate,
            'revenue_error' => $revenueError,
            'stripe_balances' => $stripeBalances,
            'stripe_balances_error' => $stripeBalancesError,
            'overage_revenue' => $this->sortByCurrency($overageRevenue),
            'subscriptions' => $subscribers->map(fn (User $u) => [
                'id' => $u->id,
                'name' => $u->name,
                'email' => $u->email,
                'status' => $u->subscription_status,
                'current_period_end' => $u->current_period_end,
                'canceled_at' => $u->canceled_at,
                'next_plan_name' => $u->nextPlan?->name,
                'payg_enabled' => (bool) $u->payg_enabled,
                'plan' => $u->plan ? [
                    'name' => $u->plan->name,
                    'price_cents' => $u->plan->price_cents,
                    'currency' => strtolower($u->plan->currency ?: 'usd'),
                    'interval' => $u->plan->interval,
                ] : null,
            ])->values(),
        ]);
    }

    /**
     * Live Stripe account balances (available + pending) by currency.
     * Cached briefly — balance is what you can payout, not historical revenue.
     * Returns [data|null, errorMessage|null].
     */
    private function stripeBalances(): array
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            return [null, 'Stripe is not connected'];
        }

        try {
            $payload = Cache::remember('admin_finance_stripe_balances', 60, function () use ($secret) {
                $stripe = new StripeClient($secret);
                $balance = $stripe->balance->retrieve();

                return [
                    'available' => $this->balanceEntriesToMap($balance->available ?? []),
                    'pending' => $this->balanceEntriesToMap($balance->pending ?? []),
                ];
            });

            return [$payload, null];
        } catch (\Throwable $e) {
            Log::warning('Admin finance: failed to load Stripe balances', ['error' => $e->getMessage()]);

            return [null, 'Could not load balances from Stripe'];
        }
    }

    /**
     * Collapse Stripe Balance amount objects into currency => cents.
     * Multiple entries for the same currency (e.g. different source_types) are summed.
     */
    private function balanceEntriesToMap($entries): array
    {
        $byCurrency = [];
        foreach ($entries as $entry) {
            $currency = strtolower((string) ($entry->currency ?? 'usd'));
            $byCurrency[$currency] = ($byCurrency[$currency] ?? 0) + (int) ($entry->amount ?? 0);
        }

        return $this->sortByCurrency($byCurrency);
    }

    /**
     * Sum of invoiced overage charges by plan currency (falls back to usd).
     */
    private function overageRevenueByCurrency(): array
    {
        $rows = OverageCharge::query()
            ->where('status', OverageCharge::STATUS_INVOICED)
            ->with('user.plan:id,currency')
            ->get();

        $byCurrency = [];
        foreach ($rows as $charge) {
            $currency = strtolower($charge->user?->plan?->currency ?: 'usd');
            $byCurrency[$currency] = ($byCurrency[$currency] ?? 0) + (int) $charge->amount_cents;
        }

        return $byCurrency;
    }

    /**
     * Normalize a plan's price to a monthly figure in cents (yearly / 12).
     */
    private function monthlyCents($plan): int
    {
        $cents = (int) $plan->price_cents;

        return $plan->interval === 'year'
            ? (int) round($cents / 12)
            : $cents;
    }

    /**
     * Total gross revenue collected to date, grouped by currency, pulled live
     * from Stripe (sum of succeeded charges, net of refunds). Cached to avoid a
     * slow API scan on every view. Returns [data|null, errorMessage|null].
     */
    private function revenueToDate(): array
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            return [null, 'Stripe is not connected'];
        }

        try {
            $totals = Cache::remember('admin_finance_revenue', 900, function () use ($secret) {
                $stripe = new StripeClient($secret);
                $byCurrency = [];

                $charges = $stripe->charges->all(['limit' => 100]);
                foreach ($charges->autoPagingIterator() as $charge) {
                    if (!$charge->paid || $charge->status !== 'succeeded') {
                        continue;
                    }

                    $currency = strtolower($charge->currency ?: 'usd');
                    $captured = (int) ($charge->amount_captured ?: $charge->amount);
                    $net = $captured - (int) $charge->amount_refunded;
                    $byCurrency[$currency] = ($byCurrency[$currency] ?? 0) + $net;
                }

                return $byCurrency;
            });

            return [$this->sortByCurrency($totals), null];
        } catch (\Throwable $e) {
            Log::warning('Admin finance: failed to load Stripe revenue', ['error' => $e->getMessage()]);

            return [null, 'Could not load revenue from Stripe'];
        }
    }

    private function sortByCurrency(array $map): array
    {
        krsort($map);

        return $map;
    }

    /**
     * Which Stripe environment the configured keys point at, so the dashboard
     * can label revenue clearly: 'live', 'test', or null when not connected.
     */
    private function stripeMode(): ?string
    {
        $secret = (string) config('services.stripe.secret');
        if ($secret === '') {
            return null;
        }

        return str_starts_with($secret, 'sk_live_') || str_starts_with($secret, 'rk_live_')
            ? 'live'
            : 'test';
    }
}
