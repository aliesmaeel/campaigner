<?php

namespace App\Services;

use App\Jobs\ProcessWorkflowStep;
use App\Models\Contact;
use App\Models\Workflow;
use App\Models\WorkflowEnrollment;
use Illuminate\Support\Facades\Log;

class WorkflowTriggerService
{
    /**
     * @param  array<string, mixed>  $context
     */
    public function dispatch(
        int $workspaceId,
        string $triggerType,
        int $contactId,
        array $context = [],
        ?int $suppressWorkflowId = null,
    ): void {
        $contact = Contact::query()
            ->where('workspace_id', $workspaceId)
            ->whereKey($contactId)
            ->first();

        if (! $contact || ! $contact->is_active || $contact->unsubscribed_at) {
            return;
        }

        $workflows = Workflow::query()
            ->where('workspace_id', $workspaceId)
            ->where('status', Workflow::STATUS_ACTIVE)
            ->where('trigger_type', $triggerType)
            ->with(['steps' => fn ($q) => $q->where('is_active', true)->orderBy('position')])
            ->get();

        foreach ($workflows as $workflow) {
            if ($suppressWorkflowId !== null && (int) $workflow->id === $suppressWorkflowId) {
                continue;
            }

            if (! $this->matchesTrigger($workflow, $context)) {
                continue;
            }

            $this->enroll($workflow, $contact, $context);
        }
    }

    /**
     * @param  array<string, mixed>  $context
     */
    public function matchesTrigger(Workflow $workflow, array $context): bool
    {
        $config = $workflow->trigger_config ?? [];

        return match ($workflow->trigger_type) {
            Workflow::TRIGGER_TAG_ADDED => isset($config['tag_id'])
                && (int) $config['tag_id'] === (int) ($context['tag_id'] ?? 0),

            Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT => isset($config['campaign_id'], $config['event'])
                && (int) $config['campaign_id'] === (int) ($context['campaign_id'] ?? 0)
                && (string) $config['event'] === (string) ($context['event'] ?? ''),

            Workflow::TRIGGER_FORM_SUBMISSION => ! isset($config['form_type'])
                || $config['form_type'] === null
                || $config['form_type'] === ''
                || (string) $config['form_type'] === (string) ($context['form_type'] ?? ''),

            default => false,
        };
    }

    /**
     * @param  array<string, mixed>  $context
     */
    public function enroll(Workflow $workflow, Contact $contact, array $context = []): ?WorkflowEnrollment
    {
        $activeSteps = $workflow->steps->where('is_active', true)->values();
        if ($activeSteps->isEmpty()) {
            $workflow->load(['steps' => fn ($q) => $q->where('is_active', true)->orderBy('position')]);
            $activeSteps = $workflow->steps->where('is_active', true)->values();
        }

        if ($activeSteps->isEmpty()) {
            return null;
        }

        WorkflowEnrollment::query()
            ->where('workflow_id', $workflow->id)
            ->where('contact_id', $contact->id)
            ->where('status', WorkflowEnrollment::STATUS_ACTIVE)
            ->update([
                'status' => WorkflowEnrollment::STATUS_CANCELLED,
                'completed_at' => now(),
            ]);

        $first = $activeSteps->sortBy('position')->first();
        $firstPosition = (int) $first->position;

        $enrollment = WorkflowEnrollment::create([
            'workspace_id' => $workflow->workspace_id,
            'workflow_id' => $workflow->id,
            'contact_id' => $contact->id,
            'trigger_context' => $context,
            'next_step_position' => $firstPosition,
            'status' => WorkflowEnrollment::STATUS_ACTIVE,
            'enrolled_at' => now(),
        ]);

        Log::info('Workflow enrolled', [
            'workflow_id' => $workflow->id,
            'enrollment_id' => $enrollment->id,
            'contact_id' => $contact->id,
            'trigger' => $workflow->trigger_type,
        ]);

        // First step runs immediately; delay steps schedule their *next* wait themselves.
        ProcessWorkflowStep::schedule($enrollment->id, $firstPosition, 0);

        return $enrollment;
    }
}
