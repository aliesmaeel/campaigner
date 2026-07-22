<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OveragePrice extends Model
{
    protected $fillable = [
        'plan_id',
        'metric',
        'unit_price_cents',
        'currency',
        'stripe_price_id',
    ];

    protected function casts(): array
    {
        return [
            'unit_price_cents' => 'integer',
        ];
    }

    public function plan(): BelongsTo
    {
        return $this->belongsTo(Plan::class);
    }
}
