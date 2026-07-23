<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use App\Support\NewsletterScheduler;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Carbon;

class Newsletter extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id', 'user_id', 'name', 'subject', 'from_name', 'from_email',
        'reply_to', 'content_source', 'rss_feed_url', 'rss_max_items', 'rss_field_map', 'rss_seen_guids',
        'content_html', 'content_json', 'audience_type', 'audience_tag_ids', 'audience_segment_id',
        'frequency', 'day_of_week', 'day_of_month', 'send_time', 'timezone',
        'status', 'last_run_at', 'next_run_at', 'runs_count',
    ];

    protected $casts = [
        'content_json'     => 'array',
        'rss_field_map'    => 'array',
        'rss_seen_guids'   => 'array',
        'rss_max_items'    => 'integer',
        'audience_tag_ids' => 'array',
        'day_of_week'      => 'integer',
        'day_of_month'     => 'integer',
        'runs_count'       => 'integer',
        'last_run_at'      => 'datetime',
        'next_run_at'      => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function runs(): HasMany
    {
        return $this->hasMany(NewsletterRun::class);
    }

    public function audienceSegment(): BelongsTo
    {
        return $this->belongsTo(Segment::class, 'audience_segment_id');
    }

    /**
     * Compute the next time this newsletter should run, strictly after $from.
     */
    public function computeNextRunAt(?Carbon $from = null): Carbon
    {
        return app(NewsletterScheduler::class)->nextRunAt($this, $from ?? Carbon::now());
    }
}
