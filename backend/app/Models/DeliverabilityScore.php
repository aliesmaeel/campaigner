<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DeliverabilityScore extends Model
{
    protected $fillable = [
        'user_id',
        'domain',
        'score',
        'spf_status',
        'dkim_status',
        'dmarc_status',
        'bounce_rate',
        'complaint_rate',
        'details',
        'checked_at',
    ];

    protected $casts = [
        'score' => 'integer',
        'bounce_rate' => 'float',
        'complaint_rate' => 'float',
        'details' => 'array',
        'checked_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
