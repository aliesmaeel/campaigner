<?php

namespace App\Support;

class SesSnsEnvelope
{
    /**
     * Extract the SES event payload from an SNS notification body.
     * Accepts either the SNS envelope or a raw SES event (raw message delivery).
     *
     * @return array<string, mixed>|null
     */
    public static function sesPayload(string $body): ?array
    {
        $decoded = json_decode($body, true);
        if (!is_array($decoded)) {
            return null;
        }

        if (isset($decoded['eventType']) || isset($decoded['notificationType'])) {
            return $decoded;
        }

        if (($decoded['Type'] ?? null) !== 'Notification') {
            return null;
        }

        $payload = json_decode((string) ($decoded['Message'] ?? ''), true);

        return is_array($payload) ? $payload : null;
    }

    public static function topicArn(string $body): ?string
    {
        $decoded = json_decode($body, true);
        if (!is_array($decoded)) {
            return null;
        }

        $topic = $decoded['TopicArn'] ?? null;

        return is_string($topic) && $topic !== '' ? $topic : null;
    }
}
