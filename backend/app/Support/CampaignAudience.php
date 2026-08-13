<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\Segment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

class CampaignAudience
{
    /**
     * Contacts eligible to receive a blast (active, subscribed, matching audience rules).
     * Not used for test emails (audience_type = emails).
     */
    public static function query(Sendable $blast): Builder
    {
        $query = Contact::query()
            ->where('workspace_id', $blast->workspace_id)
            ->active()
            ->subscribed();

        if ($blast->audience_type === 'tags' && !empty($blast->audience_tag_ids)) {
            $query->whereHas('tags', fn($q) => $q->whereIn('contact_tags.id', $blast->audience_tag_ids));
        }

        if ($blast->audience_type === 'segment') {
            $segment = static::resolveSegment($blast);
            if ($segment === null || empty($segment->rules['conditions'] ?? null)) {
                $query->whereRaw('1 = 0');
            } else {
                SegmentRuleEvaluator::apply($query, $segment->rules, (int) $blast->workspace_id);
            }
        }

        if ($blast->audience_type === 'rules') {
            $rules = $blast->audience_rules ?? null;
            if (!is_array($rules) || empty($rules['conditions'] ?? null)) {
                $query->whereRaw('1 = 0');
            } else {
                SegmentRuleEvaluator::apply($query, $rules, (int) $blast->workspace_id);
            }
        }

        $query->whereNotExists(function ($sub) {
            $sub->select(DB::raw(1))
                ->from('email_suppressions')
                ->whereColumn('email_suppressions.email', 'contacts.email');
            \App\Models\EmailSuppression::constrainActive($sub);
        });

        return $query;
    }

    public static function resolveSegment(Sendable $blast): ?Segment
    {
        $segmentId = $blast->audience_segment_id ?? null;
        if (!$segmentId) {
            return null;
        }

        return Segment::query()
            ->where('id', $segmentId)
            ->where('workspace_id', $blast->workspace_id)
            ->first();
    }

    /**
     * Eligible contacts not yet attempted for this blast (skip sent/queued/bounced/complained).
     * Failed rows may be retried.
     */
    public static function queryPending(Sendable $blast): Builder
    {
        return static::query($blast)->whereNotExists(function ($sub) use ($blast) {
            $sub->select(DB::raw(1))
                ->from('email_sends')
                ->whereColumn('email_sends.contact_id', 'contacts.id')
                ->where('email_sends.sendable_type', $blast->getMorphClass())
                ->where('email_sends.sendable_id', $blast->getKey())
                ->whereIn('email_sends.status', ['sent', 'queued', 'bounced', 'complained']);
        });
    }

    /**
     * Test-blast emails not yet attempted for this sendable.
     *
     * @return list<string>
     */
    public static function emailsPending(Sendable $blast): array
    {
        $emails = static::emails($blast);
        if ($emails === []) {
            return [];
        }

        $attempted = $blast->sends()
            ->whereIn('status', ['sent', 'queued', 'bounced', 'complained'])
            ->pluck('email')
            ->map(fn ($email) => strtolower(trim((string) $email)))
            ->filter()
            ->all();

        if ($attempted === []) {
            return $emails;
        }

        $lookup = array_fill_keys($attempted, true);

        return array_values(array_filter(
            $emails,
            static fn (string $email) => !isset($lookup[strtolower($email)]),
        ));
    }

    /**
     * Normalized recipient emails for test blasts (audience_type = emails).
     *
     * @return list<string>
     */
    public static function emails(Sendable $blast): array
    {
        if ($blast->audience_type !== 'emails') {
            return [];
        }

        $emails = $blast->audience_emails ?? [];
        if (!is_array($emails)) {
            return [];
        }

        $normalized = [];
        foreach ($emails as $email) {
            $email = strtolower(trim((string) $email));
            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                continue;
            }
            $normalized[$email] = $email;
        }

        return array_values($normalized);
    }

    public static function isEmailAudience(Sendable $blast): bool
    {
        return ($blast->audience_type ?? '') === 'emails';
    }

    public static function count(Sendable $blast): int
    {
        if (static::isEmailAudience($blast)) {
            return count(static::emails($blast));
        }

        return (int) static::query($blast)->count();
    }

    /**
     * Original recipients who can still receive email (for relaunch messaging).
     */
    public static function priorSentStillEligibleCount(Sendable $blast): int
    {
        if (static::isEmailAudience($blast)) {
            return static::count($blast);
        }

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
        if (static::isEmailAudience($blast)) {
            $max = Campaign::MAX_TEST_RECIPIENTS;

            return "Add at least one valid recipient email address (up to {$max}).";
        }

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

        if ($blast->audience_type === 'segment') {
            if (static::resolveSegment($blast) === null) {
                return 'The selected segment is missing or was deleted. '
                    . 'Choose another audience before sending.';
            }

            return 'No subscribed, active contacts match this segment\'s rules. '
                . 'Adjust the segment or change the audience before sending.';
        }

        if ($blast->audience_type === 'rules') {
            return 'No subscribed, active contacts match these audience rules. '
                . 'Everyone may have already opened, or no recipients remain eligible.';
        }

        return 'No subscribed, active contacts in this workspace. Add contacts before sending.';
    }

    /**
     * Normalize and validate a list of recipient emails for a test send.
     *
     * @param  list<mixed>  $emails
     * @return list<string>
     */
    public static function normalizeEmails(array $emails): array
    {
        $normalized = [];
        foreach ($emails as $email) {
            $email = strtolower(trim((string) $email));
            if ($email === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
                continue;
            }
            $normalized[$email] = $email;
        }

        return array_values($normalized);
    }
}
