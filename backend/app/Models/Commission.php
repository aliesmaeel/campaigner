<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Commission extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_PAID = 'paid';

    public const STATUS_VOID = 'void';

    protected $fillable = [
        'sales_person_id',
        'customer_id',
        'stripe_invoice_id',
        'stripe_subscription_id',
        'amount_cents',
        'payment_amount_cents',
        'percentage',
        'currency',
        'status',
        'paid_at',
        'note',
    ];

    protected function casts(): array
    {
        return [
            'amount_cents' => 'integer',
            'payment_amount_cents' => 'integer',
            'percentage' => 'integer',
            'paid_at' => 'datetime',
        ];
    }

    public function salesPerson(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sales_person_id');
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_id');
    }

    public function markPaid(?string $note = null): void
    {
        $update = [
            'status' => self::STATUS_PAID,
            'paid_at' => now(),
        ];

        if ($note !== null) {
            $trimmed = trim($note);
            $update['note'] = $trimmed === '' ? null : $trimmed;
        }

        $this->update($update);
    }

    public function markPending(): void
    {
        $this->update([
            'status' => self::STATUS_PENDING,
            'paid_at' => null,
            'note' => null,
        ]);
    }

    public function markVoid(): void
    {
        $this->update([
            'status' => self::STATUS_VOID,
            'paid_at' => null,
            'note' => null,
        ]);
    }
}
