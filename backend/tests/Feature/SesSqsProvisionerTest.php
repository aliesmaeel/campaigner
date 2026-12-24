<?php

namespace Tests\Feature;

use App\Services\SesSqsProvisioner;
use Aws\CommandInterface;
use Aws\MockHandler;
use Aws\Result;
use Aws\Sns\SnsClient;
use Aws\Sqs\SqsClient;
use Tests\TestCase;

class SesSqsProvisionerTest extends TestCase
{
    public function test_provisions_queue_policy_and_sns_subscription(): void
    {
        config([
            'services.ses.sns_topic_arn' => 'arn:aws:sns:us-east-1:792780969497:ses-events',
            'services.ses.sqs_visibility_timeout' => 120,
        ]);

        $sqsMock = new MockHandler();
        $sqsMock->append(new Result(['QueueUrl' => 'https://sqs.us-east-1.amazonaws.com/792780969497/swiftcampaign-ses-events-dlq']));
        $sqsMock->append(new Result([]));
        $sqsMock->append(new Result(['Attributes' => ['QueueArn' => 'arn:aws:sqs:us-east-1:792780969497:swiftcampaign-ses-events-dlq']]));
        $sqsMock->append(new Result(['QueueUrl' => 'https://sqs.us-east-1.amazonaws.com/792780969497/swiftcampaign-ses-events']));
        $sqsMock->append(new Result([]));
        $sqsMock->append(new Result(['Attributes' => ['QueueArn' => 'arn:aws:sqs:us-east-1:792780969497:swiftcampaign-ses-events']]));
        $sqsMock->append(function (CommandInterface $cmd) {
            $this->assertSame('SetQueueAttributes', $cmd->getName());
            $policy = json_decode($cmd['Attributes']['Policy'], true);
            $this->assertSame('sns.amazonaws.com', $policy['Statement'][0]['Principal']['Service']);
            $this->assertSame(
                'arn:aws:sns:us-east-1:792780969497:ses-events',
                $policy['Statement'][0]['Condition']['ArnEquals']['aws:SourceArn']
            );

            return new Result([]);
        });

        $snsMock = new MockHandler();
        $snsMock->append(new Result(['Subscriptions' => []]));
        $snsMock->append(function (CommandInterface $cmd) {
            $this->assertSame('Subscribe', $cmd->getName());
            $this->assertSame('sqs', $cmd['Protocol']);
            $this->assertSame('arn:aws:sqs:us-east-1:792780969497:swiftcampaign-ses-events', $cmd['Endpoint']);
            $this->assertSame('false', $cmd['Attributes']['RawMessageDelivery']);

            return new Result(['SubscriptionArn' => 'arn:aws:sns:us-east-1:792780969497:ses-events:sub']);
        });

        $provisioner = new SesSqsProvisioner(
            new SqsClient([
                'region' => 'us-east-1',
                'version' => 'latest',
                'credentials' => ['key' => 'testing', 'secret' => 'testing'],
                'handler' => $sqsMock,
            ]),
            new SnsClient([
                'region' => 'us-east-1',
                'version' => 'latest',
                'credentials' => ['key' => 'testing', 'secret' => 'testing'],
                'handler' => $snsMock,
            ]),
        );

        $result = $provisioner->provision();

        $this->assertSame('https://sqs.us-east-1.amazonaws.com/792780969497/swiftcampaign-ses-events', $result['queue_url']);
        $this->assertSame('https://sqs.us-east-1.amazonaws.com/792780969497/swiftcampaign-ses-events-dlq', $result['dlq_url']);
        $this->assertSame('arn:aws:sns:us-east-1:792780969497:ses-events:sub', $result['subscription_arn']);
        $this->assertSame(0, count($sqsMock));
        $this->assertSame(0, count($snsMock));
    }
}
