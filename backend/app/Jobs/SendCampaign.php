<?php

namespace App\Jobs;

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

class SendCampaign implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;
    public int $tries   = 1;

    public function __construct(public Campaign $campaign) {}

    public function handle(): void
    {
        $campaign = $this->campaign;
        $workspace = $campaign->workspace?->loadMissing('owner');

        if (!$workspace || !WorkspaceSending::canSendCampaigns($workspace)) {
            Log::warning('Campaign send aborted: sending domain not verified', [
                'campaign' => $campaign->id,
            ]);
            $campaign->update(['status' => 'draft']);
            return;
        }

        if (WorkspaceSending::fromEmailError($workspace, $campaign->from_email)) {
            Log::warning('Campaign send aborted: from_email does not match verified domain', [
                'campaign' => $campaign->id,
            ]);
            $campaign->update(['status' => 'draft']);
            return;
        }

        try {
            $campaign->update(['status' => 'sending']);

            $query = CampaignAudience::query($campaign);

            $total = $query->count();
            $campaign->update(['total_recipients' => $total]);

            if ($total === 0) {
                $campaign->update(['status' => 'draft']);
                Log::warning('Campaign send skipped: no eligible recipients', [
                    'campaign' => $campaign->id,
                ]);
                return;
            }

            $sent   = 0;
            $failed = 0;

            $query->chunk(200, function ($contacts) use ($campaign, $workspace, &$sent, &$failed) {
                $configSet = $workspace?->owner?->ses_configuration_set;

                foreach ($contacts as $contact) {
                    $log = EmailSend::create([
                        'campaign_id' => $campaign->id,
                        'contact_id'  => $contact->id,
                        'email'       => $contact->email,
                        'status'      => 'queued',
                    ]);

                    try {
                        $html    = CampaignMail::renderForContact($campaign, $contact);
                        $subject = CampaignMail::personalizedSubject($campaign, $contact);
                        $plain   = EmailHtml::plainTextSnippet($html);

                        $sentMessage = Mail::html($html, function ($message) use ($campaign, $contact, $subject, $plain, $configSet) {
                            $message->to($contact->email)
                                ->subject($subject)
                                ->from($campaign->from_email, $campaign->from_name);

                            if (!empty($campaign->reply_to)) {
                                $message->replyTo($campaign->reply_to);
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
                        Log::error('Campaign send failed for contact', [
                            'campaign' => $campaign->id,
                            'email'    => $contact->email,
                            'error'    => $e->getMessage(),
                        ]);
                    }
                }

                $campaign->update(['sent_count' => $sent, 'failed_count' => $failed]);
            });

            $campaign->update([
                'status'       => 'sent',
                'sent_at'      => now(),
                'sent_count'   => $sent,
                'failed_count' => $failed,
            ]);
        } catch (\Throwable $e) {
            $campaign->update(['status' => 'draft']);
            Log::error('Campaign send failed', ['campaign' => $campaign->id, 'error' => $e->getMessage()]);
            throw $e;
        }
    }
}
