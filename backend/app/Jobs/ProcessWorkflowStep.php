<?php

namespace App\Jobs;

use App\Mail\FormTemplateMail;
use App\Models\EmailSend;
use App\Models\EmailTemplate;
use App\Models\WorkflowEnrollment;
use App\Models\WorkflowStep;
use App\Models\WorkflowStepLog;
use App\Services\ContactTaggingService;
use App\Support\AsyncOutcomeNotifier;
use App\Support\ContactIntakeGuard;
use App\Support\EmailHtml;
use App\Support\OneClickUnsubscribe;
use App\Support\PlanLimits;
use App\Support\SegmentRuleEvaluator;
use App\Support\SesMessageIds;
use App\Support\WorkspaceSending;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;

class ProcessWorkflowStep implements ShouldQueue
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

    public function handle(ContactTaggingService $tagging): void
    {
        $enrollment = WorkflowEnrollment::with([
            'contact',
            'workflow.steps',
            'workflow.workspace.owner',
        ])->find($this->enrollmentId);

        if (! $enrollment || $enrollment->status !== WorkflowEnrollment::STATUS_ACTIVE) {
            return;
        }

        if ((int) $enrollment->next_step_position !== $this->stepPosition) {
            return;
        }

        $workflow = $enrollment->workflow;
        if (! $workflow || ! $workflow->isActive()) {
            $enrollment->update([
                'status' => WorkflowEnrollment::STATUS_CANCELLED,
                'completed_at' => now(),
            ]);

            return;
        }

        $contact = $enrollment->contact;
        if (
            ! $contact
            || ! $contact->is_active
            || $contact->unsubscribed_at
            || ContactIntakeGuard::isSuppressed((string) $contact->email)
        ) {
            $enrollment->update([
                'status' => WorkflowEnrollment::STATUS_CANCELLED,
                'completed_at' => now(),
            ]);

            return;
        }

        $step = $workflow->steps
            ->where('is_active', true)
            ->firstWhere('position', $this->stepPosition);

        if (! $step) {
            $this->complete($enrollment, WorkflowEnrollment::STATUS_COMPLETED);

            return;
        }

        $config = $step->config ?? [];

        try {
            match ($step->type) {
                WorkflowStep::TYPE_DELAY => $this->runDelay($enrollment, $step, $config),
                WorkflowStep::TYPE_CONDITION => $this->runCondition($enrollment, $step, $config, $contact),
                WorkflowStep::TYPE_ACTION => $this->runAction($enrollment, $step, $config, $contact, $tagging),
                default => $this->logAndAdvance($enrollment, $step, 'skipped', ['reason' => 'unknown_type']),
            };
        } catch (\Throwable $e) {
            WorkflowStepLog::create([
                'workflow_enrollment_id' => $enrollment->id,
                'workflow_step_id' => $step->id,
                'status' => 'failed',
                'detail' => ['error' => substr($e->getMessage(), 0, 500)],
            ]);
            Log::error('Workflow step failed', [
                'enrollment_id' => $enrollment->id,
                'step_id' => $step->id,
                'error' => $e->getMessage(),
            ]);
            throw $e;
        }
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function runDelay(WorkflowEnrollment $enrollment, WorkflowStep $step, array $config): void
    {
        $delayDays = max(0, (int) ($config['delay_days'] ?? 0));

        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => 'ran',
            'detail' => ['delay_days' => $delayDays],
        ]);

        $this->advance($enrollment, $step->position, $delayDays);
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function runCondition(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $config,
        $contact,
    ): void {
        $rules = [
            'match' => $config['match'] ?? 'all',
            'conditions' => $config['conditions'] ?? [],
        ];

        $matches = SegmentRuleEvaluator::contactMatches($contact, $rules, (int) $enrollment->workspace_id);

        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => $matches ? 'ran' : 'skipped',
            'detail' => ['matched' => $matches],
        ]);

        if (! $matches) {
            $this->complete($enrollment, WorkflowEnrollment::STATUS_COMPLETED_SKIPPED);

            return;
        }

        $this->advance($enrollment, $step->position, 0);
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function runAction(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $config,
        $contact,
        ContactTaggingService $tagging,
    ): void {
        $action = (string) ($config['action'] ?? '');

        match ($action) {
            'send_email' => $this->actionSendEmail($enrollment, $step, $config, $contact),
            'add_tag' => $this->actionAddTag($enrollment, $step, $config, $contact, $tagging),
            'remove_tag' => $this->actionRemoveTag($enrollment, $step, $config, $contact, $tagging),
            default => $this->logAndAdvance($enrollment, $step, 'skipped', ['reason' => 'unknown_action', 'action' => $action]),
        };
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function actionSendEmail(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $config,
        $contact,
    ): void {
        $workflow = $enrollment->workflow;
        $workspace = $workflow->workspace;

        if (! WorkspaceSending::canSendCampaigns($workspace)) {
            $this->failAndCancelEnrollment($enrollment, $step, [
                'error' => 'SES not verified',
            ]);

            return;
        }

        $templateId = (int) ($config['email_template_id'] ?? 0);
        $template = EmailTemplate::query()
            ->where('workspace_id', $workspace->id)
            ->whereKey($templateId)
            ->first();

        if (! $template || ! $template->content_html) {
            $this->logAndAdvance($enrollment, $step, 'skipped', ['reason' => 'missing_template']);

            return;
        }

        $fromEmail = $workflow->from_email ?: $workspace->owner?->ses_sender_email;
        $fromName = $workflow->from_name ?: ($workspace->owner?->ses_sender_name ?: $workspace->name);

        if (! $fromEmail || WorkspaceSending::fromEmailError($workspace, $fromEmail)) {
            $this->failAndCancelEnrollment($enrollment, $step, [
                'error' => 'invalid from email',
                'from' => $fromEmail,
            ]);

            return;
        }

        $owner = $workspace->owner;
        if ($owner) {
            $limitBlock = PlanLimits::monthlyEmailLimitBlock($owner, 1);
            if ($limitBlock) {
                WorkflowStepLog::create([
                    'workflow_enrollment_id' => $enrollment->id,
                    'workflow_step_id' => $step->id,
                    'status' => 'failed',
                    'detail' => ['error' => 'plan_limit', 'block' => $limitBlock],
                ]);
                $enrollment->update([
                    'status' => WorkflowEnrollment::STATUS_CANCELLED,
                    'completed_at' => now(),
                ]);

                $wfName = e((string) ($workflow->name ?? 'Workflow'));
                $email = e((string) ($contact->email ?? ''));
                AsyncOutcomeNotifier::notifyWorkspaceOwner(
                    $workspace,
                    "Workflow paused by plan limit: {$workflow->name}",
                    "<p>Enrollment for <strong>{$email}</strong> in <strong>{$wfName}</strong> was cancelled because your email plan limit was reached.</p>"
                    . '<p>Upgrade or enable PAYG, then re-enroll contacts if needed.</p>',
                    'Open billing',
                    AsyncOutcomeNotifier::appUrl('billing'),
                );

                return;
            }
        }

        $html = FormTemplateMail::renderHtml($workspace, $contact, $template->content_html);
        $subject = FormTemplateMail::personalizedSubject(
            (string) ($config['subject'] ?? $template->name ?? 'Message'),
            $contact,
        );
        $plain = EmailHtml::plainTextSnippet($html);
        $configSet = $owner?->ses_configuration_set;
        $replyTo = $workflow->reply_to;

        $sentMessage = Mail::html($html, function ($message) use ($contact, $subject, $fromEmail, $fromName, $replyTo, $plain, $configSet) {
            $message->to($contact->email)
                ->subject($subject)
                ->from($fromEmail, $fromName);

            if (! empty($replyTo)) {
                $message->replyTo($replyTo);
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

        $sesMessageId = SesMessageIds::fromSentMessage($sentMessage);

        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => 'ran',
            'detail' => [
                'action' => 'send_email',
                'ses_message_id' => $sesMessageId,
            ],
        ]);

        // Meter workflow sends the same way as campaigns (PlanLimits / PAYG).
        EmailSend::create([
            'sendable_type' => $workflow->getMorphClass(),
            'sendable_id' => $workflow->id,
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'status' => 'sent',
            'ses_message_id' => $sesMessageId,
            'sent_at' => now(),
        ]);

        \App\Support\CampaignSendGuard::refreshPaygMeter($workspace);

        $this->advance($enrollment, $step->position, 0);
    }

    /**
     * @param  array<string, mixed>  $detail
     */
    private function failAndCancelEnrollment(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $detail,
    ): void {
        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => 'failed',
            'detail' => $detail,
        ]);
        $enrollment->update([
            'status' => WorkflowEnrollment::STATUS_CANCELLED,
            'completed_at' => now(),
        ]);
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function actionAddTag(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $config,
        $contact,
        ContactTaggingService $tagging,
    ): void {
        $tagId = (int) ($config['tag_id'] ?? 0);
        $new = $tagging->attach($contact, [$tagId], suppressWorkflowId: (int) $enrollment->workflow_id);

        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => 'ran',
            'detail' => ['action' => 'add_tag', 'tag_id' => $tagId, 'newly_attached' => $new],
        ]);

        $this->advance($enrollment, $step->position, 0);
    }

    /**
     * @param  array<string, mixed>  $config
     */
    private function actionRemoveTag(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        array $config,
        $contact,
        ContactTaggingService $tagging,
    ): void {
        $tagId = (int) ($config['tag_id'] ?? 0);
        $tagging->detach($contact, [$tagId]);

        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => 'ran',
            'detail' => ['action' => 'remove_tag', 'tag_id' => $tagId],
        ]);

        $this->advance($enrollment, $step->position, 0);
    }

    /**
     * @param  array<string, mixed>  $detail
     */
    private function logAndAdvance(
        WorkflowEnrollment $enrollment,
        WorkflowStep $step,
        string $status,
        array $detail,
    ): void {
        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'workflow_step_id' => $step->id,
            'status' => $status,
            'detail' => $detail,
        ]);
        $this->advance($enrollment, $step->position, 0);
    }

    private function advance(WorkflowEnrollment $enrollment, int $currentPosition, int $delayBeforeNext): void
    {
        $enrollment->loadMissing('workflow.steps');
        $activeSteps = $enrollment->workflow->steps
            ->where('is_active', true)
            ->sortBy('position')
            ->values();

        $next = $activeSteps->first(fn (WorkflowStep $s) => (int) $s->position > $currentPosition);

        if (! $next) {
            $this->complete($enrollment, WorkflowEnrollment::STATUS_COMPLETED);

            return;
        }

        $enrollment->update(['next_step_position' => $next->position]);
        self::schedule($enrollment->id, (int) $next->position, $delayBeforeNext);
    }

    private function complete(WorkflowEnrollment $enrollment, string $status): void
    {
        $enrollment->update([
            'status' => $status,
            'completed_at' => now(),
        ]);
    }
}
