<?php

namespace Tests\Feature;

use App\Models\Campaign;
use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Models\Workflow;
use App\Models\WorkflowEnrollment;
use App\Models\WorkflowStep;
use App\Models\WorkflowStepLog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PhaseCObservabilityTest extends TestCase
{
    use RefreshDatabase;

    public function test_campaign_failed_recipients_list_and_export(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Report Campaign',
            'subject' => 'Hello',
            'from_name' => 'Test',
            'from_email' => 'news@example.com',
            'content_html' => '<p>Hi</p>',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
            'total_recipients' => 2,
            'sent_count' => 1,
            'failed_count' => 1,
            'sent_at' => now(),
        ]);

        EmailSend::create([
            'sendable_type' => $campaign->getMorphClass(),
            'sendable_id' => $campaign->id,
            'workspace_id' => $workspace->id,
            'email' => 'ok@example.com',
            'status' => 'sent',
            'sent_at' => now(),
        ]);
        EmailSend::create([
            'sendable_type' => $campaign->getMorphClass(),
            'sendable_id' => $campaign->id,
            'workspace_id' => $workspace->id,
            'email' => 'bad@example.com',
            'status' => 'failed',
            'error' => 'SES rejected',
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/delivery-problems?type=failed")
            ->assertOk()
            ->assertJsonPath('total', 1)
            ->assertJsonPath('data.0.email', 'bad@example.com');

        $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/engagement/export?type=failed")
            ->assertOk()
            ->assertHeader('content-type', 'text/csv; charset=UTF-8');
    }

    public function test_workflow_enrollments_include_last_error(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace, ['email' => 'flow@example.com']);

        $workflow = Workflow::create([
            'workspace_id' => $workspace->id,
            'name' => 'Welcome',
            'status' => Workflow::STATUS_ACTIVE,
            'trigger_type' => Workflow::TRIGGER_TAG_ADDED,
            'trigger_config' => ['tag_id' => 1],
        ]);
        WorkflowStep::create([
            'workflow_id' => $workflow->id,
            'position' => 1,
            'type' => WorkflowStep::TYPE_ACTION,
            'config' => ['action' => 'send_email', 'email_template_id' => 1, 'subject' => 'Hi'],
            'is_active' => true,
        ]);

        $enrollment = WorkflowEnrollment::create([
            'workspace_id' => $workspace->id,
            'workflow_id' => $workflow->id,
            'contact_id' => $contact->id,
            'status' => WorkflowEnrollment::STATUS_CANCELLED,
            'next_step_position' => 1,
            'enrolled_at' => now(),
            'completed_at' => now(),
        ]);
        WorkflowStepLog::create([
            'workflow_enrollment_id' => $enrollment->id,
            'status' => 'failed',
            'detail' => ['error' => 'plan_limit'],
        ]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/workflows/{$workflow->id}/enrollments")
            ->assertOk()
            ->assertJsonPath('0.contact.email', 'flow@example.com')
            ->assertJsonPath('0.last_error', 'plan_limit');
    }

    public function test_list_hygiene_endpoint_returns_counts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $this->makeContact($workspace, ['email' => 'alive@example.com', 'is_active' => true]);
        $this->makeContact($workspace, ['email' => 'dead@example.com', 'is_active' => false]);
        EmailSuppression::suppress('dead@example.com', 'hard_bounce');

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/list-hygiene")
            ->assertOk()
            ->assertJsonPath('inactive_contacts', 1)
            ->assertJsonPath('suppressed_contacts', 1);
    }
}
