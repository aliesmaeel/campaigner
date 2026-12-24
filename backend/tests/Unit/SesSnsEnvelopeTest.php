<?php

namespace Tests\Unit;

use App\Support\SesSnsEnvelope;
use PHPUnit\Framework\TestCase;

class SesSnsEnvelopeTest extends TestCase
{
    public function test_extracts_ses_payload_from_sns_notification_envelope(): void
    {
        $ses = [
            'eventType' => 'Open',
            'mail' => ['messageId' => 'ses-1', 'destination' => ['a@example.com']],
            'open' => ['timestamp' => '2026-12-24T10:00:00.000Z'],
        ];

        $body = json_encode([
            'Type' => 'Notification',
            'TopicArn' => 'arn:aws:sns:us-east-1:123:ses-events',
            'Message' => json_encode($ses),
        ]);

        $this->assertSame($ses, SesSnsEnvelope::sesPayload($body));
        $this->assertSame('arn:aws:sns:us-east-1:123:ses-events', SesSnsEnvelope::topicArn($body));
    }

    public function test_accepts_raw_ses_event_body(): void
    {
        $ses = [
            'notificationType' => 'Bounce',
            'mail' => ['messageId' => 'ses-2'],
        ];

        $this->assertSame($ses, SesSnsEnvelope::sesPayload(json_encode($ses)));
    }

    public function test_rejects_invalid_or_non_notification_bodies(): void
    {
        $this->assertNull(SesSnsEnvelope::sesPayload('not-json'));
        $this->assertNull(SesSnsEnvelope::sesPayload(json_encode(['Type' => 'SubscriptionConfirmation'])));
        $this->assertNull(SesSnsEnvelope::sesPayload(json_encode([
            'Type' => 'Notification',
            'Message' => 'not-json',
        ])));
    }
}
