<?php

namespace Tests\Feature;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Services\SesSqsConsumer;
use App\Services\SesSqsQueue;
use App\Services\SesWebhookProcessor;
use App\Services\WorkflowTriggerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Tests\TestCase;

class SesSqsConsumerTest extends TestCase
{
    use RefreshDatabase;

    public function test_successful_message_is_processed_and_deleted(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'open@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-open-sqs',
            'sent_at' => now(),
        ]);

        $payload = $this->openPayload('ses-msg-open-sqs', 'open@example.com', '2026-12-24T10:00:00.000Z');
        $queue = $this->fakeQueue([
            $this->sqsMessage('msg-1', 'rh-1', $payload),
        ]);
        $queue->shouldReceive('delete')->once()->with('rh-1');

        $this->app->instance(SesSqsQueue::class, $queue);

        $result = app(SesSqsConsumer::class)->pollOnce();

        $this->assertSame(1, $result['received']);
        $this->assertSame(1, $result['processed']);
        $this->assertSame(0, $result['failed']);
        $this->assertSame(1, EmailEngagementEvent::where('event_type', 'open')->count());
    }

    public function test_failed_message_is_retained(): void
    {
        $payload = $this->openPayload('ses-msg-fail', 'fail@example.com', '2026-12-24T10:00:00.000Z');
        $queue = $this->fakeQueue([
            $this->sqsMessage('msg-fail', 'rh-fail', $payload),
        ]);
        $queue->shouldReceive('delete')->never();
        $this->app->instance(SesSqsQueue::class, $queue);

        $processor = Mockery::mock(SesWebhookProcessor::class);
        $processor->shouldReceive('handleNotification')->once()->andThrow(new \RuntimeException('db down'));
        $this->app->instance(SesWebhookProcessor::class, $processor);

        $result = app(SesSqsConsumer::class)->pollOnce();

        $this->assertSame(1, $result['received']);
        $this->assertSame(0, $result['processed']);
        $this->assertSame(1, $result['failed']);
        $this->assertSame(0, EmailEngagementEvent::count());
    }

    public function test_duplicate_webhook_and_sqs_delivery_records_one_open(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'dup@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-dup-open',
            'sent_at' => now(),
        ]);

        $workflows = Mockery::mock(WorkflowTriggerService::class);
        $workflows->shouldReceive('dispatch')->once()->withArgs(
            fn ($workspaceId, $trigger, $contactId) => (int) $workspaceId === (int) $workspace->id
                && $trigger === 'campaign_engagement'
                && (int) $contactId === (int) $contact->id
        );
        $this->app->instance(WorkflowTriggerService::class, $workflows);

        $payload = $this->openPayload('ses-msg-dup-open', 'dup@example.com', '2026-12-24T11:00:00.000Z');

        app(SesWebhookProcessor::class)->handleNotification($payload);

        $queue = $this->fakeQueue([
            $this->sqsMessage('msg-dup', 'rh-dup', $payload),
        ]);
        $queue->shouldReceive('delete')->once()->with('rh-dup');
        $this->app->instance(SesSqsQueue::class, $queue);

        $result = app(SesSqsConsumer::class)->pollOnce();

        $this->assertSame(1, $result['processed']);
        $this->assertSame(1, EmailEngagementEvent::where('event_type', 'open')->count());
    }

    public function test_later_open_with_different_timestamp_is_recorded(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'later@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-later-open',
            'sent_at' => now(),
        ]);

        $processor = app(SesWebhookProcessor::class);
        $processor->handleNotification($this->openPayload('ses-msg-later-open', 'later@example.com', '2026-12-24T11:00:00.000Z'));
        $processor->handleNotification($this->openPayload('ses-msg-later-open', 'later@example.com', '2026-12-24T12:00:00.000Z'));

        $this->assertSame(2, EmailEngagementEvent::where('event_type', 'open')->count());
    }

    public function test_duplicate_click_is_recorded_once(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'click@example.com']);
        $campaign = $this->makeCampaign($workspace, $user, ['status' => 'sent']);

        EmailSend::create([
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'sendable_type' => 'campaign',
            'sendable_id' => $campaign->id,
            'status' => 'sent',
            'ses_message_id' => 'ses-msg-dup-click',
            'sent_at' => now(),
        ]);

        $payload = [
            'eventType' => 'Click',
            'mail' => [
                'messageId' => 'ses-msg-dup-click',
                'destination' => ['click@example.com'],
            ],
            'click' => [
                'timestamp' => '2026-12-24T11:05:00.000Z',
                'link' => 'https://example.com/offer',
            ],
        ];

        $processor = app(SesWebhookProcessor::class);
        $processor->handleNotification($payload);
        $processor->handleNotification($payload);

        $this->assertSame(1, EmailEngagementEvent::where('event_type', 'click')->count());
    }

    public function test_consume_command_refuses_non_production_without_flag(): void
    {
        config([
            'services.ses.sqs_queue_url' => 'https://sqs.us-east-1.amazonaws.com/123/swiftcampaign-ses-events',
            'services.ses.sqs_consume' => false,
        ]);

        $this->artisan('ses:consume-events', ['--once' => true])
            ->assertFailed();
    }

    public function test_consume_command_noops_when_queue_url_is_empty(): void
    {
        config(['services.ses.sqs_queue_url' => null]);

        $this->artisan('ses:consume-events', ['--once' => true])
            ->assertSuccessful();
    }

    /**
     * @param  list<array<string, mixed>>  $messages
     */
    private function fakeQueue(array $messages)
    {
        $queue = Mockery::mock(SesSqsQueue::class);
        $queue->shouldReceive('receive')->once()->andReturn($messages);
        $queue->shouldReceive('configured')->andReturn(true);
        $queue->shouldReceive('depths')->andReturn(['queue' => 0, 'dlq' => 0]);

        return $queue;
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array{MessageId:string, ReceiptHandle:string, Body:string}
     */
    private function sqsMessage(string $id, string $handle, array $payload): array
    {
        return [
            'MessageId' => $id,
            'ReceiptHandle' => $handle,
            'Body' => json_encode([
                'Type' => 'Notification',
                'TopicArn' => (string) config('services.ses.sns_topic_arn'),
                'Message' => json_encode($payload),
            ]),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function openPayload(string $messageId, string $email, string $timestamp): array
    {
        return [
            'eventType' => 'Open',
            'mail' => [
                'messageId' => $messageId,
                'destination' => [$email],
            ],
            'open' => [
                'timestamp' => $timestamp,
                'ipAddress' => '203.0.113.10',
                'userAgent' => 'phpunit',
            ],
        ];
    }
}
