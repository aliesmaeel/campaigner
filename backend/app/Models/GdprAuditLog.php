<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GdprAuditLog extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'contact_id',
        'action',
        'details',
        'triggered_by',
        'ip_address',
    ];

    protected $casts = [
        'details' => 'array',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }
}
