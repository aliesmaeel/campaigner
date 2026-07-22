<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserCredit extends Model
{
    public const REASON_PLAN_CONVERSION = 'plan_conversion';
    public const REASON_MANUAL_PURCHASE = 'manual_purchase';

    protected $fillable = [
        'user_id',
        'amount_cents',
        'reason',
    ];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
