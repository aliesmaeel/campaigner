<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AssistantQueryLog extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'user_id',
        'raw_question',
        'intent',
        'args',
        'success',
        'error_message',
    ];

    protected $casts = [
        'args' => 'array',
        'success' => 'boolean',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
