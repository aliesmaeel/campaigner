<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Invoice / Stripe billing branding
    |--------------------------------------------------------------------------
    |
    | Shown on Stripe-hosted invoices and PDFs (business header + footer).
    | Override via .env in production if needed.
    |
    */

    'business_name' => env('INVOICE_BUSINESS_NAME', 'SwiftCampaign'),

    'website' => env('INVOICE_WEBSITE', 'https://swiftcampaign.net/'),

    'address_line1' => env('INVOICE_ADDRESS_LINE1', 'The Walk, Roath'),

    'address_city' => env('INVOICE_ADDRESS_CITY', 'Cardiff'),

    'address_country' => env('INVOICE_ADDRESS_COUNTRY', 'GB'),

    'phone' => env('INVOICE_PHONE', '07770836949'),

    'phone_e164' => env('INVOICE_PHONE_E164', '+447770836949'),

];
