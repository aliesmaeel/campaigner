<?php

namespace App\Http\Controllers;

use App\Models\EmailTemplate;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use App\Services\ContactNormalizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class WorkspaceApiKeyController extends Controller
{
    public function __construct(private ContactNormalizationService $normalizer) {}

    public function index(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');

        $keys = $workspace->apiKeys()
            ->with(['lifecycleSteps' => fn ($q) => $q->orderBy('position')])
            ->orderByDesc('created_at')
            ->get();

        return response()->json($keys);
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');

        $data = $request->validate([
            'name' => 'required|string|max:100',
            'rate_limit_daily' => 'nullable|integer|min:1|max:100000',
            'field_mapping' => 'nullable|array',
        ]);

        $generated = WorkspaceApiKey::generate($workspace, $data['name'], array_filter([
            'rate_limit_daily' => $data['rate_limit_daily'] ?? null,
            'field_mapping' => $data['field_mapping'] ?? null,
        ]));

        return response()->json([
            'key' => $generated['model'],
            'plain_key' => $generated['plain_key'],
        ], 201);
    }

    public function destroy(Workspace $workspace, WorkspaceApiKey $apiKey): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.delete');

        if ($apiKey->workspace_id !== $workspace->id) {
            abort(404);
        }

        $apiKey->update(['is_active' => false]);

        return response()->json(['message' => 'API key revoked']);
    }

    public function update(Request $request, Workspace $workspace, WorkspaceApiKey $apiKey): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.write');

        if ($apiKey->workspace_id !== $workspace->id) {
            abort(404);
        }

        $data = $request->validate([
            'name' => 'sometimes|string|max:100',
            'rate_limit_daily' => 'sometimes|integer|min:1|max:100000',
            'rate_limit_hourly' => 'sometimes|integer|min:1|max:10000',
            'bypass_rate_limiting' => 'sometimes|boolean',
            'whitelisted_ips' => 'nullable|array',
            'whitelisted_ips.*' => 'string|max:50',
            'field_mapping' => 'nullable|array',
            'submission_tag_ids' => 'nullable|array',
            'submission_tag_ids.*' => 'integer',
            'lifecycle_from_name' => 'nullable|string|max:255',
            'lifecycle_from_email' => 'nullable|email|max:255',
            'lifecycle_reply_to' => 'nullable|email|max:255',
            'lifecycle_steps' => 'nullable|array',
            'lifecycle_steps.*.name' => 'required_with:lifecycle_steps|string|max:100',
            'lifecycle_steps.*.delay_days' => 'required_with:lifecycle_steps|integer|min:0|max:365',
            'lifecycle_steps.*.email_template_id' => 'nullable|integer',
            'lifecycle_steps.*.subject' => 'required_with:lifecycle_steps|string|max:255',
            'lifecycle_steps.*.is_active' => 'sometimes|boolean',
        ]);

        $lifecycleSteps = $data['lifecycle_steps'] ?? null;
        unset($data['lifecycle_steps']);

        if (isset($data['submission_tag_ids'])) {
            $validTags = $workspace->contactTags()
                ->whereIn('id', $data['submission_tag_ids'])
                ->pluck('id')
                ->all();
            $data['submission_tag_ids'] = array_values($validTags);
        }

        if ($lifecycleSteps !== null) {
            $this->validateLifecycleTemplates($workspace, $lifecycleSteps);
        }

        $apiKey->update($data);

        if ($lifecycleSteps !== null) {
            $this->syncLifecycleSteps($apiKey, $lifecycleSteps);
        }

        return response()->json($apiKey->fresh(['lifecycleSteps']));
    }

    public function recentSubmissions(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');

        $submissions = $workspace->formSubmissions()
            ->with('contact:id,email,first_name,last_name')
            ->orderByDesc('created_at')
            ->limit(15)
            ->get(['id', 'contact_id', 'form_type', 'normalized_data', 'created_at']);

        return response()->json($submissions);
    }

    /** Public API base + Zapier contacts webhook URL (uses PUBLIC_API_URL / UNSUBSCRIBE_URL / APP_URL). */
    public function publicEndpoint(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');

        $base = rtrim((string) (
            config('services.campaigner.public_api_url')
            ?: config('services.campaigner.unsubscribe_url')
            ?: config('app.url')
        ), '/');

        return response()->json([
            'public_api_base' => $base,
            'contacts_url' => $base.'/api/contacts',
            'form_submissions_url' => $base.'/api/form-submissions',
            'purchases_url' => $base.'/api/purchases',
            'mcp_url' => $base.'/mcp',
        ]);
    }

    public function suggestMapping(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'integrations.read');

        $data = $request->validate([
            'sample_submission' => 'required|array',
        ]);

        $suggestions = $this->normalizer->generateMappingSuggestions($data['sample_submission']);
        $detected = $this->normalizer->normalizePayload($data['sample_submission']);

        return response()->json([
            'auto_detected' => $suggestions,
            'normalized_preview' => [
                'first_name' => $detected['first_name'] ?? null,
                'last_name' => $detected['last_name'] ?? null,
                'email' => $detected['email'] ?? null,
                'phone' => $detected['phone'] ?? null,
                'name_format' => $detected['name_format'] ?? 'unknown',
            ],
        ]);
    }

    private function validateLifecycleTemplates(Workspace $workspace, array $steps): void
    {
        $templateIds = collect($steps)
            ->pluck('email_template_id')
            ->filter()
            ->unique()
            ->values();

        if ($templateIds->isEmpty()) {
            return;
        }

        $validCount = EmailTemplate::where('workspace_id', $workspace->id)
            ->whereIn('id', $templateIds)
            ->count();

        if ($validCount !== $templateIds->count()) {
            throw ValidationException::withMessages([
                'lifecycle_steps' => 'One or more email templates do not belong to this workspace.',
            ]);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $steps
     */
    private function syncLifecycleSteps(WorkspaceApiKey $apiKey, array $steps): void
    {
        $apiKey->lifecycleSteps()->delete();

        foreach (array_values($steps) as $index => $step) {
            $apiKey->lifecycleSteps()->create([
                'position' => $index + 1,
                'name' => $step['name'],
                'delay_days' => (int) ($step['delay_days'] ?? 0),
                'email_template_id' => $step['email_template_id'] ?? null,
                'subject' => $step['subject'],
                'is_active' => $step['is_active'] ?? true,
            ]);
        }
    }
}
