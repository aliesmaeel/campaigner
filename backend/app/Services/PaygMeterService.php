<?php

namespace App\Services;

use App\Models\OverageCharge;
use App\Models\OveragePrice;
use App\Models\UsageMeter;
use App\Models\User;
use App\Models\UserCredit;
use App\Support\PlanLimits;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;
use Stripe\StripeClient;

class PaygMeterService
{
    public const METRIC_EMAILS = UsageMeter::METRIC_EMAILS_SENT;

    public function periodBounds(User $user): array
    {
        if ($user->current_period_end) {
            $end = $user->current_period_end->copy();
            $start = $user->billing_interval === 'year'
                ? $end->copy()->subYear()
                : $end->copy()->subMonth();

            return [$start, $end];
        }

        return [Carbon::now()->startOfMonth(), Carbon::now()->copy()->endOfMonth()];
    }

    public function resolveOveragePrice(?User $user = null): ?OveragePrice
    {
        $planId = $user?->plan_id;

        if ($planId) {
            $forPlan = OveragePrice::where('plan_id', $planId)
                ->where('metric', self::METRIC_EMAILS)
                ->first();
            if ($forPlan) {
                return $forPlan;
            }
        }

        return OveragePrice::whereNull('plan_id')
            ->where('metric', self::METRIC_EMAILS)
            ->first();
    }

    public function ensureMeter(User $user): UsageMeter
    {
        [$start, $end] = $this->periodBounds($user);
        $limits = PlanLimits::for($user);
        $included = $limits['emails_per_month_limit'];
        $includedQty = $included === null ? 0 : (int) $included;

        $existing = UsageMeter::where('user_id', $user->id)
            ->where('metric', self::METRIC_EMAILS)
            ->where('period_end', '>=', now())
            ->orderByDesc('period_start')
            ->first();

        if ($existing) {
            if ((int) $existing->included_quantity !== $includedQty) {
                $existing->included_quantity = $includedQty;
                $existing->save();
            }

            return $existing;
        }

        return UsageMeter::create([
            'user_id' => $user->id,
            'metric' => self::METRIC_EMAILS,
            'period_start' => $start,
            'period_end' => $end,
            'included_quantity' => $includedQty,
            'used_quantity' => 0,
            'overage_quantity' => 0,
            'alerts_sent' => [],
        ]);
    }

    public function syncMeterFromActualUsage(User $user): UsageMeter
    {
        $meter = $this->ensureMeter($user);
        // Align with PAYG meter period (Stripe billing window), not calendar month.
        $used = PlanLimits::emailsUsedBetween(
            $user,
            Carbon::parse($meter->period_start)->startOfDay(),
            Carbon::parse($meter->period_end)->endOfDay(),
        );
        $included = (int) $meter->included_quantity;
        $overage = $included > 0 ? max(0, $used - $included) : 0;

        $meter->update([
            'used_quantity' => $used,
            'overage_quantity' => $overage,
        ]);

        if ($overage > 0) {
            $this->syncPendingOverageCharge($user, $meter, $overage);
        }

        return $meter->fresh();
    }

    /**
     * Pre-send gate for PAYG accounts.
     *
     * @return array{reason: string, used: int, limit: int, remaining: int, plan_name: string, overage_cost_cents?: int}|null
     */
    public function paygSendBlock(User $user, int $additionalSends = 1): ?array
    {
        if (!$user->payg_enabled) {
            return null;
        }

        $limits = PlanLimits::for($user);
        $monthlyLimit = $limits['emails_per_month_limit'];
        if ($monthlyLimit === null) {
            return null; // unlimited
        }

        if ($user->payg_overage_blocked) {
            $used = PlanLimits::emailsUsedThisMonth($user);
            if ($used + $additionalSends > $monthlyLimit) {
                return [
                    'reason' => 'payg_billing_hold',
                    'used' => $used,
                    'limit' => $monthlyLimit,
                    'remaining' => max(0, $monthlyLimit - $used),
                    'plan_name' => $limits['plan_name'],
                ];
            }

            return null;
        }

        $meter = $this->syncMeterFromActualUsage($user);
        $projectedUsed = $meter->used_quantity + $additionalSends;
        $projectedOverage = max(0, $projectedUsed - (int) $meter->included_quantity);

        if ($projectedOverage <= 0) {
            return null;
        }

        $unit = $this->resolveOveragePrice($user);
        $unitCents = (int) ($unit?->unit_price_cents ?? 0);
        $projectedCost = $projectedOverage * $unitCents;
        $spendCap = $this->effectiveSpendCapCents($user);

        if ($projectedCost >= $spendCap) {
            return [
                'reason' => 'payg_spend_cap',
                'used' => $meter->used_quantity,
                'limit' => (int) $meter->included_quantity,
                'remaining' => 0,
                'plan_name' => $limits['plan_name'],
                'overage_cost_cents' => $projectedCost,
            ];
        }

        return null;
    }

