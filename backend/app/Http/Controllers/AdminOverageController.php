<?php

namespace App\Http\Controllers;

use App\Models\OverageCharge;
use App\Models\OveragePrice;
use App\Models\Plan;
use App\Models\UsageMeter;
use App\Models\User;
use App\Services\PlanStripeSyncService;
use Illuminate\Http\Request;

class AdminOverageController extends Controller
{
    public function __construct(private PlanStripeSyncService $planStripeSync) {}

    public function prices()
    {
        $prices = OveragePrice::with('plan:id,name,slug')
            ->orderByRaw('plan_id is null desc')
            ->orderBy('plan_id')
            ->get();

        return response()->json(['data' => $prices]);
    }

    public function upsertPrice(Request $request)
    {
        $data = $request->validate([
            'plan_id' => 'nullable|exists:plans,id',
            'metric' => 'nullable|in:emails_sent',
            'unit_price_cents' => 'required|integer|min:0',
            'currency' => 'nullable|string|size:3',
            'sync_stripe' => 'nullable|boolean',
        ]);

        $metric = $data['metric'] ?? UsageMeter::METRIC_EMAILS_SENT;
        $planId = $data['plan_id'] ?? null;

        $currency = $data['currency'] ?? null;
        if (!$currency && $planId) {
            $currency = Plan::find($planId)?->currency;
        }
        $currency = strtolower($currency ?: 'usd');

        $query = OveragePrice::where('metric', $metric);
        if ($planId === null) {
            $query->whereNull('plan_id');
        } else {
            $query->where('plan_id', $planId);
        }

        $price = $query->first();
        if ($price) {
            // Unit amount changed → force new Stripe price ID on next sync.
            if ((int) $price->unit_price_cents !== (int) $data['unit_price_cents']
                || strtolower($price->currency) !== $currency) {
                $price->stripe_price_id = null;
            }
            $price->update([
                'unit_price_cents' => $data['unit_price_cents'],
                'currency' => $currency,
            ]);
        } else {
            $price = OveragePrice::create([
                'plan_id' => $planId,
                'metric' => $metric,
                'unit_price_cents' => $data['unit_price_cents'],
                'currency' => $currency,
            ]);
        }

        if ($data['sync_stripe'] ?? true) {
            try {
                $price = $this->planStripeSync->syncOveragePrice($price->fresh());
            } catch (\Throwable $e) {
                return response()->json([
                    'message' => 'Saved locally but Stripe sync failed: ' . $e->getMessage(),
                    'data' => $price->fresh()->load('plan:id,name,slug'),
                ], 502);
            }
        }

        return response()->json(['data' => $price->fresh()->load('plan:id,name,slug')]);
    }

    public function syncPrice(OveragePrice $overagePrice)
    {
        try {
            $overagePrice->stripe_price_id = null;
            $overagePrice->save();
            $price = $this->planStripeSync->syncOveragePrice($overagePrice);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Stripe sync failed: ' . $e->getMessage()], 502);
        }

        return response()->json(['data' => $price->load('plan:id,name,slug')]);
    }

    public function review()
    {
        $meters = UsageMeter::with(['user:id,name,email,payg_enabled,payg_overage_blocked,plan_id', 'user.plan:id,name'])
            ->where('metric', UsageMeter::METRIC_EMAILS_SENT)
            ->where('overage_quantity', '>', 0)
            ->orderByDesc('overage_quantity')
            ->limit(100)
            ->get();

        $failed = OverageCharge::with(['user:id,name,email'])
            ->where('status', OverageCharge::STATUS_FAILED)
            ->orderByDesc('updated_at')
            ->limit(50)
            ->get();

        return response()->json([
            'high_overage' => $meters->map(fn (UsageMeter $m) => [
                'user_id' => $m->user_id,
                'name' => $m->user?->name,
                'email' => $m->user?->email,
                'plan' => $m->user?->plan?->name,
                'payg_enabled' => (bool) $m->user?->payg_enabled,
                'payg_overage_blocked' => (bool) $m->user?->payg_overage_blocked,
                'overage_quantity' => $m->overage_quantity,
                'used_quantity' => $m->used_quantity,
                'included_quantity' => $m->included_quantity,
                'period_start' => $m->period_start,
                'period_end' => $m->period_end,
            ]),
            'failed_charges' => $failed,
        ]);
    }
}
