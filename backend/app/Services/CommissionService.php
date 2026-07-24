<?php

namespace App\Services;

use App\Models\Commission;
use App\Models\User;
use Illuminate\Support\Facades\Log;
use Stripe\StripeClient;

class CommissionService
{
    /**
     * Record a pending commission from a paid Stripe invoice (idempotent by invoice id).
     */
    public function recordFromInvoice(User $customer, object $invoice): ?Commission
    {
        if (! $customer->sales_person_id) {
            return null;
        }

        $invoiceId = $invoice->id ?? null;
        if (! $invoiceId) {
            return null;
        }

        $amountPaid = (int) ($invoice->amount_paid ?? 0);
        if ($amountPaid <= 0) {
            return null;
        }

        $existing = Commission::query()
            ->where('stripe_invoice_id', $invoiceId)
            ->first();
        if ($existing) {
            return $existing;
        }

        $percentage = (int) config('commission.percentage', 15);
        $baseRate = (float) config('commission.base_rate', 0.7);
        if ($baseRate < 0) {
            $baseRate = 0;
        }
        if ($baseRate > 1) {
            $baseRate = 1;
        }

        // Commission = payment × base_rate × percentage%  (e.g. $500 × 0.7 × 15%)
        $amountCents = (int) round($amountPaid * $baseRate * $percentage / 100);
        if ($amountCents <= 0) {
            return null;
        }

        $currency = strtolower((string) ($invoice->currency ?? 'usd'));
        $subscriptionId = null;
        if (isset($invoice->subscription) && is_string($invoice->subscription)) {
            $subscriptionId = $invoice->subscription;
        } elseif (isset($invoice->parent->subscription_details->subscription)) {
            $subscriptionId = $invoice->parent->subscription_details->subscription;
        }

        try {
            return Commission::create([
                'sales_person_id' => $customer->sales_person_id,
                'customer_id' => $customer->id,
                'stripe_invoice_id' => $invoiceId,
                'stripe_subscription_id' => $subscriptionId,
                'amount_cents' => $amountCents,
                'payment_amount_cents' => $amountPaid,
                'percentage' => $percentage,
                'currency' => $currency,
                'status' => Commission::STATUS_PENDING,
            ]);
        } catch (\Illuminate\Database\QueryException $e) {
            // Race on unique stripe_invoice_id — return the winner.
            $existing = Commission::query()
                ->where('stripe_invoice_id', $invoiceId)
                ->first();
            if ($existing) {
                return $existing;
            }
            Log::warning('Commission create failed', [
                'invoice_id' => $invoiceId,
                'error' => $e->getMessage(),
            ]);

            return null;
        }
    }

    /**
     * Record commission for the first paid invoice on a new Checkout subscription.
     * Used by confirmCheckout / checkout.session.completed when webhooks are delayed.
     *
     * @param  object|null  $invoice  Optional preloaded invoice (tests / callers that already fetched it)
     */
    public function recordFromCheckout(
        User $customer,
        string $subscriptionId,
        ?object $invoice = null,
        ?StripeClient $stripe = null,
    ): ?Commission {
        if (! $customer->sales_person_id || $subscriptionId === '') {
            return null;
        }

        if ($invoice === null) {
            try {
                $stripe ??= new StripeClient(config('services.stripe.secret'));
                $sub = $stripe->subscriptions->retrieve($subscriptionId, [
                    'expand' => ['latest_invoice'],
                ]);
                $latest = $sub->latest_invoice ?? null;
                if (is_string($latest) && $latest !== '') {
                    $latest = $stripe->invoices->retrieve($latest);
                }
                $invoice = is_object($latest) ? $latest : null;
            } catch (\Throwable $e) {
                Log::warning('Commission checkout invoice fetch failed', [
                    'subscription_id' => $subscriptionId,
                    'user_id' => $customer->id,
                    'error' => $e->getMessage(),
                ]);

                return null;
            }
        }

        if (! $invoice) {
            return null;
        }

        $subscriptionFromInvoice = null;
        if (isset($invoice->subscription) && is_string($invoice->subscription)) {
            $subscriptionFromInvoice = $invoice->subscription;
        }

        $normalized = (object) [
            'id' => $invoice->id ?? null,
            'amount_paid' => $invoice->amount_paid ?? 0,
            'currency' => $invoice->currency ?? 'usd',
            'subscription' => $subscriptionFromInvoice ?: $subscriptionId,
        ];

        return $this->recordFromInvoice($customer, $normalized);
    }

    /**
     * Void all pending commissions for a customer (e.g. after subscription cancel).
     * Paid commissions are left unchanged. Returns number of rows voided.
     */
    public function voidPendingForCustomer(User $customer): int
    {
        return Commission::query()
            ->where('customer_id', $customer->id)
            ->where('status', Commission::STATUS_PENDING)
            ->update([
                'status' => Commission::STATUS_VOID,
                'paid_at' => null,
                'updated_at' => now(),
            ]);
    }
}
