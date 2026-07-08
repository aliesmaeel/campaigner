<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use App\Contracts\Sendable;
use App\Models\Concerns\HasBlastSends;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Campaign extends Model implements Sendable
{
    use UsesDemoConnection;

    use HasBlastSends;

    public const MAX_TEST_RECIPIENTS = 10;

    protected $fillable = [
        'workspace_id', 'user_id', 'is_test', 'name', 'subject', 'ab_enabled', 'subject_b', 'ab_split_percent',
        'from_name', 'from_email',
        'reply_to', 'content_html', 'content_json', 'status', 'audience_type',
        'audience_tag_ids', 'audience_emails', 'scheduled_at', 'timezone', 'sent_at',
        'sending_started_at', 'total_recipients', 'sent_count', 'failed_count',
    ];

    protected $casts = [
        'is_test'             => 'boolean',
        'ab_enabled'          => 'boolean',
        'ab_split_percent'    => 'integer',
        'content_json'        => 'array',
        'audience_tag_ids'    => 'array',
        'audience_emails'     => 'array',
        'scheduled_at'        => 'datetime',
        'sent_at'             => 'datetime',
        'sending_started_at'  => 'datetime',
    ];

    public function scopeRegular($query)
    {
        return $query->where('is_test', false);
    }

    public function scopeTests($query)
    {
        return $query->where('is_test', true);
    }

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
