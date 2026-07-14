<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Segment extends Model
{
    use UsesDemoConnection;

    public const MAX_CONDITIONS = 10;

    protected $fillable = [
        'workspace_id',
        'name',
        'description',
        'rules',
    ];

    protected $casts = [
        'rules' => 'array',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
