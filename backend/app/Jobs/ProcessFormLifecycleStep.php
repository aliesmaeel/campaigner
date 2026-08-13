<?php

namespace App\Jobs;

use App\Mail\FormTemplateMail;
use App\Models\FormLifecycleEnrollment;
use App\Models\FormLifecycleSend;
use App\Models\FormLifecycleStep;
use App\Support\ContactIntakeGuard;
use App\Support\EmailHtml;
use App\Support\OneClickUnsubscribe;
use App\Support\PlanLimits;
use App\Support\SesMessageIds;
use App\Support\WorkspaceSending;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class ProcessFormLifecycleStep implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(
        public int $enrollmentId,
        public int $stepPosition,
    ) {}

    public static function schedule(int $enrollmentId, int $stepPosition, int $delayDays): void
    {
        if ($delayDays > 0) {
            self::dispatch($enrollmentId, $stepPosition)->delay(now()->addDays($delayDays));
        } else {
            self::dispatchSync($enrollmentId, $stepPosition);
        }
    }

    public function handle(): void
    {
        $enrollment = FormLifecycleEnrollment::with([
            'contact',
            'apiKey.lifecycleSteps.emailTemplate',
            'apiKey.workspace.owner',
        ])->find($this->enrollmentId);

        if (! $enrollment || $enrollment->status !== 'active') {
            return;
        }

        if ($enrollment->next_step_position !== $this->stepPosition) {
            return;
        }

        $contact = $enrollment->contact;
        if (
            ! $contact
            || ! $contact->is_active
            || $contact->unsubscribed_at
            || ContactIntakeGuard::isSuppressed((string) $contact->email)
        ) {
            $enrollment->update(['status' => 'cancelled', 'completed_at' => now()]);

            return;
        }

        $apiKey = $enrollment->apiKey;
        $workspace = $apiKey->workspace;

        $step = $apiKey->lifecycleSteps
            ->where('is_active', true)
            ->firstWhere('position', $this->stepPosition);

        if (! $step || ! $step->email_template_id) {
            $this->advanceOrComplete($enrollment, $apiKey, $this->stepPosition);

            return;
        }

        $template = $step->emailTemplate;
        if (! $template || ! $template->content_html) {
            $this->advanceOrComplete($enrollment, $apiKey, $this->stepPosition);

            return;
        }

        if (! WorkspaceSending::canSendCampaigns($workspace)) {
            $this->failAndCancelLifecycle($enrollment, $step, $contact, 'SES not verified');

            return;
        }

        $fromEmail = $apiKey->lifecycle_from_email;
        $fromName = $apiKey->lifecycle_from_name ?: $workspace->name;

        if (! $fromEmail || WorkspaceSending::fromEmailError($workspace, $fromEmail)) {
            $this->failAndCancelLifecycle(
                $enrollment,
                $step,
                $contact,
                'Invalid from email: '.($fromEmail ?: '(empty)'),
            );

            return;
        }

        $owner = $workspace->owner;
        if ($owner) {
            $limitBlock = PlanLimits::monthlyEmailLimitBlock($owner, 1);
            if ($limitBlock) {
                $reason = $limitBlock['reason'] ?? 'monthly_limit';
                $error = match ($reason) {
                    'payg_spend_cap' => "PAYG spend cap reached ({$limitBlock['used']}/{$limitBlock['limit']} on {$limitBlock['plan_name']} plan).",
                    'payg_billing_hold' => "PAYG billing hold — overage sends blocked until invoice is resolved.",
                    default => "Monthly email limit reached ({$limitBlock['used']}/{$limitBlock['limit']} on {$limitBlock['plan_name']} plan).",
                };

                FormLifecycleSend::create([
                    'form_lifecycle_enrollment_id' => $enrollment->id,
                    'form_lifecycle_step_id' => $step->id,
                    'contact_id' => $contact->id,
                    'email' => $contact->email,
                    'status' => 'failed',
                    'error' => $error,
                    'scheduled_for' => now(),
                ]);

                $enrollment->update([
                    'status' => 'cancelled',
                    'completed_at' => now(),
                ]);

                Log::warning('Form lifecycle send blocked: plan email limit', [
                    'enrollment' => $enrollment->id,
                    'workspace_id' => $workspace->id,
                    'reason' => $reason,
                    'used' => $limitBlock['used'],
                    'limit' => $limitBlock['limit'],
                ]);

                return;
            }
        }

        $sendLog = FormLifecycleSend::create([
            'form_lifecycle_enrollment_id' => $enrollment->id,
            'form_lifecycle_step_id' => $step->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'status' => 'queued',
            'scheduled_for' => now(),
        ]);

        try {
            $html = FormTemplateMail::renderHtml($workspace, $contact, $template->content_html);
            $subject = FormTemplateMail::personalizedSubject($step->subject, $contact);
            $plain = EmailHtml::plainTextSnippet($html);
            $configSet = $workspace->owner?->ses_configuration_set;

            $sentMessage = Mail::html($html, function ($message) use ($contact, $subject, $fromEmail, $fromName, $apiKey, $plain, $configSet) {
                $message->to($contact->email)
                    ->subject($subject)
                    ->from($fromEmail, $fromName);

                if (! empty($apiKey->lifecycle_reply_to)) {
                    $message->replyTo($apiKey->lifecycle_reply_to);
                }

                if ($configSet) {
                    $message->getHeaders()->addTextHeader('X-SES-CONFIGURATION-SET', $configSet);
                }

                OneClickUnsubscribe::applyToMessage(
                    $message,
                    OneClickUnsubscribe::urlForContact($contact),
                    $fromEmail,
                );

                if ($plain !== '') {
                    $message->getSymfonyMessage()->text($plain);
                }
            });

            $sendLog->update([
                'status' => 'sent',
                'ses_message_id' => SesMessageIds::fromSentMessage($sentMessage),
                'sent_at' => now(),
            ]);

            \App\Support\CampaignSendGuard::refreshPaygMeter($workspace);
        } catch (\Throwable $e) {
            $sendLog->update([
                'status' => 'failed',
                'error' => substr($e->getMessage(), 0, 500),
            ]);
            Log::error('Form lifecycle send failed', [
                'enrollment' => $enrollment->id,
                'step' => $step->id,
                'error' => $e->getMessage(),
            ]);

            throw $e;
        }

        $this->advanceOrComplete($enrollment, $apiKey, $this->stepPosition);
    }

    private function failAndCancelLifecycle(
        FormLifecycleEnrollment $enrollment,
        FormLifecycleStep $step,
        $contact,
        string $error,
    ): void {
        FormLifecycleSend::create([
            'form_lifecycle_enrollment_id' => $enrollment->id,
            'form_lifecycle_step_id' => $step->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'status' => 'failed',
            'error' => $error,
            'scheduled_for' => now(),
        ]);

        $enrollment->update([
            'status' => 'cancelled',
            'completed_at' => now(),
        ]);

        Log::warning('Form lifecycle enrollment cancelled', [
            'enrollment' => $enrollment->id,
            'error' => $error,
        ]);
    }

    private function advanceOrComplete(
        FormLifecycleEnrollment $enrollment,
        $apiKey,
        int $currentPosition,
    ): void {
        $activeSteps = $apiKey->lifecycleSteps->where('is_active', true)->sortBy('position')->values();
        $nextPosition = $currentPosition + 1;
        $nextStep = $activeSteps->firstWhere('position', $nextPosition);

        if (! $nextStep) {
            $enrollment->update([
                'status' => 'completed',
                'completed_at' => now(),
                'next_step_position' => $nextPosition,
            ]);

            return;
        }

        $enrollment->update(['next_step_position' => $nextPosition]);

        $delayDays = (int) $nextStep->delay_days;
        ProcessFormLifecycleStep::schedule($enrollment->id, $nextPosition, $delayDays);
    }
}
