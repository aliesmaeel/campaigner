<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Campaign extends Model
{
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

    public function engagementEvents(): HasMany
    {
        return $this->hasMany(EmailEngagementEvent::class);
    }
}