    public function recordSends(User $user, int $count): ?UsageMeter
    {
        if (!$user->payg_enabled || $count <= 0) {
            return null;
        }

        $meter = $this->ensureMeter($user);
        $meter->used_quantity += $count;
        $included = (int) $meter->included_quantity;
        $meter->overage_quantity = $included > 0 ? max(0, $meter->used_quantity - $included) : 0;
        $meter->save();

        if ($meter->overage_quantity > 0) {
            $this->syncPendingOverageCharge($user, $meter, $meter->overage_quantity);
        }

        $this->maybeSendThresholdAlerts($user, $meter);

        return $meter->fresh();
    }

    public function syncPendingOverageCharge(User $user, UsageMeter $meter, int $overageQty): void
    {
        $price = $this->resolveOveragePrice($user);
        $unitCents = (int) ($price?->unit_price_cents ?? 0);

        $charge = OverageCharge::firstOrNew([
            'user_id' => $user->id,
            'period_start' => $meter->period_start,
            'status' => OverageCharge::STATUS_PENDING,
        ]);

        // If pending row somehow already has an invoice item, leave it; create another pending.
        if ($charge->exists && $charge->stripe_invoice_item_id) {
            $charge = new OverageCharge([
                'user_id' => $user->id,
                'period_start' => $meter->period_start,
                'status' => OverageCharge::STATUS_PENDING,
            ]);
        }

        $alreadyInvoicedQty = (int) OverageCharge::where('user_id', $user->id)
            ->where('period_start', $meter->period_start)
            ->where('status', OverageCharge::STATUS_INVOICED)
            ->sum('quantity');

        $pendingQty = max(0, $overageQty - $alreadyInvoicedQty);
        if ($pendingQty <= 0) {
            if ($charge->exists && !$charge->stripe_invoice_item_id) {
                $charge->delete();
            }

            return;
        }

        $charge->period_end = $meter->period_end;
        $charge->quantity = $pendingQty;
        $charge->amount_cents = $pendingQty * $unitCents;
        $charge->status = OverageCharge::STATUS_PENDING;
        $charge->save();
    }

    public function overageAccruedCents(User $user): int
    {
        $meter = UsageMeter::where('user_id', $user->id)
            ->where('metric', self::METRIC_EMAILS)
            ->orderByDesc('period_start')
            ->first();

        if (!$meter || $meter->overage_quantity <= 0) {
            return (int) OverageCharge::where('user_id', $user->id)
                ->whereIn('status', [OverageCharge::STATUS_PENDING, OverageCharge::STATUS_INVOICED])
                ->where('period_start', '>=', $this->periodBounds($user)[0])
                ->sum('amount_cents');
        }

        $price = $this->resolveOveragePrice($user);

        return $meter->overage_quantity * (int) ($price?->unit_price_cents ?? 0);
    }

    public function localCreditBalanceCents(User $user): int
    {
        return (int) UserCredit::where('user_id', $user->id)->sum('amount_cents');
    }

    /**
     * Platform max overage spend: 2× current plan monthly list price.
     */
    public function maxSpendCapCents(User $user): int
    {
        return max(0, 2 * (int) ($user->plan?->price_cents ?? 0));
    }

    /**
     * Effective ceiling used for send blocking. Empty user cap → platform max.
     * Oversized stored caps are clamped to the platform max.
     */
    public function effectiveSpendCapCents(User $user): int
    {
        $max = $this->maxSpendCapCents($user);
        if ($max <= 0) {
            return 0;
        }

        $userCap = $user->payg_spend_cap_cents;
        if ($userCap === null) {
            return $max;
        }

        return min((int) $userCap, $max);
    }

