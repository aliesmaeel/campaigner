<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FormSubmission extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'contact_id',
        'workspace_api_key_id',
        'form_type',
        'raw_data',
        'normalized_data',
        'ip_address',
        'user_agent',
        'gdpr_consent',
    ];

    protected $casts = [
        'raw_data' => 'array',
        'normalized_data' => 'array',
        'gdpr_consent' => 'boolean',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function apiKey(): BelongsTo
    {
        return $this->belongsTo(WorkspaceApiKey::class, 'workspace_api_key_id');
    }
}
