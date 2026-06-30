<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ContactTransfer extends Model
{
    protected $fillable = [
        'user_id',
        'source_workspace_id',
        'target_workspace_id',
        'status',
        'transfer_all',
        'contact_ids',
        'on_duplicate',
        'preserve_tags',
        'total_contacts',
        'processed_contacts',
        'transferred_count',
        'merged_count',
        'skipped_count',
        'failed_count',
        'errors',
        'error_message',
        'started_at',
        'completed_at',
    ];

    protected $casts = [
        'transfer_all' => 'boolean',
        'contact_ids' => 'array',
        'preserve_tags' => 'boolean',
        'errors' => 'array',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function sourceWorkspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class, 'source_workspace_id');
    }

    public function targetWorkspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class, 'target_workspace_id');
    }

    public function getProgressPercentageAttribute(): float
    {
        if ($this->total_contacts === 0) {
            return 0;
        }

        return round(($this->processed_contacts / $this->total_contacts) * 100, 2);
    }
}
