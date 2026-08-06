<?php

namespace App\Services;

use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Support\EmailSendResolver;
use App\Support\SesMessageIds;
use Illuminate\Support\Carbon;

class EmailEngagementRecorder
{
    public function __construct(
        private WorkflowTriggerService $workflows,
    ) {}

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

        $sendableType = $send?->sendable_type ?? ($attrs['sendable_type'] ?? null);
        $sendableId   = $send?->sendable_id ?? ($attrs['sendable_id'] ?? null);
        $workspaceId  = $send?->workspace_id ?? ($attrs['workspace_id'] ?? null);
        $contactId    = $send?->contact_id ?? ($attrs['contact_id'] ?? null);
        unset($attrs['sendable_type'], $attrs['sendable_id'], $attrs['workspace_id'], $attrs['contact_id']);

        $event = EmailEngagementEvent::create([
            'email_send_id'  => $send?->id,
            'sendable_type'  => $sendableType,
            'sendable_id'    => $sendableId,
            'workspace_id'   => $workspaceId,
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

        if (
            $contactId
            && $workspaceId
            && $sendableType === 'campaign'
            && in_array($eventType, ['open', 'click'], true)
        ) {
            $this->workflows->dispatch(
                (int) $workspaceId,
                'campaign_engagement',
                (int) $contactId,
                [
                    'campaign_id' => (int) $sendableId,
                    'event' => $eventType,
                    'email_engagement_event_id' => $event->id,
                ],
            );
        }

        return $event;
    }

    public function primaryRecipient(array $payload): ?string
    {
        $dest = $payload['mail']['destination'] ?? [];
        $email = $dest[0] ?? null;

        return $email ? strtolower(trim($email)) : null;
    }

    private function resolveEmailSend(?string $sesMessageId, string $email): ?EmailSend
    {
        return EmailSendResolver::findBySesEvent($sesMessageId, $email);
    }
}
