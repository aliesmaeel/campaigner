<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Mail\CampaignMail;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Support\EmailHtml;
use App\Support\CampaignSendGuard;
use App\Support\OneClickUnsubscribe;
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
    ) {
        $this->onQueue(SendBlast::QUEUE);
    }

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
        $preparedTemplate = CampaignMail::prepareTemplate($blast->content_html ?? '');

        if ($this->contactIds) {
            $contacts = Contact::query()
                ->where('workspace_id', $blast->workspace_id)
                ->whereIn('id', $this->contactIds)
                ->get()
                ->keyBy('id');

            $attemptedContactIds = $this->attemptedContactIds($blast, $this->contactIds);

            foreach ($this->contactIds as $contactId) {
                $contact = $contacts->get($contactId);
                if (!$contact || empty($contact->email)) {
                    // Count skipped rows so finalize can complete (avoids stuck "sending").
                    EmailSend::create([
                        'sendable_type' => $blast->getMorphClass(),
                        'sendable_id' => $blast->getKey(),
                        'workspace_id' => $blast->workspace_id,
                        'contact_id' => $contact?->id ?? $contactId,
                        'email' => $contact?->email ?: '(missing)',
                        'status' => 'failed',
                        'error' => 'skipped: empty or missing recipient',
                    ]);
                    continue;
                }

                if (isset($attemptedContactIds[$contactId])) {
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
                    $preparedTemplate,
                );
            }
        } elseif ($this->emails) {
            $normalized = [];
            foreach ($this->emails as $email) {
                $email = strtolower(trim((string) $email));
                if ($email !== '') {
                    $normalized[] = $email;
                }
            }
            $attemptedEmails = $this->attemptedEmails($blast, $normalized);

            foreach ($normalized as $email) {
                if (isset($attemptedEmails[$email])) {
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
                    $preparedTemplate,
                );
            }
        }

        $this->refreshBlastCounts($blast);
        $this->maybeFinalizeWhenComplete($blast);

        CampaignSendGuard::refreshPaygMeter($workspace);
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

    /**
     * Safety net when Bus batch finally callbacks fail to run: mark blast sent
     * once every recipient attempt is terminal and counts cover the audience.
     */
    private function maybeFinalizeWhenComplete(Sendable $blast): void
    {
        $blast = $blast->fresh() ?? $blast;
        if ($blast->status !== 'sending') {
            return;
        }

        $total = (int) $blast->total_recipients;
        if ($total <= 0) {
            return;
        }

        $sent = (int) $blast->sent_count;
        $failed = (int) $blast->failed_count;
        if (($sent + $failed) < $total) {
            return;
        }

        $queued = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->where('status', 'queued')
            ->exists();

        if ($queued) {
            return;
        }

        if ($sent > 0) {
            $blast->update([
                'status'         => 'sent',
                'sent_at'        => $blast->sent_at ?? SendBlast::lastEmailSentAt($blast) ?? now(),
                'sent_count'     => $sent,
                'failed_count'   => $failed,
                'failure_reason' => $failed > 0
                    ? "Completed with {$failed} failed recipient(s)."
                    : null,
            ]);
        } else {
            $blast->update([
                'status'         => 'failed',
                'sent_at'        => null,
                'sent_count'     => 0,
                'failed_count'   => $failed,
                'failure_reason' => SendBlast::zeroDeliveryReason($blast),
            ]);
        }

        Log::info('Blast finalized from chunk safety net', [
            'type' => $blast->getMorphClass(),
            'id'   => $blast->getKey(),
            'sent' => $sent,
            'failed' => $failed,
            'status' => $blast->fresh()?->status,
        ]);
    }

    /**
     * @param  list<int>  $contactIds
     * @return array<int, true>
     */
    private function attemptedContactIds(Sendable $blast, array $contactIds): array
    {
        if ($contactIds === []) {
            return [];
        }

        $ids = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->whereIn('status', ['sent', 'queued', 'bounced', 'complained'])
            ->whereIn('contact_id', $contactIds)
            ->pluck('contact_id')
            ->all();

        $map = [];
        foreach ($ids as $id) {
            if ($id !== null) {
                $map[(int) $id] = true;
            }
        }

        return $map;
    }

    /**
     * @param  list<string>  $emails
     * @return array<string, true>
     */
    private function attemptedEmails(Sendable $blast, array $emails): array
    {
        if ($emails === []) {
            return [];
        }

        $found = EmailSend::query()
            ->where('sendable_type', $blast->getMorphClass())
            ->where('sendable_id', $blast->getKey())
            ->whereIn('status', ['sent', 'queued', 'bounced', 'complained'])
            ->whereIn('email', $emails)
            ->pluck('email')
            ->all();

        $map = [];
        foreach ($found as $email) {
            $map[strtolower(trim((string) $email))] = true;
        }

        return $map;
    }

    private function deliver(
        Sendable $blast,
        Contact $contact,
        string $email,
        ?int $contactId,
        ?string $configSet,
        SesSendPacer $pacer,
        array $logCtx,
        string $preparedTemplate,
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

            $html    = CampaignMail::renderForContact($blast, $contact, $preparedTemplate);
            $subject = CampaignMail::personalizedSubject($blast, $contact, $abVariant);
            $plain   = EmailHtml::plainTextSnippet($html);

            $sentMessage = Mail::html($html, function ($message) use ($blast, $contact, $email, $subject, $plain, $configSet) {
                $message->to($email)
                    ->subject($subject)
                    ->from($blast->from_email, $blast->from_name);

                if (!empty($blast->reply_to)) {
                    $message->replyTo($blast->reply_to);
                }

                if ($configSet) {
                    $message->getHeaders()->addTextHeader('X-SES-CONFIGURATION-SET', $configSet);
                }

                OneClickUnsubscribe::applyToMessage(
                    $message,
                    OneClickUnsubscribe::urlForSendable($blast, $contact),
                    $blast->from_email,
                );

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
        if (!$blast instanceof Campaign) {
            return null;
        }

        return $blast->abVariantForEmail($email);
    }
}
