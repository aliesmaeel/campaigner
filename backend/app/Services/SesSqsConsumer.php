<?php

namespace App\Services;

use App\Support\SesSnsEnvelope;
use Illuminate\Support\Facades\Log;

class SesSqsConsumer
{
    public function __construct(
        private SesSqsQueue $queue,
        private SesWebhookProcessor $processor,
    ) {}

    /**
     * @return array{received:int, processed:int, failed:int, skipped:int}
     */
    public function pollOnce(): array
    {
        $started = microtime(true);
        $messages = $this->queue->receive(
            (int) config('services.ses.sqs_max_messages', 10),
            (int) config('services.ses.sqs_wait_seconds', 20),
        );

        $processed = 0;
        $failed = 0;
        $skipped = 0;
        $expectedTopic = (string) config('services.ses.sns_topic_arn');

        foreach ($messages as $message) {
            $receiptHandle = (string) ($message['ReceiptHandle'] ?? '');
            $body = (string) ($message['Body'] ?? '');

            try {
                $topic = SesSnsEnvelope::topicArn($body);
                if ($expectedTopic !== '' && $topic !== null && $topic !== $expectedTopic) {
                    Log::warning('SES SQS: unexpected topic', ['topic' => $topic]);
                    $skipped++;
                    if ($receiptHandle !== '') {
                        $this->queue->delete($receiptHandle);
                    }
                    continue;
                }

                $payload = SesSnsEnvelope::sesPayload($body);
                if ($payload === null) {
                    Log::warning('SES SQS: invalid message body', [
                        'message_id' => $message['MessageId'] ?? null,
                    ]);
                    $failed++;
                    continue;
                }

                $this->processor->handleNotification($payload);

                if ($receiptHandle !== '') {
                    $this->queue->delete($receiptHandle);
                }
                $processed++;
            } catch (\Throwable $e) {
                $failed++;
                Log::error('SES SQS: processing failed', [
                    'message_id' => $message['MessageId'] ?? null,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        $depths = $this->queue->configured() ? $this->queue->depths() : ['queue' => null, 'dlq' => null];

        Log::info('SES SQS: poll complete', [
            'received' => count($messages),
            'processed' => $processed,
            'failed' => $failed,
            'skipped' => $skipped,
            'duration_ms' => (int) round((microtime(true) - $started) * 1000),
            'queue_depth' => $depths['queue'],
            'dlq_depth' => $depths['dlq'],
        ]);

        return [
            'received' => count($messages),
            'processed' => $processed,
            'failed' => $failed,
            'skipped' => $skipped,
        ];
    }
}
