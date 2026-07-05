<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Mail\CampaignMail;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Support\CampaignAudience;
use App\Support\EmailHtml;
use App\Support\SesMessageIds;
use App\Support\WorkspaceSending;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class SendBlast implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;
    public int $tries   = 1;

    public function __construct(public Sendable $blast) {}

    public function handle(): void
    {
        $blast = $this->blast;
        $workspace = $blast->workspace?->loadMissing('owner');

        $logCtx = ['type' => $blast->getMorphClass(), 'id' => $blast->getKey()];

        if (!$workspace || !WorkspaceSending::canSendCampaigns($workspace)) {
            Log::warning('Blast send aborted: sending domain not verified', $logCtx);
            $blast->update(['status' => 'draft']);
            return;
        }

        if (\App\Support\Demo::isDemoWorkspace($workspace)) {
            Log::warning('Blast send aborted: demo workspace', $logCtx);
            $blast->update(['status' => 'draft']);
            return;
        }

        if (WorkspaceSending::fromEmailError($workspace, $blast->from_email)) {
            Log::warning('Blast send aborted: from_email does not match verified domain', $logCtx);
            $blast->update(['status' => 'draft']);
            return;
        }

        try {
            $blast->update(['status' => 'sending']);

            if (CampaignAudience::isEmailAudience($blast)) {
                $this->sendToEmails($blast, $workspace, $logCtx);
            } else {
                $this->sendToContacts($blast, $workspace, $logCtx);
            }
        } catch (\Throwable $e) {
            $blast->update(['status' => 'draft']);
            Log::error('Blast send failed', $logCtx + ['error' => $e->getMessage()]);
            throw $e;
        }
    }

    private function sendToContacts(Sendable $blast, $workspace, array $logCtx): void
    {
        $query = CampaignAudience::query($blast);

        $total = $query->count();
        $blast->update(['total_recipients' => $total]);

        if ($total === 0) {
            $blast->update(['status' => 'draft']);
            Log::warning('Blast send skipped: no eligible recipients', $logCtx);
            return;
        }

        $sent   = 0;
        $failed = 0;

        $query->chunk(200, function ($contacts) use ($blast, $workspace, $logCtx, &$sent, &$failed) {
            foreach ($contacts as $contact) {
                [$ok] = $this->deliverToRecipient($blast, $workspace, $contact, $contact->email, $contact->id, $logCtx);
                if ($ok) {
                    $sent++;
                } else {
                    $failed++;
                }
            }

            $blast->update(['sent_count' => $sent, 'failed_count' => $failed]);
        });

        $blast->update([
            'status'       => $sent > 0 ? 'sent' : 'draft',
            'sent_at'      => $sent > 0 ? now() : null,
            'sent_count'   => $sent,
            'failed_count' => $failed,
        ]);
    }

    private function sendToEmails(Sendable $blast, $workspace, array $logCtx): void
    {
        $emails = CampaignAudience::emails($blast);
        $total  = count($emails);
        $blast->update(['total_recipients' => $total]);

        if ($total === 0) {
            $blast->update(['status' => 'draft']);
            Log::warning('Blast send skipped: no eligible recipients', $logCtx);
            return;
        }

        $sent   = 0;
        $failed = 0;

        foreach ($emails as $email) {
            $contact = new Contact([
                'workspace_id' => $blast->workspace_id,
                'email'        => $email,
            ]);
            $contact->id = null;

            [$ok] = $this->deliverToRecipient($blast, $workspace, $contact, $email, null, $logCtx);
            if ($ok) {
                $sent++;
            } else {
                $failed++;
            }

            $blast->update(['sent_count' => $sent, 'failed_count' => $failed]);
        }

        $blast->update([
            'status'       => $sent > 0 ? 'sent' : 'draft',
            'sent_at'      => $sent > 0 ? now() : null,
            'sent_count'   => $sent,
            'failed_count' => $failed,
        ]);
    }

    /**
     * @return array{0: bool}
     */
    private function deliverToRecipient(
        Sendable $blast,
        $workspace,
        Contact $contact,
        string $email,
        ?int $contactId,
        array $logCtx,
    ): array {
        $configSet = $workspace?->owner?->ses_configuration_set;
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

            return [true];
        } catch (\Throwable $e) {
            $log->update([
                'status' => 'failed',
                'error'  => substr($e->getMessage(), 0, 500),
            ]);
            Log::error('Blast send failed for recipient', $logCtx + [
                'email' => $email,
                'error' => $e->getMessage(),
            ]);

            return [false];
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
