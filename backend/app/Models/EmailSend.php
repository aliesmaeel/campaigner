<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class EmailSend extends Model
{
    protected $fillable = [
        'campaign_id', 'contact_id', 'email',
        'status', 'ses_message_id', 'error', 'sent_at',
    ];

    protected $casts = [
        'sent_at' => 'datetime',
    ];

    public function campaign(): BelongsTo
    {
        return $this->belongsTo(Campaign::class);
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }

    public function engagementEvents(): HasMany
    {
        return $this->hasMany(EmailEngagementEvent::class);
    }
}
