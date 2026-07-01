<?php

namespace App\Support;

class InvoiceBranding
{
    public static function businessName(): string
    {
        return (string) config('invoice.business_name', 'SwiftCampaign');
    }

    public static function website(): string
    {
        return (string) config('invoice.website', 'https://swiftcampaign.net/');
    }

    public static function phoneDisplay(): string
    {
        return (string) config('invoice.phone', '07770836949');
    }

    public static function phoneE164(): string
    {
        return (string) config('invoice.phone_e164', '+447770836949');
    }

    public static function addressLine1(): string
    {
        return (string) config('invoice.address_line1', 'The Walk, Roath');
    }

    public static function addressCity(): string
    {
        return (string) config('invoice.address_city', 'Cardiff');
    }

    public static function addressCountry(): string
    {
        return (string) config('invoice.address_country', 'GB');
    }

    public static function addressSingleLine(): string
    {
        return self::addressLine1() . ', ' . self::addressCity();
    }

    /**
     * Footer printed on Stripe invoice PDFs and hosted invoice pages.
     */
    public static function footer(): string
    {
        return implode("\n", [
            self::businessName(),
            self::website(),
        ]);
    }

    /**
     * Target values for the Stripe Dashboard business profile (invoice header / sender block).
     * Stripe does not allow updating your own account via API — set these manually.
     *
     * @return array<string, mixed>
     */
    public static function stripeDashboardTargets(): array
    {
        return [
            'business_name' => self::businessName(),
            'website' => rtrim(self::website(), '/'),
            'support_address_line1' => self::website(),
            'support_address_city' => '',
            'support_address_state' => '',
            'support_address_postal_code' => '',
            'support_address_country' => self::addressCountry(),
            'support_phone' => '',
        ];
    }
}
