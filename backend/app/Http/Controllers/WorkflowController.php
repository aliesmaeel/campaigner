<?php

namespace App\Http\Controllers;

use App\Models\Campaign;
use App\Models\ContactTag;
use App\Models\EmailTemplate;
use App\Models\Workflow;
use App\Models\WorkflowEnrollment;
use App\Models\WorkflowStep;
use App\Models\Workspace;
use App\Support\SegmentRuleEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WorkflowController extends Controller
{
    public function index(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');

        $workflows = Workflow::query()
            ->where('workspace_id', $workspace->id)
            ->with(['steps' => fn ($q) => $q->orderBy('position')])
            ->withCount([
                'enrollments as active_enrollments_count' => fn ($q) => $q->where('status', WorkflowEnrollment::STATUS_ACTIVE),
            ])
            ->orderByDesc('updated_at')
            ->get();

        return response()->json($workflows);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');

        $data = $this->validatedPayload($request, $workspace);

        $workflow = DB::transaction(function () use ($workspace, $data) {
            $workflow = Workflow::create([
                'workspace_id' => $workspace->id,
                'name' => $data['name'],
                'status' => Workflow::STATUS_DRAFT,
                'trigger_type' => $data['trigger_type'],
                'trigger_config' => $data['trigger_config'],
                'from_name' => $data['from_name'] ?? null,
                'from_email' => $data['from_email'] ?? null,
                'reply_to' => $data['reply_to'] ?? null,
            ]);

            $this->syncSteps($workflow, $data['steps']);

            return $workflow->load(['steps' => fn ($q) => $q->orderBy('position')]);
        });

        return response()->json($workflow, 201);
    }

    public function show(Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');
        $this->assertWorkspace($workspace, $workflow);

        $workflow->load(['steps' => fn ($q) => $q->orderBy('position')]);

        return response()->json($workflow);
    }

    public function update(Request $request, Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');
        $this->assertWorkspace($workspace, $workflow);

        $data = $this->validatedPayload($request, $workspace, updating: true);

        DB::transaction(function () use ($workflow, $data) {
            $workflow->update([
                'name' => $data['name'] ?? $workflow->name,
                'trigger_type' => $data['trigger_type'] ?? $workflow->trigger_type,
                'trigger_config' => $data['trigger_config'] ?? $workflow->trigger_config,
                'from_name' => array_key_exists('from_name', $data) ? $data['from_name'] : $workflow->from_name,
                'from_email' => array_key_exists('from_email', $data) ? $data['from_email'] : $workflow->from_email,
                'reply_to' => array_key_exists('reply_to', $data) ? $data['reply_to'] : $workflow->reply_to,
            ]);

            if (isset($data['steps'])) {
                $this->syncSteps($workflow, $data['steps']);
            }
        });

        return response()->json($workflow->fresh()->load(['steps' => fn ($q) => $q->orderBy('position')]));
    }

    public function destroy(Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');
        $this->assertWorkspace($workspace, $workflow);

        $workflow->delete();

        return response()->json(['message' => 'Workflow deleted']);
    }

    public function activate(Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');
        $this->assertWorkspace($workspace, $workflow);

        if ($workflow->steps()->where('is_active', true)->count() < 1) {
            return response()->json(['message' => 'Add at least one step before activating.'], 422);
        }

        $workflow->update(['status' => Workflow::STATUS_ACTIVE]);

        return response()->json($workflow->fresh()->load(['steps' => fn ($q) => $q->orderBy('position')]));
    }

    public function pause(Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');
        $this->assertWorkspace($workspace, $workflow);

        $workflow->update(['status' => Workflow::STATUS_PAUSED]);

        return response()->json($workflow->fresh()->load(['steps' => fn ($q) => $q->orderBy('position')]));
    }

    public function enrollments(Workspace $workspace, Workflow $workflow): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');
        $this->assertWorkspace($workspace, $workflow);

        $workflow->loadMissing(['steps' => fn ($q) => $q->orderBy('position')]);

        $rows = WorkflowEnrollment::query()
            ->where('workflow_id', $workflow->id)
            ->with([
                'contact:id,email,first_name,last_name',
                'logs' => fn ($q) => $q->orderByDesc('id')->limit(1),
            ])
            ->orderByDesc('id')
            ->limit(50)
            ->get()
            ->map(function (WorkflowEnrollment $enrollment) use ($workflow) {
                $lastLog = $enrollment->logs->first();
                $detail = is_array($lastLog?->detail) ? $lastLog->detail : [];
                $lastError = $detail['error'] ?? $detail['reason'] ?? null;
                if (is_array($lastError)) {
                    $lastError = $lastError['message'] ?? json_encode($lastError);
                }

                $nextStep = $workflow->steps
                    ->firstWhere('position', (int) $enrollment->next_step_position);

                return [
                    'id' => $enrollment->id,
                    'status' => $enrollment->status,
                    'enrolled_at' => $enrollment->enrolled_at?->toIso8601String(),
                    'completed_at' => $enrollment->completed_at?->toIso8601String(),
                    'next_step_position' => $enrollment->next_step_position,
                    'next_step_type' => $nextStep?->type,
                    'contact' => $enrollment->contact ? [
                        'id' => $enrollment->contact->id,
                        'email' => $enrollment->contact->email,
                        'first_name' => $enrollment->contact->first_name,
                        'last_name' => $enrollment->contact->last_name,
                    ] : null,
                    'last_log' => $lastLog ? [
                        'status' => $lastLog->status,
                        'detail' => $lastLog->detail,
                        'created_at' => $lastLog->created_at?->toIso8601String(),
                    ] : null,
                    'last_error' => $lastError,
                ];
            });

        return response()->json($rows);
    }

    private function assertWorkspace(Workspace $workspace, Workflow $workflow): void
    {
        if ((int) $workflow->workspace_id !== (int) $workspace->id) {
            abort(404);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function validatedPayload(Request $request, Workspace $workspace, bool $updating = false): array
    {
        $data = $request->validate([
            'name' => [$updating ? 'sometimes' : 'required', 'string', 'max:120'],
            'trigger_type' => [
                $updating ? 'sometimes' : 'required',
                Rule::in([
                    Workflow::TRIGGER_TAG_ADDED,
                    Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT,
                    Workflow::TRIGGER_FORM_SUBMISSION,
                ]),
            ],
            'trigger_config' => [$updating ? 'sometimes' : 'required', 'array'],
            'from_name' => 'nullable|string|max:255',
            'from_email' => 'nullable|email|max:255',
            'reply_to' => 'nullable|email|max:255',
            'steps' => [$updating ? 'sometimes' : 'required', 'array', 'min:1', 'max:30'],
            'steps.*.type' => ['required', Rule::in([
                WorkflowStep::TYPE_DELAY,
                WorkflowStep::TYPE_CONDITION,
                WorkflowStep::TYPE_ACTION,
            ])],
            'steps.*.config' => 'required|array',
            'steps.*.is_active' => 'sometimes|boolean',
        ]);

        if (isset($data['trigger_type'], $data['trigger_config'])) {
            $data['trigger_config'] = $this->normalizeTriggerConfig(
                $data['trigger_type'],
                $data['trigger_config'],
                (int) $workspace->id,
            );
        } elseif (isset($data['trigger_config']) && ! isset($data['trigger_type'])) {
            // When updating config alone, need existing type — handled below if both missing.
        }

        if (isset($data['steps'])) {
            $data['steps'] = $this->normalizeSteps($data['steps'], (int) $workspace->id);
        }

        return $data;
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     */
    private function normalizeTriggerConfig(string $type, array $config, int $workspaceId): array
    {
        return match ($type) {
            Workflow::TRIGGER_TAG_ADDED => $this->normalizeTagTrigger($config, $workspaceId),
            Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT => $this->normalizeCampaignTrigger($config, $workspaceId),
            Workflow::TRIGGER_FORM_SUBMISSION => [
                'form_type' => isset($config['form_type']) && $config['form_type'] !== ''
                    ? (string) $config['form_type']
                    : null,
            ],
            default => throw ValidationException::withMessages([
                'trigger_type' => ['Unknown trigger type.'],
            ]),
        };
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array{tag_id: int}
     */
    private function normalizeTagTrigger(array $config, int $workspaceId): array
    {
        $tagId = (int) ($config['tag_id'] ?? 0);
        if ($tagId <= 0 || ! ContactTag::where('workspace_id', $workspaceId)->whereKey($tagId)->exists()) {
            throw ValidationException::withMessages([
                'trigger_config.tag_id' => ['Select a valid tag.'],
            ]);
        }

        return ['tag_id' => $tagId];
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array{campaign_id: int, event: string}
     */
    private function normalizeCampaignTrigger(array $config, int $workspaceId): array
    {
        $campaignId = (int) ($config['campaign_id'] ?? 0);
        $event = (string) ($config['event'] ?? '');
        if (! in_array($event, ['open', 'click'], true)) {
            throw ValidationException::withMessages([
                'trigger_config.event' => ['Event must be open or click.'],
            ]);
        }
        if ($campaignId <= 0 || ! Campaign::where('workspace_id', $workspaceId)->whereKey($campaignId)->exists()) {
            throw ValidationException::withMessages([
                'trigger_config.campaign_id' => ['Select a valid campaign.'],
            ]);
        }

        return ['campaign_id' => $campaignId, 'event' => $event];
    }

    /**
     * @param  list<array<string, mixed>>  $steps
     * @return list<array{type: string, config: array<string, mixed>, is_active: bool}>
     */
    private function normalizeSteps(array $steps, int $workspaceId): array
    {
        $out = [];
        foreach (array_values($steps) as $i => $step) {
            $type = $step['type'];
            $config = $step['config'] ?? [];
            $out[] = [
                'type' => $type,
                'config' => match ($type) {
                    WorkflowStep::TYPE_DELAY => [
                        'delay_days' => max(0, min(365, (int) ($config['delay_days'] ?? 0))),
                    ],
                    WorkflowStep::TYPE_CONDITION => SegmentRuleEvaluator::validate([
                        'match' => $config['match'] ?? 'all',
                        'conditions' => $config['conditions'] ?? [],
                    ], $workspaceId),
                    WorkflowStep::TYPE_ACTION => $this->normalizeActionConfig($config, $workspaceId, $i),
                    default => throw ValidationException::withMessages([
                        "steps.{$i}.type" => ['Unknown step type.'],
                    ]),
                },
                'is_active' => array_key_exists('is_active', $step) ? (bool) $step['is_active'] : true,
            ];
        }

        return $out;
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     */
    private function normalizeActionConfig(array $config, int $workspaceId, int $index): array
    {
        $action = (string) ($config['action'] ?? '');
        $prefix = "steps.{$index}.config";

        return match ($action) {
            'send_email' => $this->normalizeSendEmailAction($config, $workspaceId, $prefix),
            'add_tag', 'remove_tag' => $this->normalizeTagAction($action, $config, $workspaceId, $prefix),
            default => throw ValidationException::withMessages([
                "{$prefix}.action" => ['Action must be send_email, add_tag, or remove_tag.'],
            ]),
        };
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array<string, mixed>
     */
    private function normalizeSendEmailAction(array $config, int $workspaceId, string $prefix): array
    {
        $templateId = (int) ($config['email_template_id'] ?? 0);
        if ($templateId <= 0 || ! EmailTemplate::where('workspace_id', $workspaceId)->whereKey($templateId)->exists()) {
            throw ValidationException::withMessages([
                "{$prefix}.email_template_id" => ['Select a valid email template.'],
            ]);
        }

        $subject = trim((string) ($config['subject'] ?? ''));
        if ($subject === '') {
            throw ValidationException::withMessages([
                "{$prefix}.subject" => ['Subject is required.'],
            ]);
        }

        return [
            'action' => 'send_email',
            'email_template_id' => $templateId,
            'subject' => mb_substr($subject, 0, 255),
        ];
    }

    /**
     * @param  array<string, mixed>  $config
     * @return array{action: string, tag_id: int}
     */
    private function normalizeTagAction(string $action, array $config, int $workspaceId, string $prefix): array
    {
        $tagId = (int) ($config['tag_id'] ?? 0);
        if ($tagId <= 0 || ! ContactTag::where('workspace_id', $workspaceId)->whereKey($tagId)->exists()) {
            throw ValidationException::withMessages([
                "{$prefix}.tag_id" => ['Select a valid tag.'],
            ]);
        }

        return ['action' => $action, 'tag_id' => $tagId];
    }

    /**
     * @param  list<array{type: string, config: array<string, mixed>, is_active: bool}>  $steps
     */
    private function syncSteps(Workflow $workflow, array $steps): void
    {
        $workflow->steps()->delete();

        foreach (array_values($steps) as $i => $step) {
            WorkflowStep::create([
                'workflow_id' => $workflow->id,
                'position' => $i + 1,
                'type' => $step['type'],
                'config' => $step['config'],
                'is_active' => $step['is_active'] ?? true,
            ]);
        }
    }
}
