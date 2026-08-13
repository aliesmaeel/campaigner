<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;

class EmailSuppression extends Model
{
    use UsesDemoConnection;

    public const REASON_HARD_BOUNCE = 'hard_bounce';
    public const REASON_COMPLAINT = 'complaint';
    public const REASON_MANUAL = 'manual';
    public const REASON_SOFT_BOUNCE = 'soft_bounce';

    /** Soft bounces counted toward cool-down within this many days. */
    public const SOFT_BOUNCE_WINDOW_DAYS = 14;

    /** Soft bounces in the window before cool-down starts. */
    public const SOFT_BOUNCE_THRESHOLD = 2;

    /** How long a soft-bounce cool-down blocks sending. */
    public const SOFT_BOUNCE_COOLDOWN_DAYS = 7;

    protected $fillable = [
        'email',
        'reason',
        'sub_type',
        'diagnostic',
        'source_message_id',
        'first_seen_at',
        'last_seen_at',
        'expires_at',
    ];

    protected $casts = [
        'first_seen_at' => 'datetime',
        'last_seen_at'  => 'datetime',
        'expires_at'    => 'datetime',
    ];

    public static function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }

    /**
     * Active suppressions: permanent rows, or soft-bounce cool-downs that have not expired.
     */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where(function (Builder $q) {
            $q->whereNull('expires_at')
                ->orWhere('expires_at', '>', now());
        });
    }

    public static function isSuppressed(string $email): bool
    {
        return static::query()
            ->active()
            ->where('email', static::normalizeEmail($email))
            ->exists();
    }

    public static function findActive(string $email): ?self
    {
        return static::query()
            ->active()
            ->where('email', static::normalizeEmail($email))
            ->first();
    }

    /**
     * Constrain a query builder already on email_suppressions to active rows.
     */
    public static function constrainActive($query): void
    {
        $query->where(function ($q) {
            $q->whereNull('email_suppressions.expires_at')
                ->orWhere('email_suppressions.expires_at', '>', now());
        });
    }

    public static function suppress(
        string $email,
        string $reason,
        ?string $subType = null,
        ?string $diagnostic = null,
        ?string $sesMessageId = null,
        ?Carbon $expiresAt = null,
    ): void {
        $email = static::normalizeEmail($email);
        if ($email === '') {
            return;
        }

        $now = now();
        $row = static::firstOrNew(['email' => $email]);

        // Never downgrade a permanent suppression to a temporary cool-down.
        if (
            $row->exists
            && $reason === self::REASON_SOFT_BOUNCE
            && in_array($row->reason, [self::REASON_HARD_BOUNCE, self::REASON_COMPLAINT, self::REASON_MANUAL], true)
            && ($row->expires_at === null || $row->expires_at->isFuture())
        ) {
            return;
        }

        if (! $row->exists) {
            $row->first_seen_at = $now;
        }

        $row->reason = $reason;
        $row->sub_type = $subType;
        $row->diagnostic = $diagnostic;
        $row->source_message_id = $sesMessageId;
        $row->last_seen_at = $now;
        $row->expires_at = $reason === self::REASON_SOFT_BOUNCE ? $expiresAt : null;
        $row->save();
    }

    public static function applySoftBounceCooldown(
        string $email,
        ?string $subType = null,
        ?string $diagnostic = null,
        ?string $sesMessageId = null,
        ?int $cooldownDays = null,
    ): void {
        $days = $cooldownDays ?? \App\Support\SoftBounceSettings::get()['cooldown_days'];

        static::suppress(
            $email,
            self::REASON_SOFT_BOUNCE,
            $subType,
            $diagnostic,
            $sesMessageId,
            now()->addDays(max(1, $days)),
        );
    }
}
