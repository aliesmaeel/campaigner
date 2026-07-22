<?php

namespace App\Console\Commands;

use App\Models\OverageCharge;
use App\Models\User;
use App\Services\PaygMeterService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Stripe\StripeClient;

#[Signature('billing:reconcile-overage')]
#[Description('Creates Stripe invoice items for pending PAYG email overage charges')]
class ReconcileOverageCharges extends Command
{
    public function handle(PaygMeterService $payg): int
    {
        if (!config('billing.payg_invoice_enabled')) {
            $this->info('PAYG invoicing disabled (PAYG_INVOICE_ENABLED=false). Skipping.');
            return self::SUCCESS;
        }

        $secret = config('services.stripe.secret');
        if (!$secret) {
            $this->error('Stripe secret not configured.');
            return self::FAILURE;
        }

        $stripe = new StripeClient($secret);

        $charges = OverageCharge::with('user.plan')
            ->where('status', OverageCharge::STATUS_PENDING)
            ->where('quantity', '>', 0)
            ->where('amount_cents', '>', 0)
            ->get();

        if ($charges->isEmpty()) {
            $this->info('No pending overage charges.');
            return self::SUCCESS;
        }

        $this->info("Reconciling {$charges->count()} pending overage charge(s)…");

        foreach ($charges as $charge) {
            /** @var User|null $user */
            $user = $charge->user;
            if (!$user || !$user->payg_enabled) {
                continue;
            }

            if (!$payg->canInvoiceUser($user)) {
                $this->line("Skipping user {$user->id}: not on invoice allowlist.");
                continue;
            }

            if (!$user->stripe_customer_id) {
                $this->warn("User {$user->id}: no Stripe customer.");
                $charge->update(['status' => OverageCharge::STATUS_FAILED]);
                $user->update(['payg_overage_blocked' => true]);
                continue;
            }

            try {
                $currency = strtolower($user->plan?->currency ?: 'usd');
                $item = $stripe->invoiceItems->create([
                    'customer' => $user->stripe_customer_id,
                    'amount' => $charge->amount_cents,
                    'currency' => $currency,
                    'description' => sprintf(
                        'Email overage: %s sends (%s – %s)',
                        number_format($charge->quantity),
                        $charge->period_start?->toDateString(),
                        $charge->period_end?->toDateString()
                    ),
                    'metadata' => [
                        'user_id' => (string) $user->id,
                        'overage_charge_id' => (string) $charge->id,
                        'metric' => PaygMeterService::METRIC_EMAILS,
                    ],
                ]);

                $charge->update([
                    'stripe_invoice_item_id' => $item->id,
                    'status' => OverageCharge::STATUS_INVOICED,
                ]);

                $this->info("User {$user->id}: invoiced {$charge->quantity} emails ({$charge->amount_cents} cents).");
            } catch (\Throwable $e) {
                $this->error("User {$user->id}: " . $e->getMessage());
                $charge->update(['status' => OverageCharge::STATUS_FAILED]);
                $user->update(['payg_overage_blocked' => true]);
            }
        }

        return self::SUCCESS;
    }
}
