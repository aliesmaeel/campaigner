<?php

namespace App\Support;

class SesEventReceiptKey
{
    /**
     * Stable fingerprint for one SES notification so SNS retries, the HTTPS
     * webhook, and the SQS poller cannot record the same event twice.
     * Later genuine opens/clicks keep a different timestamp and still insert.
     */
    public static function forPayload(array $payload): string
    {
        $type = strtolower((string) ($payload['eventType'] ?? $payload['notificationType'] ?? 'unknown'));
        $messageId = SesMessageIds::normalize($payload['mail']['messageId'] ?? null) ?? '';
        $timestamp = self::timestamp($payload, $type);
        $recipients = self::recipients($payload, $type);
        $link = $type === 'click' ? (string) ($payload['click']['link'] ?? '') : '';

        return hash('sha256', implode("\n", [$type, $messageId, $recipients, $timestamp, $link]));
    }

    private static function timestamp(array $payload, string $type): string
    {
        $specific = match ($type) {
            'open' => $payload['open']['timestamp'] ?? null,
            'click' => $payload['click']['timestamp'] ?? null,
            'bounce' => $payload['bounce']['timestamp'] ?? null,
            'complaint' => $payload['complaint']['timestamp'] ?? null,
            'delivery' => $payload['delivery']['timestamp'] ?? null,
            'reject' => $payload['reject']['timestamp'] ?? null,
            'subscription' => $payload['subscription']['timestamp'] ?? null,
            default => null,
        };

        return (string) ($specific ?: ($payload['mail']['timestamp'] ?? ''));
    }

    private static function recipients(array $payload, string $type): string
    {
        $emails = match ($type) {
            'bounce' => array_map(
                fn ($row) => $row['emailAddress'] ?? '',
                $payload['bounce']['bouncedRecipients'] ?? []
            ),
            'complaint' => array_map(
                fn ($row) => $row['emailAddress'] ?? '',
                $payload['complaint']['complainedRecipients'] ?? []
            ),
            'delivery' => $payload['delivery']['recipients'] ?? [],
            default => $payload['mail']['destination'] ?? [],
        };

        $normalized = array_values(array_filter(array_map(
            fn ($email) => strtolower(trim((string) $email)),
            $emails
        )));
        sort($normalized);

        return implode(',', $normalized);
    }
}
