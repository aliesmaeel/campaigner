<?php

namespace Database\Seeders;

use App\Models\OveragePrice;
use App\Models\Plan;
use App\Models\UsageMeter;
use Illuminate\Database\Seeder;

class OveragePriceSeeder extends Seeder
{
    public function run(): void
    {
        // Platform default: $0.001 per email = 0.1 cents — store as integer cents.
        // Use 1 cent per email as a sensible default for invoicing (Stripe min units).
        $default = OveragePrice::whereNull('plan_id')
            ->where('metric', UsageMeter::METRIC_EMAILS_SENT)
            ->first();

        if (!$default) {
            OveragePrice::create([
                'plan_id' => null,
                'metric' => UsageMeter::METRIC_EMAILS_SENT,
                'unit_price_cents' => 1, // $0.01 per overage email
                'currency' => 'usd',
            ]);
        }

        foreach (Plan::where('is_active', true)->where('price_cents', '>', 0)->get() as $plan) {
            $exists = OveragePrice::where('plan_id', $plan->id)
                ->where('metric', UsageMeter::METRIC_EMAILS_SENT)
                ->exists();

            if ($exists) {
                continue;
            }

            OveragePrice::create([
                'plan_id' => $plan->id,
                'metric' => UsageMeter::METRIC_EMAILS_SENT,
                'unit_price_cents' => 1,
                'currency' => $plan->currency ?: 'usd',
            ]);
        }
    }
}
