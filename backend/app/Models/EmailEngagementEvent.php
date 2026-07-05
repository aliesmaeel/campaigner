<?php

namespace App\Models;

use App\Models\Concerns\UsesDemoConnection;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class EmailEngagementEvent extends Model
{
    use UsesDemoConnection;

    protected $fillable = [
        'email_send_id', 'sendable_type', 'sendable_id', 'workspace_id',
        'contact_id', 'email', 'ses_message_id',
        'event_type', 'link_url', 'ip_address', 'user_agent', 'meta', 'occurred_at',
    ];

    protected $casts = [
        'meta'        => 'array',
        'occurred_at' => 'datetime',
    ];

    public function emailSend(): BelongsTo
    {
        return $this->belongsTo(EmailSend::class);
    }

    public function sendable(): MorphTo
    {
        return $this->morphTo();
    }

    public function contact(): BelongsTo
    {
        return $this->belongsTo(Contact::class);
    }
}
