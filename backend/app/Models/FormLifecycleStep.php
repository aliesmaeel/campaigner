<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FormLifecycleStep extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_api_key_id',
        'position',
        'name',
        'delay_days',
        'email_template_id',
        'subject',
        'is_active',
    ];

    protected $casts = [
        'is_active' => 'boolean',
    ];

    public function apiKey(): BelongsTo
    {
        return $this->belongsTo(WorkspaceApiKey::class, 'workspace_api_key_id');
    }

    public function emailTemplate(): BelongsTo
    {
        return $this->belongsTo(EmailTemplate::class);
    }
}
