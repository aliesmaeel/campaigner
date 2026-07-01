<?php

namespace App\Console\Commands;

use App\Support\InvoiceBranding;
use App\Services\StripeInvoiceBrandingService;
use Illuminate\Console\Command;

class SyncStripeInvoiceBranding extends Command
{
    protected $signature = 'stripe:sync-invoice-branding';

    protected $description = 'Show SwiftCampaign invoice branding and Stripe Dashboard setup steps';

    public function handle(StripeInvoiceBrandingService $branding): int
    {
        $targets = InvoiceBranding::stripeDashboardTargets();

        $this->info('SwiftCampaign invoice branding');
        $this->newLine();

        $current = $branding->currentAccountBusinessProfile();
        if ($current) {
            $this->comment('Current Stripe sender block (invoice header):');
            $this->line('  Name: ' . ($current['business_name'] ?: '—'));
            $this->line('  Website: ' . ($current['website'] ?: '—'));
            if ($current['support_address_city'] || $current['support_address_postal_code']) {
                $this->line('  Address: ' . trim(implode(', ', array_filter([
                    $current['support_address_line1'] !== 'address_full_match' ? $current['support_address_line1'] : null,
                    $current['support_address_city'],
                    $current['support_address_postal_code'],
                    $current['support_address_country'],
                ]))));
            }
            if ($current['support_phone']) {
                $this->line('  Phone: ' . $current['support_phone']);
            }
            $this->newLine();
        }

        $this->comment('Target sender block (set in Stripe Dashboard):');
        $this->line('  ' . $targets['business_name']);
        $this->line('  ' . $targets['website']);
        $this->newLine();

        $this->warn('The invoice header/sender block is controlled by Stripe, not the app.');
        $this->warn('Update it once in Stripe Dashboard → Settings → Business details:');
        $this->line('  https://dashboard.stripe.com/settings/business-details');
        $this->newLine();
        $this->line('  1. Business name → ' . $targets['business_name']);
        $this->line('  2. Website → ' . $targets['website']);
        $this->line('  3. Support address → clear city, state, and postal code');
        $this->line('  4. Support address line 1 → ' . $targets['support_address_line1']);
        $this->line('  5. Support phone → leave blank');
        $this->newLine();

        $this->comment('Invoice footer (applied automatically by the app on new invoices):');
        $this->line(InvoiceBranding::footer());

        return self::SUCCESS;
    }
}
