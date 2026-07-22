<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Pay-as-you-go overage invoicing
    |--------------------------------------------------------------------------
    |
    | When false (dark launch), meters and pending charges are recorded but
    | Stripe invoice items are not created. Set true to bill overage.
    |
    */
    'payg_invoice_enabled' => (bool) env('PAYG_INVOICE_ENABLED', false),

    /*
    | Comma-separated user IDs allowed to receive invoices during beta.
    | Empty = all payg-enabled users when payg_invoice_enabled is true.
    */
    'payg_invoice_user_ids' => array_values(array_filter(array_map(
        'intval',
        explode(',', (string) env('PAYG_INVOICE_USER_IDS', ''))
    ))),
];
