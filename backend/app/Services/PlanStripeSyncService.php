<?php

namespace App\Services;

use App\Models\OveragePrice;
use App\Models\Plan;
use App\Models\UsageMeter;
use Stripe\StripeClient;

class PlanStripeSyncService
{
    public function sync(Plan $plan): Plan
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            throw new \RuntimeException('Stripe secret key not configured');
        }

        $stripe = new StripeClient($secret);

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
                'recurring' => ['interval' => 'month'],
                'metadata' => ['plan_id' => $plan->id],
            ]);
            $plan->stripe_price_id = $price->id;
        }

        if ($plan->annual_price_cents && !$plan->stripe_annual_price_id) {
            $annualPrice = $stripe->prices->create([
                'product' => $plan->stripe_product_id,
                'unit_amount' => $plan->annual_price_cents,
                'currency' => $plan->currency,
                'recurring' => ['interval' => 'year'],
                'metadata' => ['plan_id' => $plan->id, 'interval' => 'year'],
            ]);
            $plan->stripe_annual_price_id = $annualPrice->id;
        }

        $plan->save();

        return $plan->fresh();
    }

    /**
     * Sync an overage unit price to a Stripe one-time price (used as rate reference
     * when creating invoice items). Recreates the price when unit amount changes.
     */
    public function syncOveragePrice(OveragePrice $overagePrice): OveragePrice
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            throw new \RuntimeException('Stripe secret key not configured');
        }

        $stripe = new StripeClient($secret);
        $plan = $overagePrice->plan;
        $productId = $plan?->stripe_product_id;

        if (!$productId) {
            $product = $stripe->products->create([
                'name' => $plan
                    ? "{$plan->name} email overage"
                    : 'Email overage (platform default)',
                'metadata' => [
                    'overage_price_id' => (string) $overagePrice->id,
                    'plan_id' => $plan ? (string) $plan->id : 'default',
                    'metric' => $overagePrice->metric,
                ],
            ]);
            $productId = $product->id;
        }

        // Stripe prices are immutable — create a new one whenever missing or we need a fresh ID.
        if (!$overagePrice->stripe_price_id) {
            $price = $stripe->prices->create([
                'product' => $productId,
                'unit_amount' => $overagePrice->unit_price_cents,
                'currency' => $overagePrice->currency ?: 'usd',
                'metadata' => [
                    'overage_price_id' => (string) $overagePrice->id,
                    'metric' => $overagePrice->metric ?: UsageMeter::METRIC_EMAILS_SENT,
                    'type' => 'overage',
                ],
            ]);
            $overagePrice->stripe_price_id = $price->id;
            $overagePrice->save();
        }

        return $overagePrice->fresh();
    }
}
