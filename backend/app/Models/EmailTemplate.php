<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EmailTemplate extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id', 'name', 'description', 'category',
        'content_html', 'content_json', 'is_system',
    ];

    protected $casts = [
        'content_json' => 'array',
        'is_system'    => 'boolean',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }
}
