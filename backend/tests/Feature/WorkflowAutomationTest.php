<?php

namespace Tests\Feature;

use App\Jobs\ProcessWorkflowStep;
use App\Models\Campaign;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\User;
use App\Models\Workflow;
use App\Models\WorkflowEnrollment;
use App\Models\WorkflowStep;
use App\Models\Workspace;
use App\Services\ContactTaggingService;
use App\Services\WorkflowTriggerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Tests\TestCase;

class WorkflowAutomationTest extends TestCase
{
    use RefreshDatabase;

    /**
     * @return array{user: User, workspace: Workspace, contact: Contact, tag: ContactTag}
     */
    private function seedBase(): array
    {
        $user = User::factory()->create();
        $workspace = Workspace::create([
            'name' => 'WF WS',
            'slug' => 'wf-ws-'.uniqid(),
            'owner_id' => $user->id,
        ]);
        $contact = Contact::create([
            'workspace_id' => $workspace->id,
            'email' => 'flow@example.com',
            'is_active' => true,
            'subscribed_at' => now(),
        ]);
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111827',
        ]);

        return compact('user', 'workspace', 'contact', 'tag');
    }

    private function makeTagWorkflow(Workspace $workspace, ContactTag $tag, array $steps): Workflow
    {
        $workflow = Workflow::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP flow',
            'status' => Workflow::STATUS_ACTIVE,
            'trigger_type' => Workflow::TRIGGER_TAG_ADDED,
            'trigger_config' => ['tag_id' => $tag->id],
        ]);

        foreach (array_values($steps) as $i => $step) {
            WorkflowStep::create([
                'workflow_id' => $workflow->id,
                'position' => $i + 1,
                'type' => $step['type'],
                'config' => $step['config'],
                'is_active' => true,
            ]);
        }

        return $workflow->fresh(['steps']);
    }

    public function test_tag_added_enrolls_and_runs_add_tag_without_loop(): void
    {
        ['workspace' => $workspace, 'contact' => $contact, 'tag' => $tag] = $this->seedBase();
        $other = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Welcomed',
            'color' => '#222',
        ]);

        $workflow = $this->makeTagWorkflow($workspace, $tag, [
            [
                'type' => WorkflowStep::TYPE_ACTION,
                'config' => ['action' => 'add_tag', 'tag_id' => $other->id],
            ],
        ]);

        // Attach VIP — should enroll once and add Welcomed without re-firing this workflow.
        app(ContactTaggingService::class)->attach($contact, [(int) $tag->id]);

        $this->assertSame(1, WorkflowEnrollment::where('workflow_id', $workflow->id)->count());
        $enrollment = WorkflowEnrollment::where('workflow_id', $workflow->id)->first();
        $this->assertSame(WorkflowEnrollment::STATUS_COMPLETED, $enrollment->status);
        $this->assertTrue($contact->fresh()->tags()->where('contact_tags.id', $other->id)->exists());
    }

    public function test_retrigger_cancels_prior_active_enrollment(): void
    {
        Bus::fake([ProcessWorkflowStep::class]);

        ['workspace' => $workspace, 'contact' => $contact, 'tag' => $tag] = $this->seedBase();

        $workflow = $this->makeTagWorkflow($workspace, $tag, [
            [
                'type' => WorkflowStep::TYPE_DELAY,
                'config' => ['delay_days' => 3],
            ],
            [
                'type' => WorkflowStep::TYPE_ACTION,
                'config' => ['action' => 'add_tag', 'tag_id' => $tag->id],
            ],
        ]);

        // Manually enroll without running job (Bus faked after first schedule call still records).
        $first = WorkflowEnrollment::create([
            'workspace_id' => $workspace->id,
            'workflow_id' => $workflow->id,
            'contact_id' => $contact->id,
            'trigger_context' => ['tag_id' => $tag->id],
            'next_step_position' => 1,
            'status' => WorkflowEnrollment::STATUS_ACTIVE,
            'enrolled_at' => now(),
        ]);

        app(WorkflowTriggerService::class)->enroll($workflow, $contact, ['tag_id' => $tag->id]);

        $this->assertSame(
            WorkflowEnrollment::STATUS_CANCELLED,
            $first->fresh()->status,
        );
        $this->assertSame(
            1,
            WorkflowEnrollment::where('workflow_id', $workflow->id)
                ->where('status', WorkflowEnrollment::STATUS_ACTIVE)
                ->count(),
        );
    }

    public function test_condition_fail_completes_skipped(): void
    {
        ['workspace' => $workspace, 'contact' => $contact, 'tag' => $tag] = $this->seedBase();
        $missing = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Missing',
            'color' => '#333',
        ]);

        $workflow = $this->makeTagWorkflow($workspace, $tag, [
            [
                'type' => WorkflowStep::TYPE_CONDITION,
                'config' => [
                    'match' => 'all',
                    'conditions' => [
                        [
                            'type' => 'tag',
                            'operator' => 'has_any',
                            'tag_ids' => [$missing->id],
                        ],
                    ],
                ],
            ],
            [
                'type' => WorkflowStep::TYPE_ACTION,
                'config' => ['action' => 'add_tag', 'tag_id' => $missing->id],
            ],
        ]);

        app(ContactTaggingService::class)->attach($contact, [(int) $tag->id]);

        $enrollment = WorkflowEnrollment::where('workflow_id', $workflow->id)->first();
        $this->assertNotNull($enrollment);
        $this->assertSame(WorkflowEnrollment::STATUS_COMPLETED_SKIPPED, $enrollment->status);
        $this->assertFalse($contact->fresh()->tags()->where('contact_tags.id', $missing->id)->exists());
    }

    public function test_campaign_click_trigger_enrolls(): void
    {
        ['user' => $user, 'workspace' => $workspace, 'contact' => $contact, 'tag' => $tag] = $this->seedBase();

        $campaign = Campaign::create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Promo',
            'subject' => 'Hi',
            'from_name' => 'Shop',
            'from_email' => 'shop@example.com',
            'status' => 'sent',
            'audience_type' => 'all',
            'is_test' => false,
        ]);

        $workflow = Workflow::create([
            'workspace_id' => $workspace->id,
            'name' => 'Click flow',
            'status' => Workflow::STATUS_ACTIVE,
            'trigger_type' => Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT,
            'trigger_config' => ['campaign_id' => $campaign->id, 'event' => 'click'],
        ]);
        WorkflowStep::create([
            'workflow_id' => $workflow->id,
            'position' => 1,
            'type' => WorkflowStep::TYPE_ACTION,
            'config' => ['action' => 'add_tag', 'tag_id' => $tag->id],
            'is_active' => true,
        ]);

        app(WorkflowTriggerService::class)->dispatch(
            (int) $workspace->id,
            Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT,
            (int) $contact->id,
            ['campaign_id' => $campaign->id, 'event' => 'click'],
        );

        $this->assertTrue($contact->fresh()->tags()->where('contact_tags.id', $tag->id)->exists());
        $this->assertSame(1, WorkflowEnrollment::where('workflow_id', $workflow->id)->count());
    }

    public function test_attach_emits_only_for_new_tags(): void
    {
        ['workspace' => $workspace, 'contact' => $contact, 'tag' => $tag] = $this->seedBase();

        $this->makeTagWorkflow($workspace, $tag, [
            [
                'type' => WorkflowStep::TYPE_ACTION,
                'config' => ['action' => 'add_tag', 'tag_id' => $tag->id],
            ],
        ]);

        $tagging = app(ContactTaggingService::class);
        $first = $tagging->attach($contact, [(int) $tag->id]);
        $second = $tagging->attach($contact, [(int) $tag->id]);

        $this->assertSame([(int) $tag->id], $first);
        $this->assertSame([], $second);
        $this->assertSame(1, WorkflowEnrollment::count());
    }

    public function test_http_create_and_activate_workflow(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Trigger',
            'color' => '#000',
        ]);
        $welcome = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Welcomed',
            'color' => '#111',
        ]);

        $create = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/workflows", [
                'name' => 'API flow',
                'trigger_type' => Workflow::TRIGGER_TAG_ADDED,
                'trigger_config' => ['tag_id' => $tag->id],
                'steps' => [
                    [
                        'type' => WorkflowStep::TYPE_ACTION,
                        'config' => [
                            'action' => 'add_tag',
                            'tag_id' => $welcome->id,
                        ],
                    ],
                ],
            ])
            ->assertCreated();

        $workflowId = $create->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/workflows/{$workflowId}/activate")
            ->assertOk();

        $this->assertSame(Workflow::STATUS_ACTIVE, Workflow::find($workflowId)->status);
    }

    public function test_member_without_integrations_write_cannot_create_workflow(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $tag = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'T',
            'color' => '#000',
        ]);
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $this->actingAsUser($member)
            ->postJson("/api/workspaces/{$workspace->id}/workflows", [
                'name' => 'Denied',
                'trigger_type' => Workflow::TRIGGER_TAG_ADDED,
                'trigger_config' => ['tag_id' => $tag->id],
                'steps' => [
                    [
                        'type' => WorkflowStep::TYPE_DELAY,
                        'config' => ['delay_days' => 1],
                    ],
                ],
            ])
            ->assertForbidden();
    }
}
