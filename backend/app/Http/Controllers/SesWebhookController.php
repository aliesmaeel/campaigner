<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Services\EmailEngagementRecorder;
use App\Support\EmailSendResolver;
use App\Support\SesMessageIds;
use Aws\Sns\Message;
use Aws\Sns\MessageValidator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class SesWebhookController extends Controller
{
    public function __construct(private EmailEngagementRecorder $engagement) {}

    public function handle(Request $request)
    {
        try {
            $message = Message::fromJsonString($request->getContent());
        } catch (\Throwable $e) {
            Log::warning('SES webhook: cannot parse SNS message', ['err' => $e->getMessage()]);
            return response()->json(['error' => 'invalid sns envelope'], 400);
        }

        try {
            (new MessageValidator())->validate($message);
        } catch (\Throwable $e) {
            Log::warning('SES webhook: SNS signature invalid', ['err' => $e->getMessage()]);
            return response()->json(['error' => 'invalid signature'], 403);
        }

        $type = $message['Type'] ?? null;

        if (in_array($type, ['SubscriptionConfirmation', 'UnsubscribeConfirmation'], true)) {
            return $this->confirmSubscription($message);
        }

        if ($type === 'Notification') {
            return $this->handleNotification($message);
        }

        return response()->json(['ok' => true]);
    }

    private function confirmSubscription(Message $message)
    {
        $url = $message['SubscribeURL'] ?? null;
        if (!$url) {
            return response()->json(['error' => 'no SubscribeURL'], 400);
        }

        $ctx = stream_context_create(['http' => ['timeout' => 10]]);
        $ok = @file_get_contents($url, false, $ctx);

        if ($ok === false) {
            Log::error('SES webhook: failed to GET SubscribeURL', ['url' => $url]);
            return response()->json(['error' => 'subscribe failed'], 500);
        }

        Log::info('SES webhook: SNS subscription confirmed', ['topic' => $message['TopicArn'] ?? null]);
        return response()->json(['confirmed' => true]);
    }

    private function handleNotification(Message $message)
    {
        $payload = json_decode($message['Message'] ?? '', true);
        if (!is_array($payload)) {
            return response()->json(['error' => 'invalid notification body'], 400);
        }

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

        return response()->json(['ok' => true]);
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

        // SES click tracking also fires for unsubscribe links; we record those via our app instead.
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
