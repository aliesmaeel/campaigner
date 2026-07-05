<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ContactDataRequest extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'email',
        'request_type',
        'status',
        'verification_token',
        'verified_at',
        'completed_at',
        'denial_reason',
        'request_data',
        'response_data',
        'completed_by',
        'expires_at',
    ];

    protected $casts = [
        'verified_at' => 'datetime',
        'completed_at' => 'datetime',
        'expires_at' => 'datetime',
        'request_data' => 'array',
        'response_data' => 'array',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
