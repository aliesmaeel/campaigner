<?php

namespace App\Services;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Support\SesMessageIds;
use Illuminate\Support\Carbon;

class EmailEngagementRecorder
{
    public function record(
        string $eventType,
        ?string $sesMessageId,
        ?string $email,
        array $attrs = [],
    ): ?EmailEngagementEvent {
        $email = $email ? strtolower(trim($email)) : null;
        $sesMessageId = SesMessageIds::normalize($sesMessageId);

        if (!$email && $sesMessageId) {
            $email = EmailSend::where('ses_message_id', $sesMessageId)->value('email');
        }

        if (!$email) {
            return null;
        }

        $send = $this->resolveEmailSend($sesMessageId, $email);

        $occurredAt = !empty($attrs['occurred_at'])
            ? Carbon::parse($attrs['occurred_at'])
            : now();

        $campaignId = $send?->campaign_id ?? ($attrs['campaign_id'] ?? null);
        $contactId  = $send?->contact_id ?? ($attrs['contact_id'] ?? null);
        unset($attrs['campaign_id'], $attrs['contact_id']);

        return EmailEngagementEvent::create([
            'email_send_id'  => $send?->id,
            'campaign_id'    => $campaignId,
            'contact_id'     => $contactId,
            'email'          => $email,
            'ses_message_id' => $sesMessageId,
            'event_type'     => $eventType,
            'link_url'       => $attrs['link_url'] ?? null,
            'ip_address'     => $attrs['ip_address'] ?? null,
            'user_agent'     => $attrs['user_agent'] ?? null,
            'meta'           => $attrs['meta'] ?? null,
            'occurred_at'    => $occurredAt,
        ]);
    }

    public function primaryRecipient(array $payload): ?string
    {
        $dest = $payload['mail']['destination'] ?? [];
        $email = $dest[0] ?? null;

        return $email ? strtolower(trim($email)) : null;
    }

    private function resolveEmailSend(?string $sesMessageId, string $email): ?EmailSend
    {
        if ($sesMessageId) {
            $send = EmailSend::where('email', $email)
                ->where('ses_message_id', $sesMessageId)
                ->first();

            if ($send) {
                return $send;
            }
        }

        // SES webhooks use the API MessageId; older sends may only have the RFC Message-ID stored.
        if ($sesMessageId && SesMessageIds::isSesApiId($sesMessageId)) {
            $send = EmailSend::where('email', $email)
                ->whereIn('status', ['sent', 'queued'])
                ->orderByDesc('sent_at')
                ->orderByDesc('id')
                ->first();

            if ($send) {
                $send->update(['ses_message_id' => $sesMessageId]);

                return $send->fresh();
            }
        }

        return null;
    }
}
