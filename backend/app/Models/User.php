<?php

namespace App\Models;

use Illuminate\Contracts\Auth\MustVerifyEmail;
use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

#[Fillable([
    'name', 'email', 'password', 'is_super_admin', 'is_sales', 'referral_code', 'sales_person_id',
    'google_id', 'avatar_url', 'email_verified_at',
    'plan_id', 'billing_interval', 'next_plan_id', 'stripe_customer_id', 'stripe_subscription_id', 'subscription_status',
    'current_period_end', 'last_plan_change_at', 'canceled_at',
    'payg_enabled', 'payg_spend_cap_cents', 'payg_overage_blocked',
    'ses_sender_email', 'ses_sender_name', 'ses_domain', 'ses_verified', 'ses_configuration_set',
    'last_active_at', 'ui_preferences',
])]
#[Hidden(['password', 'remember_token'])]
class User extends Authenticatable implements MustVerifyEmail
{
    /** @use HasFactory<UserFactory> */
    use HasFactory, Notifiable, HasApiTokens;

    /**
     * Number of seconds since the last heartbeat within which a user is
     * considered "online" (currently using their dashboard).
     */
    public const PRESENCE_WINDOW_SECONDS = 45;

    /** Subscription statuses counted as active referred customers for sales metrics. */
    public const ACTIVE_SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due'];

    public function isSuperAdmin(): bool
    {
        return (bool) $this->is_super_admin;
    }

    public function hasActiveSubscriptionStatus(): bool
    {
        return in_array($this->subscription_status, self::ACTIVE_SUBSCRIPTION_STATUSES, true);
    }

    public function isSales(): bool
    {
        return (bool) $this->is_sales;
    }

    /**
     * Whether the user currently has their dashboard open, based on their
     * most recent heartbeat falling inside the presence window.
     */
    public function isOnline(): bool
    {
        return $this->last_active_at !== null
            && $this->last_active_at->gt(now()->subSeconds(self::PRESENCE_WINDOW_SECONDS));
    }

    public function ownedWorkspaces()
    {
        return $this->hasMany(Workspace::class, 'owner_id');
    }

    public function deliverabilityScores()
    {
        return $this->hasMany(DeliverabilityScore::class);
    }

    public function workspaceUsers()
    {
        return $this->hasMany(WorkspaceUser::class);
    }

    public function workspaces()
    {
        return $this->belongsToMany(Workspace::class, 'workspace_users');
    }

    public function plan()
    {
        return $this->belongsTo(Plan::class);
    }

    public function nextPlan()
    {
        return $this->belongsTo(Plan::class, 'next_plan_id');
    }

    public function usageMeters()
    {
        return $this->hasMany(UsageMeter::class);
    }

    public function overageCharges()
    {
        return $this->hasMany(OverageCharge::class);
    }

    public function credits()
    {
        return $this->hasMany(UserCredit::class);
    }

    public function salesPerson()
    {
        return $this->belongsTo(User::class, 'sales_person_id');
    }

    public function referredCustomers()
    {
        return $this->hasMany(User::class, 'sales_person_id');
    }

    public function commissionsEarned()
    {
        return $this->hasMany(Commission::class, 'sales_person_id');
    }

    public function commissionsAsCustomer()
    {
        return $this->hasMany(Commission::class, 'customer_id');
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
            'is_super_admin' => 'boolean',
            'is_sales' => 'boolean',
            'ses_verified' => 'boolean',
            'current_period_end' => 'datetime',
            'last_plan_change_at' => 'datetime',
            'canceled_at' => 'datetime',
            'last_active_at' => 'datetime',
            'payg_enabled' => 'boolean',
            'payg_spend_cap_cents' => 'integer',
            'payg_overage_blocked' => 'boolean',
            'ui_preferences' => 'array',
        ];
    }
}
