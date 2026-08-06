<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkflowEnrollment extends Model
{
    use UsesDemoConnection;

    public const STATUS_ACTIVE = 'active';
    public const STATUS_CANCELLED = 'cancelled';
    public const STATUS_COMPLETED = 'completed';
    public const STATUS_COMPLETED_SKIPPED = 'completed_skipped';

    protected $fillable = [
        'workspace_id',
        'workflow_id',
        'contact_id',
        'trigger_context',
        'next_step_position',
        'status',
        'enrolled_at',
        'completed_at',
    ];

    protected $casts = [
        'trigger_context' => 'array',
        'next_step_position' => 'integer',
        'enrolled_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function workflow(): BelongsTo
    {
        return $this->belongsTo(Workflow::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function logs(): HasMany
    {
        return $this->hasMany(WorkflowStepLog::class);
    }
}
