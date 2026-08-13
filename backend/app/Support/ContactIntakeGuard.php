<?php

namespace App\Support;

use App\Models\EmailSuppression;
use App\Models\User;

/**
 * Shared rules for creating/activating contacts outside the Contacts UI
 * (CSV import, inbound API, purchases) so limits and suppressions match.
 */
class ContactIntakeGuard
{
    public static function suppressionReason(string $email): ?string
    {
        $row = EmailSuppression::where('email', EmailSuppression::normalizeEmail($email))->first();

        return $row?->reason;
    }

    public static function isSuppressed(string $email): bool
    {
        return EmailSuppression::isSuppressed($email);
    }

    /**
     * @return array{allowed: bool, message?: string, limit?: int, used?: int, plan_name?: string}
     */
    public static function newContactLimitCheck(User $owner, int $alreadyCreatedInBatch = 0): array
    {
        $limits = PlanLimits::for($owner);
        $limit = $limits['contacts_limit'];

        if ($limit === null) {
            return ['allowed' => true];
        }

        $used = PlanLimits::contactsUsed($owner) + $alreadyCreatedInBatch;

        if ($used >= $limit) {
            return [
                'allowed' => false,
                'message' => "You've reached the {$limit} contact limit on your {$limits['plan_name']} plan. Upgrade to add more.",
                'limit' => $limit,
                'used' => $used,
                'plan_name' => $limits['plan_name'],
            ];
        }

        return ['allowed' => true];
    }

    /**
     * Attributes to activate/subscribe a contact. Never reactivates suppressed emails.
     *
     * @return array{attributes: array<string, mixed>, blocked: bool, reason?: string|null}
     */
    public static function activationAttributes(string $email, bool $activate): array
    {
        if (! $activate) {
            return ['attributes' => [], 'blocked' => false, 'reason' => null];
        }

        $reason = self::suppressionReason($email);
        if ($reason !== null) {
            return [
                'attributes' => [],
                'blocked' => true,
                'reason' => $reason,
            ];
        }

        return [
            'attributes' => [
                'subscribed_at' => now(),
                'unsubscribed_at' => null,
                'is_active' => true,
            ],
            'blocked' => false,
            'reason' => null,
        ];
    }

    public static function blockedMessage(?string $reason): string
    {
        return ContactReactivationGuard::userMessage($reason);
    }
}
