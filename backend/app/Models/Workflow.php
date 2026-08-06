<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Workflow extends Model
{
    use UsesDemoConnection;

    public const STATUS_DRAFT = 'draft';
    public const STATUS_ACTIVE = 'active';
    public const STATUS_PAUSED = 'paused';

    public const TRIGGER_TAG_ADDED = 'tag_added';
    public const TRIGGER_CAMPAIGN_ENGAGEMENT = 'campaign_engagement';
    public const TRIGGER_FORM_SUBMISSION = 'form_submission';

    protected $fillable = [
        'workspace_id',
        'name',
        'status',
        'trigger_type',
        'trigger_config',
        'from_name',
        'from_email',
        'reply_to',
    ];

    protected $casts = [
        'trigger_config' => 'array',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function steps(): HasMany
    {
        return $this->hasMany(WorkflowStep::class)->orderBy('position');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(WorkflowEnrollment::class);
    }

    public function isActive(): bool
    {
        return $this->status === self::STATUS_ACTIVE;
    }
}
