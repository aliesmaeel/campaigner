<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Commission base rate
    |--------------------------------------------------------------------------
    |
    | Fraction of each paid invoice that is commissionable before applying
    | the percentage. Example: 0.7 means commission is calculated on 70% of
    | the payment (e.g. $500 × 0.7 × 15%).
    |
    */

    'base_rate' => (float) env('COMMISSION_BASE_RATE', 0.7),

    /*
    |--------------------------------------------------------------------------
    | Default commission percentage
    |--------------------------------------------------------------------------
    |
    | Applied to (payment × base_rate). Snapshotted onto each commission row.
    |
    */

    'percentage' => (int) env('COMMISSION_PERCENTAGE', 15),

];
