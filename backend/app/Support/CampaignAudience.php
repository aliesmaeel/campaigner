<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Contact;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class CampaignAudience
{
    /**
     * Contacts eligible to receive a blast (active, subscribed, matching audience rules).
     */
    public static function query(Sendable $blast): Builder
    {
        $query = Contact::query()
            ->where('workspace_id', $blast->workspace_id)
            ->active()
            ->subscribed();

        if ($blast->audience_type === 'tags' && !empty($blast->audience_tag_ids)) {
            $query->whereHas('tags', fn ($q) => $q->whereIn('contact_tags.id', $blast->audience_tag_ids));
        }

        $query->whereNotExists(function ($sub) {
            $sub->select(DB::raw(1))
                ->from('email_suppressions')
                ->whereColumn('email_suppressions.email', 'contacts.email');
        });

        return $query;
    }

    public static function count(Sendable $blast): int
    {
        return (int) static::query($blast)->count();
    }

    /**
     * Original recipients who can still receive email (for relaunch messaging).
     */
    public static function priorSentStillEligibleCount(Sendable $blast): int
    {
        $contactIds = $blast->sends()
            ->where('status', 'sent')
            ->pluck('contact_id');

        if ($contactIds->isEmpty()) {
            return 0;
        }

        return (int) Contact::query()
            ->whereIn('id', $contactIds)
            ->where('workspace_id', $blast->workspace_id)
            ->active()
            ->subscribed()
            ->count();
    }

    public static function zeroRecipientsMessage(Sendable $blast): string
    {
        $priorSent = $blast->sends()
            ->where('status', 'sent')
            ->count();

        if ($priorSent > 0 && static::priorSentStillEligibleCount($blast) === 0) {
            return 'No contacts from this campaign\'s audience can receive email anymore. '
                . 'Recipients may have unsubscribed or been deactivated since the last send.';
        }

        if ($blast->audience_type === 'tags' && !empty($blast->audience_tag_ids)) {
            return 'No subscribed, active contacts match the selected tags. '
                . 'Add contacts to those tags or change the audience before sending.';
        }

        return 'No subscribed, active contacts in this workspace. Add contacts before sending.';
    }
}
