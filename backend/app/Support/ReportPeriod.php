<?php

namespace App\Support;

use Carbon\CarbonImmutable;
use Illuminate\Http\Request;

/**
 * Inclusive start/end window for report queries (opens, clicks, sends, revenue).
 */
final class ReportPeriod
{
    public function __construct(
        public readonly ?CarbonImmutable $from,
        public readonly ?CarbonImmutable $to,
    ) {}

    public static function unbounded(): self
    {
        return new self(null, null);
    }

    public static function fromRequest(Request $request): self
    {
        $validated = $request->validate(self::rules());

        return self::parse($validated['from'] ?? null, $validated['to'] ?? null);
    }

    /**
     * @return array<string, list<string>>
     */
    public static function rules(): array
    {
        return [
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date', 'after_or_equal:from'],
        ];
    }

    public static function parse(?string $from, ?string $to): self
    {
        return new self(
            self::parseBound($from, startOfDay: true),
            self::parseBound($to, startOfDay: false),
        );
    }

    public function isBounded(): bool
    {
        return $this->from !== null || $this->to !== null;
    }

    /**
     * @param  \Illuminate\Database\Eloquent\Builder|\Illuminate\Database\Query\Builder  $query
     */
    public function constrainOccurredAt($query): void
    {
        $this->constrainColumn($query, 'occurred_at');
    }

    /**
     * @param  \Illuminate\Database\Eloquent\Builder|\Illuminate\Database\Query\Builder  $query
     */
    public function constrainColumn($query, string $column): void
    {
        if ($this->from) {
            $query->where($column, '>=', $this->from);
        }
        if ($this->to) {
            $query->where($column, '<=', $this->to);
        }
    }

    /**
     * Email sends use sent_at when present, otherwise created_at (failed/bounced).
     *
     * @param  \Illuminate\Database\Eloquent\Builder|\Illuminate\Database\Query\Builder  $query
     */
    public function constrainSends($query): void
    {
        if ($this->from) {
            $query->whereRaw('COALESCE(sent_at, created_at) >= ?', [$this->from->toDateTimeString()]);
        }
        if ($this->to) {
            $query->whereRaw('COALESCE(sent_at, created_at) <= ?', [$this->to->toDateTimeString()]);
        }
    }

    /**
     * @return array{from: ?string, to: ?string}
     */
    public function toArray(): array
    {
        return [
            'from' => $this->from?->toIso8601String(),
            'to' => $this->to?->toIso8601String(),
        ];
    }

    public function label(): ?string
    {
        if (! $this->isBounded()) {
            return null;
        }

        $from = $this->from?->toFormattedDateString() ?? 'the beginning';
        $to = $this->to?->toFormattedDateString() ?? 'now';

        return "{$from} – {$to}";
    }

    private static function parseBound(?string $value, bool $startOfDay): ?CarbonImmutable
    {
        $value = is_string($value) ? trim($value) : '';
        if ($value === '') {
            return null;
        }

        $parsed = CarbonImmutable::parse($value);
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) === 1) {
            return $startOfDay ? $parsed->startOfDay() : $parsed->endOfDay();
        }

        return $parsed;
    }
}
