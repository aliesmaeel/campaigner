<?php

namespace Database\Seeders;

use App\Models\Plan;
use Illuminate\Database\Seeder;

class PlanSeeder extends Seeder
{
    public function run(): void
    {
        $plans = [
            [
                'slug' => 'free',
                'name' => 'Free',
                'description' => 'Try SwiftCampaign with no credit card.',
                'price_cents' => 0,
                'currency' => 'usd',
                'interval' => 'month',
                'contacts_limit' => 100,
                'emails_per_month_limit' => 500,
                'workspaces_limit' => 1,
                'features' => [
                    '1 workspace',
                    'Visual campaign editor',
                    'Unsubscribe & bounce handling',
                    'Basic analytics',
                ],
                'stripe_product_id' => 'prod_UjkvrRQHfDLrbK',
                'stripe_price_id' => 'price_1TkHPkLsLKvcXVM5NKwZofwo',
                'is_active' => true,
                'is_default' => true,
                'is_featured' => false,
                'sort_order' => 0,
            ],
            [
                'slug' => 'starter',
                'name' => 'Starter',
                'description' => 'For solo creators getting started with email marketing.',
                'price_cents' => 900,
                'annual_price_cents' => 9180,
                'currency' => 'usd',
                'interval' => 'month',
                'contacts_limit' => 2500,
                'emails_per_month_limit' => 10000,
                'workspaces_limit' => 1,
                'features' => [
                    'Everything in Free',
                    'Custom sending domain',
                    'Email templates',
                    'Contact tags & segments',
                ],
                'stripe_product_id' => 'prod_Ujkx6gTLUJXhy3',
                'stripe_price_id' => 'price_1TkHRQLsLKvcXVM5jyKcrGd5',
                'is_active' => true,
                'is_default' => false,
                'is_featured' => false,
                'sort_order' => 1,
            ],
            [
                'slug' => 'growth',
                'name' => 'Growth',
                'description' => 'For growing teams that need more volume and collaboration.',
                'price_cents' => 2900,
                'annual_price_cents' => 29580,
                'currency' => 'usd',
                'interval' => 'month',
                'contacts_limit' => 10000,
                'emails_per_month_limit' => 50000,
                'workspaces_limit' => 3,
                'features' => [
                    'Everything in Starter',
                    'Team permissions',
                    'Multiple workspaces',
                    'Priority email delivery',
                ],
                'stripe_product_id' => 'prod_Ujl0dM9NPnK4gK',
                'stripe_price_id' => 'price_1TkHUtLsLKvcXVM5M5T66nmF',
                'is_active' => true,
                'is_default' => false,
                'is_featured' => true,
                'sort_order' => 2,
            ],
            [
                'slug' => 'scale',
                'name' => 'Scale',
                'description' => 'For businesses scaling fast with large lists and high send volume',
                'price_cents' => 50000,
                'annual_price_cents' => 510000,
                'currency' => 'usd',
                'interval' => 'month',
                'contacts_limit' => 75000,
                'emails_per_month_limit' => 100000,
                'workspaces_limit' => 5,
                'features' => [
                    'Everything in Growth',
                    'Higher send limits',
                    'Priority support',
                    'Dedicated onboarding',
                ],
                'stripe_product_id' => 'prod_Ujl4YXEb8ep2CA',
                'stripe_price_id' => 'price_1TkHXvLsLKvcXVM5RxLO7X8e',
                'is_active' => true,
                'is_default' => false,
                'is_featured' => false,
                'sort_order' => 3,
            ],
        ];

        foreach ($plans as $data) {
            Plan::updateOrCreate(['slug' => $data['slug']], $data);
        }

        $defaultSlug = collect($plans)->firstWhere('is_default', true)['slug'] ?? 'free';
        Plan::where('slug', '!=', $defaultSlug)->update(['is_default' => false]);
        Plan::where('slug', $defaultSlug)->update(['is_default' => true]);

        $featuredSlug = collect($plans)->firstWhere('is_featured', true)['slug'] ?? null;
        if ($featuredSlug) {
            Plan::where('slug', '!=', $featuredSlug)->update(['is_featured' => false]);
            Plan::where('slug', $featuredSlug)->update(['is_featured' => true]);
        }
    }
}
