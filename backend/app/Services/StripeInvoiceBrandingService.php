<?php

namespace App\Services;

use App\Support\InvoiceBranding;
use Stripe\StripeClient;

class StripeInvoiceBrandingService
{
    /**
     * @return array<string, mixed>|null
     */
    public function currentAccountBusinessProfile(): ?array
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            return null;
        }

        $stripe = new StripeClient($secret);
        $account = $stripe->accounts->retrieve();
        $profile = $account->business_profile ?? null;
        if (!$profile) {
            return null;
        }

        $address = $profile->support_address ?? null;

        return [
            'business_name' => (string) ($profile->name ?? ''),
            'website' => (string) ($profile->url ?? ''),
            'support_address_line1' => (string) ($address->line1 ?? ''),
            'support_address_city' => (string) ($address->city ?? ''),
            'support_address_state' => (string) ($address->state ?? ''),
            'support_address_postal_code' => (string) ($address->postal_code ?? ''),
            'support_address_country' => (string) ($address->country ?? ''),
            'support_phone' => (string) ($profile->support_phone ?? ''),
        ];
    }

    /**
     * Apply SwiftCampaign footer to a Stripe invoice (draft or open if still editable).
     */
    public function applyFooterToInvoice(string $invoiceId): void
    {
        $secret = config('services.stripe.secret');
        if (!$secret) {
            return;
        }

        $stripe = new StripeClient($secret);
        $invoice = $stripe->invoices->retrieve($invoiceId, []);

        if (!in_array($invoice->status, ['draft', 'open'], true)) {
            return;
        }

        if (($invoice->footer ?? '') === InvoiceBranding::footer()) {
            return;
        }

        $stripe->invoices->update($invoiceId, [
            'footer' => InvoiceBranding::footer(),
        ]);
    }
}
