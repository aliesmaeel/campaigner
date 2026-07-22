<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Plan extends Model
{
    protected $fillable = [
        'name',
        'slug',
        'description',
        'price_cents',
        'annual_price_cents',
        'currency',
        'interval',
        'contacts_limit',
        'emails_per_month_limit',
        'workspaces_limit',
        'features',
        'stripe_product_id',
        'stripe_price_id',
        'stripe_annual_price_id',
        'is_active',
        'is_default',
        'is_featured',
        'sort_order',
    ];

    protected $casts = [
        'features' => 'array',
        'is_active' => 'boolean',
        'is_default' => 'boolean',
        'is_featured' => 'boolean',
        'price_cents' => 'integer',
        'annual_price_cents' => 'integer',
        'contacts_limit' => 'integer',
        'emails_per_month_limit' => 'integer',
        'workspaces_limit' => 'integer',
        'sort_order' => 'integer',
    ];

    public function users()
    {
        return $this->hasMany(User::class);
    }

    public function overagePrices()
    {
        return $this->hasMany(OveragePrice::class);
    }

    public function getPriceAttribute(): float
    {
        return $this->price_cents / 100;
    }

    public function priceCentsForInterval(string $interval): int
    {
        if ($interval === 'year') {
            return (int) ($this->annual_price_cents ?? ($this->price_cents * 12));
        }

        return (int) $this->price_cents;
    }

    public function stripePriceIdForInterval(string $interval): ?string
    {
        if ($interval === 'year') {
            return $this->stripe_annual_price_id;
        }

        return $this->stripe_price_id;
    }

    public function monthlyEquivalentCents(string $interval): int
    {
        if ($interval === 'year') {
            $annual = $this->priceCentsForInterval('year');

            return (int) round($annual / 12);
        }

        return (int) $this->price_cents;
    }

    public function annualSavingsPercent(): ?int
    {
        if (!$this->annual_price_cents || $this->price_cents <= 0) {
            return null;
        }

        $monthlyTotal = $this->price_cents * 12;
        if ($monthlyTotal <= 0) {
            return null;
        }

        return (int) round(100 * (1 - $this->annual_price_cents / $monthlyTotal));
    }
}
