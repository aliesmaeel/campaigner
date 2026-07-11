<?php

namespace App\Services;

use App\Models\Contact;
use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Support\EmailSendResolver;
use App\Support\SesMessageIds;
use Illuminate\Support\Facades\Log;

class SesWebhookProcessor
{
    public function __construct(private EmailEngagementRecorder $engagement) {}

    public function handleNotification(array $payload): void
    {
        $eventType = $payload['eventType'] ?? $payload['notificationType'] ?? null;
        $mail = $payload['mail'] ?? [];
        $sesMessageId = SesMessageIds::normalize($mail['messageId'] ?? null);

        switch ($eventType) {
            case 'Open':
                $this->onOpen($payload, $sesMessageId);
                break;
            case 'Click':
                $this->onClick($payload, $sesMessageId);
                break;
            case 'Bounce':
                $this->onBounce($payload, $sesMessageId);
                break;
            case 'Complaint':
                $this->onComplaint($payload, $sesMessageId);
                break;
            case 'Delivery':
                $this->onDelivery($payload, $sesMessageId);
                break;
            case 'Reject':
                $this->onReject($payload, $sesMessageId);
                break;
            case 'Subscription':
                $this->onSubscription($payload, $sesMessageId);
                break;
            default:
                Log::info('SES webhook: unhandled event', ['type' => $eventType]);
        }
    }

    private function onOpen(array $payload, ?string $sesMessageId): void
    {
        $open = $payload['open'] ?? [];
        $this->engagement->record('open', $sesMessageId, $this->engagement->primaryRecipient($payload), [
            'ip_address'   => $open['ipAddress'] ?? null,
            'user_agent'   => $open['userAgent'] ?? null,
            'occurred_at'  => $open['timestamp'] ?? null,
        ]);
    }

    private function onClick(array $payload, ?string $sesMessageId): void
    {
        $click = $payload['click'] ?? [];
        $link  = $click['link'] ?? '';

        if (str_contains($link, '/unsubscribe/')) {
            return;
        }

        $this->engagement->record('click', $sesMessageId, $this->engagement->primaryRecipient($payload), [
            'link_url'    => $link ?: null,
            'ip_address'  => $click['ipAddress'] ?? null,
            'user_agent'  => $click['userAgent'] ?? null,
            'occurred_at' => $click['timestamp'] ?? null,
        ]);
    }

    private function onSubscription(array $payload, ?string $sesMessageId): void
    {
        $sub = $payload['subscription'] ?? [];
        $this->engagement->record('unsubscribe', $sesMessageId, $this->engagement->primaryRecipient($payload), [
            'occurred_at' => $sub['timestamp'] ?? null,
            'meta'        => [
                'source'                => 'ses',
                'contact_list'          => $sub['contactList'] ?? null,
                'new_topic_preferences' => $sub['newTopicPreferences'] ?? null,
            ],
        ]);
    }

    private function onBounce(array $payload, ?string $sesMessageId): void
    {
        $bounce = $payload['bounce'] ?? [];
        $type = $bounce['bounceType'] ?? null;
        $subType = $bounce['bounceSubType'] ?? null;
        $recipients = $bounce['bouncedRecipients'] ?? [];

        foreach ($recipients as $r) {
            $email = strtolower(trim($r['emailAddress'] ?? ''));
            if (!$email) continue;

            $send = EmailSendResolver::findBySesEvent($sesMessageId, $email);

            if ($send) {
                $send->update([
                    'status' => 'bounced',
                    'error' => $r['diagnosticCode'] ?? $type,
                    'bounce_type' => $type,
                    'bounce_sub_type' => $subType,
                ]);
            } elseif ($sesMessageId) {
                Log::warning('SES bounce: no matching email_send', ['message_id' => $sesMessageId, 'email' => $email]);
            }

            if ($type === 'Permanent') {
                EmailSuppression::suppress($email, 'hard_bounce', $subType, $r['diagnosticCode'] ?? null, $sesMessageId);

                if ($send?->contact_id) {
                    Contact::where('id', $send->contact_id)->update(['is_active' => false]);
                }
            }
        }
    }

    private function onComplaint(array $payload, ?string $sesMessageId): void
    {
        $complaint = $payload['complaint'] ?? [];
        $subType = $complaint['complaintFeedbackType'] ?? null;
        $recipients = $complaint['complainedRecipients'] ?? [];

        foreach ($recipients as $r) {
            $email = strtolower(trim($r['emailAddress'] ?? ''));
            if (!$email) continue;

            $send = EmailSendResolver::findBySesEvent($sesMessageId, $email);

            if ($send) {
                $send->update(['status' => 'complained']);
                Contact::where('id', $send->contact_id)->update([
                    'unsubscribed_at' => now(),
                    'is_active'       => false,
                ]);
            }

            $this->engagement->record('spam_report', $sesMessageId, $email, [
                'occurred_at' => $complaint['timestamp'] ?? null,
                'meta'        => ['feedback_type' => $subType],
            ]);

            EmailSuppression::suppress($email, 'complaint', $subType, null, $sesMessageId);
        }
    }

    private function onDelivery(array $payload, ?string $sesMessageId): void
    {
        $delivery = $payload['delivery'] ?? [];
        foreach (($delivery['recipients'] ?? []) as $email) {
            $email = strtolower(trim($email));
            if (!$email) continue;
            EmailSend::where('ses_message_id', $sesMessageId)
                ->where('email', $email)
                ->whereIn('status', ['queued', 'sent'])
                ->update(['status' => 'sent', 'sent_at' => now()]);
        }
    }

    private function onReject(array $payload, ?string $sesMessageId): void
    {
        Log::warning('SES rejected outgoing message', [
            'message_id' => $sesMessageId,
            'reason'     => $payload['reject']['reason'] ?? null,
        ]);
        if ($sesMessageId) {
            EmailSend::where('ses_message_id', $sesMessageId)
                ->update(['status' => 'failed', 'error' => $payload['reject']['reason'] ?? 'rejected by SES']);
        }
    }
}
