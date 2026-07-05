<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;

class EmailSuppression extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'email',
        'reason',
        'sub_type',
        'diagnostic',
        'source_message_id',
        'first_seen_at',
        'last_seen_at',
    ];

    protected $casts = [
        'first_seen_at' => 'datetime',
        'last_seen_at'  => 'datetime',
    ];

    public static function normalizeEmail(string $email): string
    {
        return strtolower(trim($email));
    }

    public static function isSuppressed(string $email): bool
    {
        return static::where('email', static::normalizeEmail($email))->exists();
    }

    public static function suppress(
        string $email,
        string $reason,
        ?string $subType = null,
        ?string $diagnostic = null,
        ?string $sesMessageId = null,
    ): void {
        $email = static::normalizeEmail($email);
        if ($email === '') {
            return;
        }

        $now = now();
        $row = static::firstOrNew(['email' => $email]);
        if (!$row->exists) {
            $row->first_seen_at = $now;
        }
        $row->reason = $reason;
        $row->sub_type = $subType;
        $row->diagnostic = $diagnostic;
        $row->source_message_id = $sesMessageId;
        $row->last_seen_at = $now;
        $row->save();
    }
}
