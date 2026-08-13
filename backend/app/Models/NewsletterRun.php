<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use App\Contracts\Sendable;
use App\Models\Concerns\HasBlastSends;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A single send of a Newsletter — a point-in-time snapshot of the newsletter's
 * content/audience that flows through the shared send + tracking pipeline.
 */
class NewsletterRun extends Model implements Sendable
{
    use UsesDemoConnection;

    use HasBlastSends;

    protected $fillable = [
        'workspace_id', 'user_id', 'newsletter_id', 'name', 'subject',
        'from_name', 'from_email', 'reply_to', 'content_html', 'content_json',
        'status', 'failure_reason', 'audience_type', 'audience_tag_ids', 'audience_segment_id',
        'total_recipients', 'sent_count', 'failed_count', 'sent_at',
    ];

    protected $casts = [
        'content_json'     => 'array',
        'audience_tag_ids' => 'array',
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

    public function newsletter(): BelongsTo
    {
        return $this->belongsTo(Newsletter::class);
    }
}
