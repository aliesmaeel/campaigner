<?php

namespace App\Models;

use App\Contracts\Sendable;
use App\Models\Concerns\HasBlastSends;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Campaign extends Model implements Sendable
{
    use HasBlastSends;

    protected $fillable = [
        'workspace_id', 'user_id', 'name', 'subject', 'from_name', 'from_email',
        'reply_to', 'content_html', 'content_json', 'status', 'audience_type',
        'audience_tag_ids', 'scheduled_at', 'timezone', 'sent_at',
        'total_recipients', 'sent_count', 'failed_count',
    ];

    protected $casts = [
        'content_json'     => 'array',
        'audience_tag_ids' => 'array',
        'scheduled_at'     => 'datetime',
        'sent_at'          => 'datetime',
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
