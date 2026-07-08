<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class EmailSend extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'sendable_type', 'sendable_id', 'workspace_id', 'contact_id', 'email', 'ab_variant',
        'status', 'ses_message_id', 'error', 'bounce_type', 'bounce_sub_type', 'sent_at',
    ];

    protected $casts = [
        'sent_at' => 'datetime',
    ];

    public function sendable(): MorphTo
    {
        return $this->morphTo();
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
