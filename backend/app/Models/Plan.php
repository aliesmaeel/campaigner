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
        'currency',
        'interval',
        'contacts_limit',
        'emails_per_month_limit',
        'workspaces_limit',
        'features',
        'stripe_product_id',
        'stripe_price_id',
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
        'contacts_limit' => 'integer',
        'emails_per_month_limit' => 'integer',
        'workspaces_limit' => 'integer',
        'sort_order' => 'integer',
    ];

    public function users()
    {
        return $this->hasMany(User::class);
    }

    public function getPriceAttribute(): float
    {
        return $this->price_cents / 100;
    }
}
