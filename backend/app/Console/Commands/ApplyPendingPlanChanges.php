<?php

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;
use Stripe\StripeClient;

#[Signature('billing:apply-pending-changes')]
#[Description('Applies scheduled downgrades whose effective date has arrived')]
class ApplyPendingPlanChanges extends Command
{
    /**
     * Run hourly. For every user whose scheduled downgrade is due, update the
     * Stripe subscription to the new price with no proration (since we're at
     * the period boundary, there's nothing to prorate).
     */
    public function handle(): int
    {
        $stripe = new StripeClient(config('services.stripe.secret'));

        $users = User::whereNotNull('next_plan_id')
            ->whereNotNull('stripe_subscription_id')
            ->where('subscription_status', 'active')
            ->whereNotNull('current_period_end')
            ->where('current_period_end', '<=', now()->addHour()) // imminent or already passed
            ->with(['plan', 'nextPlan'])
            ->get();

        if ($users->isEmpty()) {
            $this->info('No pending plan changes to apply.');
            return self::SUCCESS;
        }

        $this->info("Applying {$users->count()} pending plan change(s)…");

        foreach ($users as $user) {
            $newPlan = $user->nextPlan;
            if (!$newPlan || !$newPlan->stripe_price_id) {
                $this->warn("Skipping user {$user->id}: next plan is missing or not synced to Stripe.");
                continue;
            }

            try {
                $sub = $stripe->subscriptions->retrieve($user->stripe_subscription_id, []);
                $itemId = $sub->items->data[0]->id ?? null;
                if (!$itemId) {
                    $this->error("User {$user->id}: could not locate subscription item.");
                    continue;
                }

                $updated = $stripe->subscriptions->update($user->stripe_subscription_id, [
                    'items' => [['id' => $itemId, 'price' => $newPlan->stripe_price_id]],
                    'proration_behavior' => 'none', // we're at the boundary, no proration needed
                    'metadata' => [
                        'user_id' => (string) $user->id,
                        'plan_id' => (string) $newPlan->id,
                    ],
                ]);

                $endTs = $updated->items->data[0]->current_period_end
                    ?? $updated->current_period_end
                    ?? $updated->cancel_at
                    ?? null;
                $user->update([
                    'plan_id' => $newPlan->id,
                    'next_plan_id' => null,
                    'subscription_status' => $updated->status,
                    'current_period_end' => $endTs
                        ? Carbon::createFromTimestamp($endTs)
                        : $user->current_period_end,
                ]);

                $this->info("User {$user->id} ({$user->email}): switched to {$newPlan->name}");
            } catch (\Throwable $e) {
                $this->error("User {$user->id}: " . $e->getMessage());
            }
        }

        return self::SUCCESS;
    }
}
