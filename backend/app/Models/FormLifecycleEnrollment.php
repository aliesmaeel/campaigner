<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class FormLifecycleEnrollment extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'workspace_api_key_id',
        'contact_id',
        'form_submission_id',
        'next_step_position',
        'status',
        'enrolled_at',
        'completed_at',
    ];

    protected $casts = [
        'enrolled_at' => 'datetime',
        'completed_at' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function apiKey(): BelongsTo
    {
        return $this->belongsTo(WorkspaceApiKey::class, 'workspace_api_key_id');
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function formSubmission(): BelongsTo
    {
        return $this->belongsTo(FormSubmission::class);
    }

    public function sends(): HasMany
    {
        return $this->hasMany(FormLifecycleSend::class);
    }
}
