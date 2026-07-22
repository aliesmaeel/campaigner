<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UsageMeter extends Model
{
    public const METRIC_EMAILS_SENT = 'emails_sent';

    protected $fillable = [
        'user_id',
        'metric',
        'period_start',
        'period_end',
        'included_quantity',
        'used_quantity',
        'overage_quantity',
        'alerts_sent',
    ];

    protected function casts(): array
    {
        return [
            'period_start' => 'datetime',
            'period_end' => 'datetime',
            'included_quantity' => 'integer',
            'used_quantity' => 'integer',
            'overage_quantity' => 'integer',
            'alerts_sent' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
