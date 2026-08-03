<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AssistantExport extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'user_id',
        'segment_id',
        'campaign_id',
        'status',
        'file_path',
        'total_rows',
        'processed_rows',
        'params',
        'error_message',
        'started_at',
        'completed_at',
    ];

    protected $casts = [
        'params' => 'array',
        'started_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function segment(): BelongsTo
    {
        return $this->belongsTo(Segment::class);
    }

    public function campaign(): BelongsTo
    {
        return $this->belongsTo(Campaign::class);
    }
}
