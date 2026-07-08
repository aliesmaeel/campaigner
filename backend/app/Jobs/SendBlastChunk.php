<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Mail\CampaignMail;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Support\EmailHtml;
use App\Support\SesMessageIds;
use App\Support\SesSendPacer;
use Illuminate\Bus\Batchable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendBlastChunk implements ShouldQueue
{
    use Batchable, Queueable;

    public int $timeout = 300;

    public int $tries = 2;

    /**
     * @param  list<int>|null  $contactIds
     * @param  list<string>|null  $emails
     */
    public function __construct(
        public Sendable $blast,
        public ?array $contactIds = null,
        public ?array $emails = null,
    ) {}

    public function handle(SesSendPacer $pacer): void
    {
        $blast = $this->blast->fresh() ?? $this->blast;
        $workspace = $blast->workspace?->loadMissing('owner');
        $logCtx = [
            'type' => $blast->getMorphClass(),
            'id'   => $blast->getKey(),
        ];

        if (!$workspace) {
            Log::warning('Blast chunk aborted: missing workspace', $logCtx);

            return;
        }

        $configSet = $workspace->owner?->ses_configuration_set;

        if ($this->contactIds) {
            $contacts = Contact::query()
                ->where('workspace_id', $blast->workspace_id)
                ->whereIn('id', $this->contactIds)
                ->get()
                ->keyBy('id');

            foreach ($this->contactIds as $contactId) {
                $contact = $contacts->get($contactId);
                if (!$contact || empty($contact->email)) {
                    continue;
                }

                if ($this->alreadyAttempted($blast, $contact->email, $contactId)) {
                    continue;
                }

                $this->deliver(
                    $blast,
                    $contact,
                    $contact->email,
                    $contactId,
                    $configSet,
                    $pacer,
                    $logCtx,
                );
            }
        } elseif ($this->emails) {
            foreach ($this->emails as $email) {
                $email = strtolower(trim((string) $email));
                if ($email === '') {
                    continue;
                }

                if ($this->alreadyAttempted($blast, $email, null)) {
                    continue;
                }

                $contact = new Contact([
                    'workspace_id' => $blast->workspace_id,
                    'email'        => $email,
                ]);
                $contact->id = null;

                $this->deliver(
                    $blast,
                    $contact,
                    $email,
                    null,
                    $configSet,
                    $pacer,
                    $logCtx,
                );
            }
        }

        $this->refreshBlastCounts($blast);
    }

    private function refreshBlastCounts(Sendable $blast): void
    {
        $base = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey());

        $blast->update([
            'sent_count'   => (int) (clone $base)->where('status', 'sent')->count(),
            'failed_count' => (int) (clone $base)->where('status', 'failed')->count(),
        ]);
    }

    private function alreadyAttempted(Sendable $blast, string $email, ?int $contactId): bool
    {
        $query = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->whereIn('status', ['sent', 'queued', 'bounced', 'complained']);

        if ($contactId !== null) {
            $query->where('contact_id', $contactId);
        } else {
            $query->where('email', strtolower(trim($email)));
        }

        return $query->exists();
    }

    private function deliver(
        Sendable $blast,
        Contact $contact,
        string $email,
        ?int $contactId,
        ?string $configSet,
        SesSendPacer $pacer,
        array $logCtx,
    ): void {
        $abVariant = $this->assignAbVariant($blast, $email);

        $log = EmailSend::create([
            'sendable_type' => $blast->getMorphClass(),
            'sendable_id'   => $blast->getKey(),
            'workspace_id'  => $blast->workspace_id,
            'contact_id'    => $contactId,
            'email'         => $email,
            'ab_variant'    => $abVariant,
            'status'        => 'queued',
        ]);

        try {
            $pacer->wait();

            $html    = CampaignMail::renderForContact($blast, $contact);
            $subject = CampaignMail::personalizedSubject($blast, $contact, $abVariant);
            $plain   = EmailHtml::plainTextSnippet($html);

            $sentMessage = Mail::html($html, function ($message) use ($blast, $email, $subject, $plain, $configSet) {
                $message->to($email)
                    ->subject($subject)
                    ->from($blast->from_email, $blast->from_name);

                if (!empty($blast->reply_to)) {
                    $message->replyTo($blast->reply_to);
                }

                if ($configSet) {
                    $message->getHeaders()->addTextHeader('X-SES-CONFIGURATION-SET', $configSet);
                }

                if ($plain !== '') {
                    $message->getSymfonyMessage()->text($plain);
                }
            });

            $messageId = SesMessageIds::fromSentMessage($sentMessage);

            $log->update([
                'status'         => 'sent',
                'ses_message_id' => $messageId,
                'sent_at'        => now(),
            ]);
        } catch (\Throwable $e) {
            $log->update([
                'status' => 'failed',
                'error'  => substr($e->getMessage(), 0, 500),
            ]);
            Log::error('Blast chunk send failed for recipient', $logCtx + [
                'email' => $email,
                'error' => $e->getMessage(),
            ]);
        }
    }

    private function assignAbVariant(Sendable $blast, string $email): ?string
    {
        if (!$blast instanceof Campaign || !$blast->ab_enabled || empty($blast->subject_b)) {
            return null;
        }

        $pct = max(10, min(90, (int) ($blast->ab_split_percent ?? 50)));
        $bucket = crc32(strtolower(trim($email))) % 100;

        return $bucket < $pct ? 'a' : 'b';
    }
}
