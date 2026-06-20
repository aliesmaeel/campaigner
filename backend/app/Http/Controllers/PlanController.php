<?php

namespace App\Http\Controllers;

use App\Models\Plan;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Stripe\StripeClient;

class PlanController extends Controller
{
    private function stripe(): StripeClient
    {
        return new StripeClient(config('services.stripe.secret'));
    }

    public function publicIndex()
    {
        return response()->json(
            Plan::where('is_active', true)
                ->whereNotNull('stripe_price_id')
                ->orderBy('sort_order')
                ->orderBy('price_cents')
                ->get()
        );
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
            || isset($data['currency']) && $data['currency'] != $plan->currency
            || isset($data['interval']) && $data['interval'] != $plan->interval;

        $plan->update($data);

        if ($priceChanged && $plan->stripe_product_id) {
            $plan->update(['stripe_price_id' => null]);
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
        if (!config('services.stripe.secret')) {
            return response()->json(['message' => 'Stripe secret key not configured'], 500);
        }

        $stripe = $this->stripe();

        try {
            if (!$plan->stripe_product_id) {
                $product = $stripe->products->create([
                    'name' => $plan->name,
                    'description' => $plan->description ?: null,
                    'metadata' => ['plan_id' => $plan->id, 'slug' => $plan->slug],
                ]);
                $plan->stripe_product_id = $product->id;
            } else {
                $stripe->products->update($plan->stripe_product_id, [
                    'name' => $plan->name,
                    'description' => $plan->description ?: null,
                ]);
            }

            if (!$plan->stripe_price_id) {
                $price = $stripe->prices->create([
                    'product' => $plan->stripe_product_id,
                    'unit_amount' => $plan->price_cents,
                    'currency' => $plan->currency,
                    'recurring' => ['interval' => $plan->interval],
                    'metadata' => ['plan_id' => $plan->id],
                ]);
                $plan->stripe_price_id = $price->id;
            }

            $plan->save();
        } catch (\Throwable $e) {
            return response()->json(['message' => 'Stripe sync failed: ' . $e->getMessage()], 502);
        }

        return response()->json($plan->fresh());
    }

    private function validatePayload(Request $request, ?int $ignoreId = null): array
    {
        return $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'nullable|string|max:255|unique:plans,slug' . ($ignoreId ? ",$ignoreId" : ''),
            'description' => 'nullable|string',
            'price_cents' => 'required|integer|min:0',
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
