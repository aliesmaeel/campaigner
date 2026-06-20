<?php

namespace App\Support;

class SimulatorEmailPatterns
{
    public static function isBounceAddress(string $email): bool
    {
        $email = strtolower(trim($email));

        return $email === 'bounce@simulator.amazonses.com'
            || str_starts_with($email, 'bounce+') && str_ends_with($email, '@simulator.amazonses.com');
    }

    public static function isComplaintAddress(string $email): bool
    {
        $email = strtolower(trim($email));

        return $email === 'complaint@simulator.amazonses.com'
            || str_starts_with($email, 'complaint+') && str_ends_with($email, '@simulator.amazonses.com');
    }

    /** SQL CASE expression counting effective bounces (recorded or SES simulator). */
    public static function bounceCountSql(): string
    {
        return <<<'SQL'
SUM(CASE
    WHEN email_sends.status = 'bounced' THEN 1
    WHEN email_sends.status IN ('sent', 'queued')
        AND (
            email_sends.email = 'bounce@simulator.amazonses.com'
            OR email_sends.email LIKE 'bounce+%@simulator.amazonses.com'
        ) THEN 1
    ELSE 0
END)
SQL;
    }

    /** SQL CASE expression counting effective complaints (recorded or SES simulator). */
    public static function complaintCountSql(): string
    {
        return <<<'SQL'
SUM(CASE
    WHEN email_sends.status = 'complained' THEN 1
    WHEN email_sends.status IN ('sent', 'queued')
        AND (
            email_sends.email = 'complaint@simulator.amazonses.com'
            OR email_sends.email LIKE 'complaint+%@simulator.amazonses.com'
        ) THEN 1
    ELSE 0
END)
SQL;
    }

    /** SQL CASE expression counting deliveries (excludes simulator bounce/complaint addresses still marked sent). */
    public static function deliveryCountSql(): string
    {
        return <<<'SQL'
SUM(CASE
    WHEN email_sends.status = 'sent'
        AND email_sends.email NOT IN ('bounce@simulator.amazonses.com', 'complaint@simulator.amazonses.com')
        AND email_sends.email NOT LIKE 'bounce+%@simulator.amazonses.com'
        AND email_sends.email NOT LIKE 'complaint+%@simulator.amazonses.com'
    THEN 1
    ELSE 0
END)
SQL;
    }
}
