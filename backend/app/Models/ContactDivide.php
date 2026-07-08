<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ContactDivide extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'segments',
        'tag_prefix',
        'status',
        'total_contacts',
        'processed_contacts',
        'segment_counts',
        'error',
        'started_at',
        'completed_at',
    ];

    protected $casts = [
        'segment_counts' => 'array',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function getProgressPercentageAttribute(): float
    {
        if ($this->total_contacts === 0) {
            return $this->status === 'completed' ? 100 : 0;
        }

        return round(($this->processed_contacts / $this->total_contacts) * 100, 2);
    }
}
