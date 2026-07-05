<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class WorkspacePrivacyPolicy extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'content',
        'version',
        'effective_from',
        'effective_to',
    ];

    protected $casts = [
        'effective_from' => 'datetime',
        'effective_to' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
