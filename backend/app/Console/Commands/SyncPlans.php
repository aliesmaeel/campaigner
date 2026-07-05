<?php

namespace App\Console\Commands;

use App\Models\Plan;
use App\Services\PlanStripeSyncService;
use Database\Seeders\PlanSeeder;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('plans:sync {--no-stripe : Upsert plans only; do not create Stripe annual prices}')]
#[Description('Upsert subscription plans from PlanSeeder and create missing Stripe annual prices')]
class SyncPlans extends Command
{
    public function handle(PlanStripeSyncService $planStripeSync): int
    {
        $syncStripe = !$this->option('no-stripe');

        if ($syncStripe && !config('services.stripe.secret')) {
            $this->error('Stripe secret key not configured. Set STRIPE_SECRET or run with --no-stripe.');

            return self::FAILURE;
        }

        $this->info('Seeding plans from PlanSeeder...');
        $this->call('db:seed', ['--class' => PlanSeeder::class, '--force' => true]);

        $created = 0;
        $alreadySynced = 0;
        $skipped = 0;
        $errors = 0;

        if ($syncStripe) {
            $plans = Plan::where('annual_price_cents', '>', 0)
                ->orderBy('sort_order')
                ->get();

            foreach ($plans as $plan) {
                if ($plan->stripe_annual_price_id) {
                    $this->line("  {$plan->slug}: already synced ({$plan->stripe_annual_price_id})");
                    $alreadySynced++;
                    continue;
                }

                try {
                    $before = $plan->stripe_annual_price_id;
                    $plan = $planStripeSync->sync($plan);
                    if ($plan->stripe_annual_price_id && $plan->stripe_annual_price_id !== $before) {
                        $this->line("  {$plan->slug}: created annual Stripe price {$plan->stripe_annual_price_id}");
                        $created++;
                    } else {
                        $this->line("  {$plan->slug}: no annual price created");
                        $skipped++;
                    }
                } catch (\Throwable $e) {
                    $this->error("  {$plan->slug}: {$e->getMessage()}");
                    $errors++;
                }
            }
        }

        $freePlan = Plan::where('slug', 'free')->first();
        if ($freePlan && $syncStripe) {
            $this->line('  free: skipped (no annual pricing)');
            $skipped++;
        }

        $this->newLine();
        $this->table(
            ['Slug', 'Monthly', 'Annual', 'Annual Stripe price'],
            Plan::orderBy('sort_order')->get()->map(fn (Plan $plan) => [
                $plan->slug,
                $this->formatCents($plan->price_cents, $plan->currency),
                $plan->annual_price_cents
                    ? $this->formatCents($plan->annual_price_cents, $plan->currency)
                    : '—',
                $plan->stripe_annual_price_id ?: '—',
            ]),
        );

        if ($syncStripe) {
            $this->info("Done. {$created} annual price(s) created, {$alreadySynced} already synced.");
            if ($errors > 0) {
                $this->warn("{$errors} plan(s) failed Stripe sync.");

                return self::FAILURE;
            }
        } else {
            $this->info('Done. Plans upserted (Stripe sync skipped).');
        }

        return self::SUCCESS;
    }

    private function formatCents(int $cents, string $currency): string
    {
        return strtoupper($currency) . ' ' . number_format($cents / 100, 2);
    }
}
