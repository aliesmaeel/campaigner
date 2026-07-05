<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ContactConsent extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'contact_id',
        'workspace_id',
        'consent_type',
        'granted',
        'consent_text',
        'method',
        'form_source',
        'ip_address',
        'user_agent',
        'consented_at',
        'withdrawn_at',
        'metadata',
    ];

    protected $casts = [
        'granted' => 'boolean',
        'consented_at' => 'datetime',
        'withdrawn_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