    public function statusPayload(User $user): array
    {
        $price = $this->resolveOveragePrice($user);
        $meter = null;
        if ($user->payg_enabled) {
            $meter = $this->syncMeterFromActualUsage($user);
        }

        return [
            'payg_enabled' => (bool) $user->payg_enabled,
            'payg_spend_cap_cents' => $user->payg_spend_cap_cents,
            'max_spend_cap_cents' => $this->maxSpendCapCents($user),
            'effective_spend_cap_cents' => $this->effectiveSpendCapCents($user),
            'payg_overage_blocked' => (bool) $user->payg_overage_blocked,
            'overage_unit_price_cents' => $price?->unit_price_cents,
            'overage_currency' => $price?->currency ?? ($user->plan?->currency ?? 'usd'),
            'overage_accrued_cents' => $user->payg_enabled ? $this->overageAccruedCents($user) : 0,
            'local_credit_cents' => $this->localCreditBalanceCents($user),
            'meter' => $meter ? [
                'period_start' => $meter->period_start,
                'period_end' => $meter->period_end,
                'included_quantity' => $meter->included_quantity,
                'used_quantity' => $meter->used_quantity,
                'overage_quantity' => $meter->overage_quantity,
            ] : null,
        ];
    }

    /**
     * Estimate unused prepaid cents if enabling PAYG concurrent with a pending
     * cancel / downgrade that would leave prepaid time unused.
     */
    public function estimateUnusedPrepaidCents(User $user): int
    {
        if (!$user->plan || !$user->current_period_end) {
            return 0;
        }

        $hasPendingCancel = $user->canceled_at !== null;
        $hasPendingDowngrade = $user->next_plan_id !== null;
        if (!$hasPendingCancel && !$hasPendingDowngrade) {
            return 0;
        }

        [$start, $end] = $this->periodBounds($user);

        $remainingSeconds = max(0, $end->getTimestamp() - now()->getTimestamp());
        if ($remainingSeconds <= 0) {
            return 0;
        }

        $totalSeconds = max(1, $end->getTimestamp() - $start->getTimestamp());
        $interval = $user->billing_interval ?: 'month';
        $planPrice = $user->plan->priceCentsForInterval($interval);

        return (int) round(($remainingSeconds / $totalSeconds) * $planPrice);
    }

    public function applyPlanConversionCredit(User $user, int $amountCents, StripeClient $stripe): ?UserCredit
    {
        if ($amountCents <= 0 || !$user->stripe_customer_id) {
            return null;
        }

        // Stripe customer balance: negative = credit
        $stripe->customers->createBalanceTransaction($user->stripe_customer_id, [
            'amount' => -1 * $amountCents,
            'currency' => strtolower($user->plan?->currency ?? 'usd'),
            'description' => 'PAYG plan conversion credit',
        ]);

        return UserCredit::create([
            'user_id' => $user->id,
            'amount_cents' => $amountCents,
            'reason' => UserCredit::REASON_PLAN_CONVERSION,
        ]);
    }

    public function canInvoiceUser(User $user): bool
    {
        if (!config('billing.payg_invoice_enabled')) {
            return false;
        }

        $allowlist = config('billing.payg_invoice_user_ids', []);
        if ($allowlist !== [] && !in_array((int) $user->id, $allowlist, true)) {
            return false;
        }

        return true;
    }

    protected function maybeSendThresholdAlerts(User $user, UsageMeter $meter): void
    {
        $included = (int) $meter->included_quantity;
        if ($included <= 0) {
            return;
        }

        $pct = ($meter->used_quantity / $included) * 100;
        $sent = $meter->alerts_sent ?? [];
        $toSend = [];

        if ($pct >= 80 && !in_array('80', $sent, true)) {
            $toSend[] = '80';
        }
        if ($pct >= 100 && !in_array('100', $sent, true)) {
            $toSend[] = '100';
        }

        $unit = $this->resolveOveragePrice($user);
        $cost = $meter->overage_quantity * (int) ($unit?->unit_price_cents ?? 0);
        $spendCap = $this->effectiveSpendCapCents($user);
        if ($cost >= $spendCap && !in_array('spend_cap', $sent, true)) {
            $toSend[] = 'spend_cap';
        }

        if ($toSend === []) {
            return;
        }

        try {
            foreach ($toSend as $threshold) {
                \Illuminate\Support\Facades\Mail::to($user->email)->send(
                    new \App\Mail\PaygUsageAlertMail($user, $meter, $threshold, $cost)
                );
            }
            $meter->alerts_sent = array_values(array_unique(array_merge($sent, $toSend)));
            $meter->save();
        } catch (\Throwable $e) {
            Log::warning('PAYG threshold alert failed', [
                'user_id' => $user->id,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
