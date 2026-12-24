<?php

namespace App\Services;

use Aws\Sqs\SqsClient;

class SesSqsQueue
{
    public function __construct(private ?SqsClient $client = null) {}

    public function configured(): bool
    {
        return filled(config('services.ses.sqs_queue_url'));
    }

    public function consumeAllowed(): bool
    {
        if (!$this->configured()) {
            return false;
        }

        if (app()->environment('production')) {
            return true;
        }

        return (bool) config('services.ses.sqs_consume');
    }

    /**
     * @return list<array{MessageId?:string, ReceiptHandle?:string, Body?:string}>
     */
    public function receive(int $maxMessages, int $waitSeconds): array
    {
        $result = $this->client()->receiveMessage([
            'QueueUrl' => $this->queueUrl(),
            'MaxNumberOfMessages' => max(1, min(10, $maxMessages)),
            'WaitTimeSeconds' => max(0, min(20, $waitSeconds)),
            'VisibilityTimeout' => (int) config('services.ses.sqs_visibility_timeout', 120),
            'AttributeNames' => ['ApproximateReceiveCount'],
        ]);

        return $result['Messages'] ?? [];
    }

    public function delete(string $receiptHandle): void
    {
        $this->client()->deleteMessage([
            'QueueUrl' => $this->queueUrl(),
            'ReceiptHandle' => $receiptHandle,
        ]);
    }

    /**
     * @return array{queue:?int, dlq:?int}
     */
    public function depths(): array
    {
        return [
            'queue' => $this->approximateDepth($this->queueUrl()),
            'dlq' => filled(config('services.ses.sqs_dlq_url'))
                ? $this->approximateDepth((string) config('services.ses.sqs_dlq_url'))
                : null,
        ];
    }

    private function approximateDepth(string $queueUrl): ?int
    {
        try {
            $attrs = $this->client()->getQueueAttributes([
                'QueueUrl' => $queueUrl,
                'AttributeNames' => ['ApproximateNumberOfMessages'],
            ]);

            return isset($attrs['Attributes']['ApproximateNumberOfMessages'])
                ? (int) $attrs['Attributes']['ApproximateNumberOfMessages']
                : null;
        } catch (\Throwable) {
            return null;
        }
    }

    private function queueUrl(): string
    {
        return (string) config('services.ses.sqs_queue_url');
    }

    private function client(): SqsClient
    {
        if ($this->client) {
            return $this->client;
        }

        $config = [
            'version' => 'latest',
            'region' => config('services.ses.region', 'us-east-1'),
        ];

        $key = config('services.ses.key');
        $secret = config('services.ses.secret');
        if (filled($key) && filled($secret)) {
            $config['credentials'] = [
                'key' => $key,
                'secret' => $secret,
            ];
        }

        return $this->client = new SqsClient($config);
    }
}
