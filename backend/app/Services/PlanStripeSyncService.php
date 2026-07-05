<?php

namespace App\Services;

use App\Models\Plan;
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
}
