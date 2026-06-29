<?php

namespace App\Jobs;

use App\Contracts\Sendable;
use App\Mail\CampaignMail;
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

        if (WorkspaceSending::fromEmailError($workspace, $blast->from_email)) {
            Log::warning('Blast send aborted: from_email does not match verified domain', $logCtx);
            $blast->update(['status' => 'draft']);
            return;
        }

        try {
            $blast->update(['status' => 'sending']);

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
                $configSet = $workspace?->owner?->ses_configuration_set;

                foreach ($contacts as $contact) {
                    $log = EmailSend::create([
                        'sendable_type' => $blast->getMorphClass(),
                        'sendable_id'   => $blast->getKey(),
                        'workspace_id'  => $blast->workspace_id,
                        'contact_id'    => $contact->id,
                        'email'         => $contact->email,
                        'status'        => 'queued',
                    ]);

                    try {
                        $html    = CampaignMail::renderForContact($blast, $contact);
                        $subject = CampaignMail::personalizedSubject($blast, $contact);
                        $plain   = EmailHtml::plainTextSnippet($html);

                        $sentMessage = Mail::html($html, function ($message) use ($blast, $contact, $subject, $plain, $configSet) {
                            $message->to($contact->email)
                                ->subject($subject)
                                ->from($blast->from_email, $blast->from_name);

                            if (!empty($blast->reply_to)) {
                                $message->replyTo($blast->reply_to);
                            }

                            if ($configSet) {
                                $message->getHeaders()->addTextHeader('X-SES-CONFIGURATION-SET', $configSet);
                            }

                            // Inbox preview line only — never the raw HTML source (fixes Gmail "label" text).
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
                        $sent++;
                    } catch (\Throwable $e) {
                        $log->update([
                            'status' => 'failed',
                            'error'  => substr($e->getMessage(), 0, 500),
                        ]);
                        $failed++;
                        Log::error('Blast send failed for contact', $logCtx + [
                            'email' => $contact->email,
                            'error' => $e->getMessage(),
                        ]);
                    }
                }

                $blast->update(['sent_count' => $sent, 'failed_count' => $failed]);
            });

            $blast->update([
                'status'       => 'sent',
                'sent_at'      => now(),
                'sent_count'   => $sent,
                'failed_count' => $failed,
            ]);
        } catch (\Throwable $e) {
            $blast->update(['status' => 'draft']);
            Log::error('Blast send failed', $logCtx + ['error' => $e->getMessage()]);
            throw $e;
        }
    }
}
