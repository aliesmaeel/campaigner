<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FormSubmissionBlock extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'block_reason',
        'blocked_value',
        'request_data',
        'http_status',
        'blocked_at',
        'is_suspicious',
    ];

    protected $casts = [
        'request_data' => 'array',
        'blocked_at' => 'datetime',
        'is_suspicious' => 'boolean',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}