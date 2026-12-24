<?php

namespace App\Services;

use Aws\Sns\SnsClient;
use Aws\Sqs\SqsClient;
use RuntimeException;

class SesSqsProvisioner
{
    public const QUEUE_NAME = 'swiftcampaign-ses-events';

    public const DLQ_NAME = 'swiftcampaign-ses-events-dlq';

    public function __construct(
        private ?SqsClient $sqs = null,
        private ?SnsClient $sns = null,
    ) {}

    /**
     * @return array{queue_url:string, dlq_url:string, queue_arn:string, dlq_arn:string, subscription_arn:?string}
     */
    public function provision(): array
    {
        $topicArn = (string) config('services.ses.sns_topic_arn');
        if ($topicArn === '') {
            throw new RuntimeException('SES_SNS_TOPIC_ARN is not set.');
        }

        $dlqUrl = $this->ensureQueue(self::DLQ_NAME, [
            'MessageRetentionPeriod' => '1209600',
        ]);
        $dlqArn = $this->queueArn($dlqUrl);

        $queueUrl = $this->ensureQueue(self::QUEUE_NAME, [
            'ReceiveMessageWaitTimeSeconds' => '20',
            'VisibilityTimeout' => (string) config('services.ses.sqs_visibility_timeout', 120),
            'MessageRetentionPeriod' => '345600',
            'RedrivePolicy' => json_encode([
                'deadLetterTargetArn' => $dlqArn,
                'maxReceiveCount' => '5',
            ]),
        ]);
        $queueArn = $this->queueArn($queueUrl);

        $this->sqs()->setQueueAttributes([
            'QueueUrl' => $queueUrl,
            'Attributes' => [
                'Policy' => json_encode($this->queuePolicy($queueArn, $topicArn)),
            ],
        ]);

        $subscriptionArn = $this->ensureSubscription($topicArn, $queueArn);

        return [
            'queue_url' => $queueUrl,
            'dlq_url' => $dlqUrl,
            'queue_arn' => $queueArn,
            'dlq_arn' => $dlqArn,
            'subscription_arn' => $subscriptionArn,
        ];
    }

    /**
     * @param  array<string, string>  $attributes
     */
    private function ensureQueue(string $name, array $attributes): string
    {
        $created = $this->sqs()->createQueue([
            'QueueName' => $name,
            'Attributes' => $attributes,
        ]);

        $url = (string) $created['QueueUrl'];
        $this->sqs()->setQueueAttributes([
            'QueueUrl' => $url,
            'Attributes' => $attributes,
        ]);

        return $url;
    }

    private function queueArn(string $queueUrl): string
    {
        $attrs = $this->sqs()->getQueueAttributes([
            'QueueUrl' => $queueUrl,
            'AttributeNames' => ['QueueArn'],
        ]);

        $arn = $attrs['Attributes']['QueueArn'] ?? null;
        if (!is_string($arn) || $arn === '') {
            throw new RuntimeException("Could not read QueueArn for {$queueUrl}");
        }

        return $arn;
    }

    /**
     * @return array<string, mixed>
     */
    private function queuePolicy(string $queueArn, string $topicArn): array
    {
        return [
            'Version' => '2012-10-17',
            'Statement' => [[
                'Sid' => 'AllowSesEventsSns',
                'Effect' => 'Allow',
                'Principal' => ['Service' => 'sns.amazonaws.com'],
                'Action' => 'sqs:SendMessage',
                'Resource' => $queueArn,
                'Condition' => [
                    'ArnEquals' => [
                        'aws:SourceArn' => $topicArn,
                    ],
                ],
            ]],
        ];
    }

    private function ensureSubscription(string $topicArn, string $queueArn): ?string
    {
        $next = null;
        do {
            $params = ['TopicArn' => $topicArn];
            if ($next) {
                $params['NextToken'] = $next;
            }
            $page = $this->sns()->listSubscriptionsByTopic($params);
            foreach (($page['Subscriptions'] ?? []) as $sub) {
                if (($sub['Protocol'] ?? '') === 'sqs' && ($sub['Endpoint'] ?? '') === $queueArn) {
                    $arn = $sub['SubscriptionArn'] ?? null;

                    return is_string($arn) && $arn !== 'PendingConfirmation' ? $arn : null;
                }
            }
            $next = $page['NextToken'] ?? null;
        } while ($next);

        $result = $this->sns()->subscribe([
            'TopicArn' => $topicArn,
            'Protocol' => 'sqs',
            'Endpoint' => $queueArn,
            'ReturnSubscriptionArn' => true,
            'Attributes' => [
                'RawMessageDelivery' => 'false',
            ],
        ]);

        $arn = $result['SubscriptionArn'] ?? null;

        return is_string($arn) ? $arn : null;
    }

    private function sqs(): SqsClient
    {
        return $this->sqs ??= $this->makeClient(SqsClient::class);
    }

    private function sns(): SnsClient
    {
        return $this->sns ??= $this->makeClient(SnsClient::class);
    }

    /**
     * @template T of SqsClient|SnsClient
     * @param  class-string<T>  $class
     * @return T
     */
    private function makeClient(string $class): SqsClient|SnsClient
    {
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

        return new $class($config);
    }
}
