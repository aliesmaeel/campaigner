<?php

namespace App\Console\Commands;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Services\SesWebhookProcessor;
use Illuminate\Console\Command;

class SimulateSesEvent extends Command
{
    protected $signature = 'ses:simulate-event
        {event : delivery, open, click, bounce, or complaint}
        {--send= : email_sends.id to attach the event to}
        {--email= : Recipient email; uses the latest matching send}
        {--link= : Click URL}
        {--bounce-type=Permanent : Permanent or Transient bounce}';

    protected $description = 'Record a fake SES delivery, open, click, bounce, or complaint against a local send';

    public function handle(SesWebhookProcessor $processor): int
    {
        if (!app()->environment(['local', 'testing'])) {
            $this->error('ses:simulate-event is only available in local or testing.');

            return self::FAILURE;
        }

        $event = strtolower(trim((string) $this->argument('event')));
        $map = [
            'delivery' => 'Delivery',
            'open' => 'Open',
            'click' => 'Click',
            'bounce' => 'Bounce',
            'complaint' => 'Complaint',
        ];

        if (!isset($map[$event])) {
            $this->error('Event must be delivery, open, click, bounce, or complaint.');

            return self::FAILURE;
        }

        $send = $this->resolveSend();
        if (!$send) {
            $this->error('No matching email_sends row. Send a campaign locally first, then pass --send= or --email=.');

            return self::FAILURE;
        }

        if (!filled($send->ses_message_id)) {
            $send->update(['ses_message_id' => 'local-sim-' . $send->id]);
            $send->refresh();
        }

        $payload = $this->payload($map[$event], $send);
        $processor->handleNotification($payload);

        $send->refresh();
        $engagement = EmailEngagementEvent::query()
            ->where('email_send_id', $send->id)
            ->orderByDesc('id')
            ->limit(5)
            ->get(['event_type', 'occurred_at']);

        $this->info(sprintf(
            'Simulated %s for send #%d (%s). Status is now %s.',
            $map[$event],
            $send->id,
            $send->email,
            $send->status,
        ));

        foreach ($engagement as $row) {
            $this->line(sprintf('  %s at %s', $row->event_type, $row->occurred_at));
        }

        return self::SUCCESS;
    }

    private function resolveSend(): ?EmailSend
    {
        $sendId = $this->option('send');
        if (filled($sendId)) {
            return EmailSend::query()->find((int) $sendId);
        }

        $query = EmailSend::query()->orderByDesc('id');
        $email = strtolower(trim((string) $this->option('email')));
        if ($email !== '') {
            $query->where('email', $email);
        }

        return $query->first();
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(string $eventType, EmailSend $send): array
    {
        $timestamp = now()->toIso8601String();
        $payload = [
            'eventType' => $eventType,
            'mail' => [
                'messageId' => $send->ses_message_id,
                'timestamp' => $timestamp,
                'destination' => [$send->email],
            ],
        ];

        return match ($eventType) {
            'Delivery' => $payload + [
                'delivery' => [
                    'timestamp' => $timestamp,
                    'recipients' => [$send->email],
                ],
            ],
            'Open' => $payload + [
                'open' => [
                    'timestamp' => $timestamp,
                    'ipAddress' => '127.0.0.1',
                    'userAgent' => 'ses-simulate-event',
                ],
            ],
            'Click' => $payload + [
                'click' => [
                    'timestamp' => $timestamp,
                    'ipAddress' => '127.0.0.1',
                    'userAgent' => 'ses-simulate-event',
                    'link' => (string) ($this->option('link') ?: 'https://example.com/local-sim'),
                ],
            ],
            'Bounce' => $payload + [
                'bounce' => [
                    'bounceType' => (string) $this->option('bounce-type'),
                    'bounceSubType' => 'General',
                    'timestamp' => $timestamp,
                    'bouncedRecipients' => [
                        [
                            'emailAddress' => $send->email,
                            'diagnosticCode' => 'simulated local bounce',
                        ],
                    ],
                ],
            ],
            'Complaint' => $payload + [
                'complaint' => [
                    'complaintFeedbackType' => 'abuse',
                    'timestamp' => $timestamp,
                    'complainedRecipients' => [
                        ['emailAddress' => $send->email],
                    ],
                ],
            ],
        };
    }
}
