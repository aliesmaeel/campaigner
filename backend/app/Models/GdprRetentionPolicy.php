<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GdprRetentionPolicy extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'policy_type',
        'retention_days',
        'description',
        'is_active',
        'effective_from',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'effective_from' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
