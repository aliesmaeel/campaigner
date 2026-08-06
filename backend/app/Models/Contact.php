<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;
use Database\Factories\ContactFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Contact extends Model
{
    /** @use HasFactory<ContactFactory> */
    use HasFactory;
    use UsesDemoConnection;

    protected $fillable = [
        'workspace_id',
        'email',
        'first_name',
        'last_name',
        'phone',
        'date_of_birth',
        'notes',
        'custom_fields',
        'subscribed_at',
        'unsubscribed_at',
        'is_active',
        'best_send_hour',
        'best_send_hour_samples',
        'best_send_hour_computed_at',
    ];

    protected $casts = [
        'custom_fields' => 'array',
        'date_of_birth' => 'date',
        'subscribed_at' => 'datetime',
        'unsubscribed_at' => 'datetime',
        'is_active' => 'boolean',
        'best_send_hour' => 'integer',
        'best_send_hour_samples' => 'integer',
        'best_send_hour_computed_at' => 'datetime',
    ];

    public function workspace(): BelongsTo
    {
        return $this->belongsTo(Workspace::class);
    }

    public function tags(): BelongsToMany
    {
        return $this->belongsToMany(ContactTag::class, 'contact_tag', 'contact_id', 'tag_id');
    }

    public function emailSends(): HasMany
    {
        return $this->hasMany(EmailSend::class);
    }

    public function consents(): HasMany
    {
        return $this->hasMany(ContactConsent::class);
    }

    public function formSubmissions(): HasMany
    {
        return $this->hasMany(FormSubmission::class);
    }

    public function getFullNameAttribute(): string
    {
        return trim($this->first_name . ' ' . $this->last_name);
    }

    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }

    public function scopeSubscribed($query)
    {
        return $query->whereNotNull('subscribed_at')->whereNull('unsubscribed_at');
    }
}
