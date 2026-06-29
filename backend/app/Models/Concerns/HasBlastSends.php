<?php

namespace App\Models\Concerns;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use Illuminate\Database\Eloquent\Relations\MorphMany;

/**
 * Shared morph relations for anything that can be sent as an email blast
 * (Campaign, NewsletterRun). Backed by the polymorphic `sendable` columns on
 * email_sends and email_engagement_events.
 */
trait HasBlastSends
{
    public function sends(): MorphMany
    {
        return $this->morphMany(EmailSend::class, 'sendable');
    }

    public function engagementEvents(): MorphMany
    {
        return $this->morphMany(EmailEngagementEvent::class, 'sendable');
    }
}
