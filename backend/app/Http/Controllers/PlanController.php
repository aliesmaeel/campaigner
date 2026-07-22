<?php

namespace App\Http\Controllers;

use App\Models\OveragePrice;
use App\Models\Plan;
use App\Models\UsageMeter;
use App\Services\PlanStripeSyncService;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

class PlanController extends Controller
{
    public function __construct(private PlanStripeSyncService $planStripeSync) {}

    public function publicIndex()
    {
        $metric = UsageMeter::METRIC_EMAILS_SENT;
        $defaultOverage = OveragePrice::whereNull('plan_id')
            ->where('metric', $metric)
            ->first();

        $plans = Plan::where('is_active', true)
            ->whereNotNull('stripe_price_id')
            ->with(['overagePrices' => fn ($q) => $q->where('metric', $metric)])
            ->orderBy('sort_order')
            ->orderBy('price_cents')
            ->get()
            ->map(function (Plan $plan) use ($defaultOverage) {
                $payload = $plan->toArray();
                unset($payload['overage_prices']);

                // PAYG is only available on paid plans.
                if ((int) $plan->price_cents > 0) {
                    $overage = $plan->overagePrices->first() ?? $defaultOverage;
                    $payload['overage_unit_price_cents'] = $overage?->unit_price_cents;
                    $payload['overage_currency'] = $overage?->currency ?? $plan->currency;
                } else {
                    $payload['overage_unit_price_cents'] = null;
                    $payload['overage_currency'] = null;
                }

                return $payload;
            });

        return response()->json($plans);
    }

    public function index()
    {
        return response()->json(Plan::orderBy('sort_order')->orderBy('price_cents')->get());
    }

    public function store(Request $request)
    {
        $data = $this->validatePayload($request);
        $data['slug'] = $data['slug'] ?? Str::slug($data['name']);

        $plan = Plan::create($data);
        $this->ensureSingleDefault($plan);
        $this->ensureSingleFeatured($plan);
        return response()->json($plan->fresh(), 201);
    }

    public function update(Request $request, Plan $plan)
    {
        $data = $this->validatePayload($request, $plan->id);
        $priceChanged = isset($data['price_cents']) && $data['price_cents'] != $plan->price_cents
            || isset($data['annual_price_cents']) && $data['annual_price_cents'] != $plan->annual_price_cents
            || isset($data['currency']) && $data['currency'] != $plan->currency
            || isset($data['interval']) && $data['interval'] != $plan->interval;

        $plan->update($data);

        if ($priceChanged && $plan->stripe_product_id) {
            $plan->update(['stripe_price_id' => null, 'stripe_annual_price_id' => null]);
        }

        $this->ensureSingleDefault($plan);
        $this->ensureSingleFeatured($plan);
        return response()->json($plan->fresh());
    }

    /**
     * Only one plan may be marked default at any time.
     * If the plan we just saved is default, unset every other one.
     */
    private function ensureSingleDefault(Plan $plan): void
    {
        if ($plan->is_default) {
            Plan::where('id', '!=', $plan->id)->where('is_default', true)->update(['is_default' => false]);
        }
    }

    /**
     * Only one plan may be marked featured at any time.
     * If the plan we just saved is featured, unset every other one.
     */
    private function ensureSingleFeatured(Plan $plan): void
    {
        if ($plan->is_featured) {
            Plan::where('id', '!=', $plan->id)->where('is_featured', true)->update(['is_featured' => false]);
        }
    }

    public function destroy(Plan $plan)
    {
        if ($plan->users()->exists()) {
            return response()->json(['message' => 'Cannot delete plan — it has active subscribers'], 422);
        }
        $plan->delete();
        return response()->json(['message' => 'Plan deleted']);
    }

    public function syncToStripe(Plan $plan)
    {
        try {
            $plan = $this->planStripeSync->sync($plan);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Stripe sync failed: ' . $e->getMessage()], 502);
        }

        return response()->json($plan);
    }

    private function validatePayload(Request $request, ?int $ignoreId = null): array
    {
        return $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'nullable|string|max:255|unique:plans,slug' . ($ignoreId ? ",$ignoreId" : ''),
            'description' => 'nullable|string',
            'price_cents' => 'required|integer|min:0',
            'annual_price_cents' => 'nullable|integer|min:0',
            'currency' => 'nullable|string|size:3',
            'interval' => 'nullable|in:month,year',
            'contacts_limit' => 'nullable|integer|min:0',
            'emails_per_month_limit' => 'nullable|integer|min:0',
            'workspaces_limit' => 'nullable|integer|min:0',
            'features' => 'nullable|array',
            'is_active' => 'nullable|boolean',
            'is_default' => 'nullable|boolean',
            'is_featured' => 'nullable|boolean',
            'sort_order' => 'nullable|integer',
        ]);
    }
}
