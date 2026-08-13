<?php

namespace App\Models;

use App\Contracts\Sendable;
use App\Models\Concerns\HasBlastSends;
use App\Models\Concerns\UsesDemoConnection;
use Database\Factories\CampaignFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Campaign extends Model implements Sendable
{
    /** @use HasFactory<CampaignFactory> */
    use HasFactory;
    use UsesDemoConnection;
    use HasBlastSends;

    public const MAX_TEST_RECIPIENTS = 10;

    protected $fillable = [
        'workspace_id', 'user_id', 'is_test', 'name', 'subject', 'ab_enabled', 'ab_type', 'subject_b', 'ab_split_percent',
        'from_name', 'from_email',
        'reply_to', 'content_html', 'content_json', 'content_fingerprint', 'design_theme_name', 'status', 'failure_reason', 'audience_type',
        'audience_tag_ids', 'audience_segment_id', 'audience_rules', 'audience_emails', 'scheduled_at', 'scheduled_at_b', 'timezone',
        'optimize_send_time', 'sent_at',
        'sending_started_at', 'total_recipients', 'sent_count', 'failed_count',
    ];

    protected $casts = [
        'is_test'             => 'boolean',
        'ab_enabled'          => 'boolean',
        'ab_split_percent'    => 'integer',
        'optimize_send_time'  => 'boolean',
        'content_json'        => 'array',
        'audience_tag_ids'    => 'array',
        'audience_rules'      => 'array',
        'audience_emails'     => 'array',
        'scheduled_at'        => 'datetime',
        'scheduled_at_b'      => 'datetime',
        'sent_at'             => 'datetime',
        'sending_started_at'  => 'datetime',
    ];

    public function usesSendTimeOptimization(): bool
    {
        return (bool) $this->optimize_send_time && !$this->isSendTimeAb() && !$this->is_test;
    }

    protected static function booted(): void
    {
        static::saving(function (Campaign $campaign) {
            if ($campaign->isDirty(['content_json', 'content_html']) || $campaign->content_fingerprint === null) {
                $campaign->content_fingerprint = static::fingerprintFor(
                    $campaign->content_json,
                    $campaign->content_html
                );
            }
        });
    }

    /**
     * Stable SHA-256 of email design content. Used to decide whether campaigns
     * share the same template and can be merged in reports.
     */
    public static function fingerprintFor(mixed $contentJson, ?string $contentHtml): ?string
    {
        if (is_array($contentJson) && $contentJson !== []) {
            return hash('sha256', static::canonicalJson($contentJson));
        }

        $html = trim((string) $contentHtml);
        if ($html === '') {
            return null;
        }

        return hash('sha256', $html);
    }

    /** @param array<mixed> $value */
    private static function canonicalJson(array $value): string
    {
        $normalized = static::sortKeysRecursive($value);

        return json_encode($normalized, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?: '';
    }

    /** @param array<mixed> $value @return array<mixed> */
    private static function sortKeysRecursive(array $value): array
    {
        foreach ($value as $key => $item) {
            if (is_array($item)) {
                $value[$key] = static::sortKeysRecursive($item);
            }
        }

        if (array_is_list($value)) {
            return $value;
        }

        ksort($value);

        return $value;
    }

    public function isSubjectAb(): bool
    {
        return $this->ab_enabled && $this->ab_type === 'subject' && !empty($this->subject_b);
    }

    public function isSendTimeAb(): bool
    {
        return $this->ab_enabled && $this->ab_type === 'send_time';
    }

    /** Deterministic A/B bucket for an email address (null when A/B is off). */
    public function abVariantForEmail(string $email): ?string
    {
        if (!$this->ab_enabled) {
            return null;
        }

        if ($this->ab_type === 'send_time') {
            // ok
        } elseif ($this->ab_type === 'subject' || ($this->ab_type === null && !empty($this->subject_b))) {
            if (empty($this->subject_b)) {
                return null;
            }
        } else {
            return null;
        }

        $pct = max(10, min(90, (int) ($this->ab_split_percent ?? 50)));
        $bucket = crc32(strtolower(trim($email))) % 100;

        return $bucket < $pct ? 'a' : 'b';
    }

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

    public function audienceSegment(): BelongsTo
    {
        return $this->belongsTo(Segment::class, 'audience_segment_id');
    }
}
