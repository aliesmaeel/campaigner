<?php

namespace App\Services;

use App\Jobs\ProcessFormLifecycleStep;
use App\Models\Contact;
use App\Models\FormLifecycleEnrollment;
use App\Models\FormSubmission;
use App\Models\WorkspaceApiKey;

class FormLifecycleService
{
    public function __construct(
        private ContactTaggingService $tagging,
    ) {}

    public function handleFormSubmission(
        Contact $contact,
        WorkspaceApiKey $apiKey,
        FormSubmission $submission,
    ): void {
        $apiKey->loadMissing(['lifecycleSteps.emailTemplate']);

        $this->applySubmissionTags($contact, $apiKey);

        $activeSteps = $apiKey->lifecycleSteps->where('is_active', true)->values();
        if ($activeSteps->isEmpty()) {
            return;
        }

        FormLifecycleEnrollment::where('workspace_api_key_id', $apiKey->id)
            ->where('contact_id', $contact->id)
            ->where('status', 'active')
            ->update([
                'status' => 'cancelled',
                'completed_at' => now(),
            ]);

        $enrollment = FormLifecycleEnrollment::create([
            'workspace_id' => $apiKey->workspace_id,
            'workspace_api_key_id' => $apiKey->id,
            'contact_id' => $contact->id,
            'form_submission_id' => $submission->id,
            'next_step_position' => 1,
            'status' => 'active',
            'enrolled_at' => now(),
        ]);

        $firstStep = $activeSteps->firstWhere('position', 1) ?? $activeSteps->first();
        if (! $firstStep) {
            return;
        }

        $delayDays = (int) $firstStep->delay_days;
        ProcessFormLifecycleStep::schedule($enrollment->id, $firstStep->position, $delayDays);
    }

    private function applySubmissionTags(Contact $contact, WorkspaceApiKey $apiKey): void
    {
        $tagIds = array_filter($apiKey->submission_tag_ids ?? []);
        if ($tagIds === []) {
            return;
        }

        $validTagIds = $apiKey->workspace->contactTags()
            ->whereIn('id', $tagIds)
            ->pluck('id')
            ->all();

        if ($validTagIds !== []) {
            $this->tagging->attach($contact, $validTagIds);
        }
    }
}
