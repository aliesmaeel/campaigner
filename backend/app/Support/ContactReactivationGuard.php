<?php

namespace App\Support;

use App\Models\Contact;
use App\Models\EmailSuppression;
use Illuminate\Support\Collection;

class ContactReactivationGuard
{
    public static function isBlocked(Contact $contact): bool
    {
        return EmailSuppression::isSuppressed($contact->email);
    }

    public static function reason(Contact $contact): ?string
    {
        return EmailSuppression::findActive($contact->email)?->reason;
    }

    public static function userMessage(?string $reason): string
    {
        return match ($reason) {
            'hard_bounce' => 'This contact cannot be reactivated because their email hard-bounced.',
            'complaint'   => 'This contact cannot be reactivated because they filed a spam complaint.',
            'manual'      => 'This contact cannot be reactivated because they unsubscribed.',
            'soft_bounce' => 'This address is in a temporary soft-bounce cool-down. Wait for it to expire, or leave the contact inactive.',
            default       => 'This contact cannot be reactivated.',
        };
    }

    /**
     * @param  Collection<int, Contact>  $contacts
     * @return array<string, string>  normalized email => reason
     */
    public static function suppressionMapForContacts(Collection $contacts): array
    {
        $emails = $contacts
            ->pluck('email')
            ->map(fn (string $email) => EmailSuppression::normalizeEmail($email))
            ->filter()
            ->unique()
            ->values()
            ->all();

        if ($emails === []) {
            return [];
        }

        return EmailSuppression::query()
            ->active()
            ->whereIn('email', $emails)
            ->pluck('reason', 'email')
            ->all();
    }

    public static function attachReactivationMeta(Contact $contact, array $suppressionMap = []): Contact
    {
        $email = EmailSuppression::normalizeEmail($contact->email);
        $reason = $suppressionMap[$email] ?? self::reason($contact);

        $contact->setAttribute('reactivation_blocked', $reason !== null);
        $contact->setAttribute('reactivation_blocked_reason', $reason);

        return $contact;
    }

    /**
     * @param  Collection<int, Contact>  $contacts
     */
    public static function attachReactivationMetaToCollection(Collection $contacts): Collection
    {
        $map = self::suppressionMapForContacts($contacts);

        return $contacts->each(fn (Contact $contact) => self::attachReactivationMeta($contact, $map));
    }
}
