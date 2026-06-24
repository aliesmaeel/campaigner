<?php

namespace App\Http\Controllers;

use App\Models\ContactDataRequest;
use App\Models\GdprAuditLog;
use App\Models\GdprRetentionPolicy;
use App\Models\Workspace;
use App\Models\WorkspacePrivacyPolicy;
use App\Services\GdprService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WorkspaceGdprController extends Controller
{
    public function __construct(private GdprService $gdprService) {}

    public function settings(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        return response()->json([
            'require_gdpr_consent' => $workspace->require_gdpr_consent,
            'gdpr_consent_text' => $workspace->gdpr_consent_text,
            'privacy_policy_url' => $workspace->privacy_policy_url,
            'current_privacy_policy' => $workspace->privacyPolicies()
                ->whereNull('effective_to')
                ->latest('effective_from')
                ->first(),
        ]);
    }

    public function updateSettings(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $data = $request->validate([
            'require_gdpr_consent' => 'sometimes|boolean',
            'gdpr_consent_text' => 'nullable|string|max:2000',
            'privacy_policy_url' => 'nullable|url|max:500',
        ]);

        $workspace->update($data);

        return response()->json(['message' => 'GDPR settings updated', 'workspace' => $workspace->fresh()]);
    }

    public function listRequests(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $query = ContactDataRequest::where('workspace_id', $workspace->id)
            ->orderByDesc('created_at');

        if ($status = $request->query('status')) {
            $query->where('status', $status);
        }

        return response()->json($query->limit(100)->get());
    }

    public function denyRequest(Request $request, Workspace $workspace, ContactDataRequest $contactDataRequest): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');
        $this->assertRequestBelongsToWorkspace($workspace, $contactDataRequest);

        $data = $request->validate(['denial_reason' => 'required|string|max:1000']);

        $contactDataRequest->update([
            'status' => 'denied',
            'denial_reason' => $data['denial_reason'],
            'completed_at' => now(),
            'completed_by' => $request->user()->email,
        ]);

        return response()->json(['message' => 'Request denied']);
    }

    public function auditLog(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $query = GdprAuditLog::where('workspace_id', $workspace->id)
            ->orderByDesc('created_at');

        if ($action = $request->query('action')) {
            $query->where('action', $action);
        }

        return response()->json($query->limit(200)->get());
    }

    public function listRetentionPolicies(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        return response()->json($workspace->retentionPolicies()->orderByDesc('created_at')->get());
    }

    public function createRetentionPolicy(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $data = $request->validate([
            'policy_type' => 'required|in:inactive_contact,unsubscribed,all_contacts',
            'retention_days' => 'required|integer|min:30|max:3650',
            'description' => 'nullable|string|max:500',
            'is_active' => 'sometimes|boolean',
        ]);

        $policy = $workspace->retentionPolicies()->create($data);

        return response()->json($policy, 201);
    }

    public function deleteRetentionPolicy(Workspace $workspace, GdprRetentionPolicy $policy): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        if ($policy->workspace_id !== $workspace->id) {
            abort(404);
        }

        $policy->delete();

        return response()->json(['message' => 'Retention policy deleted']);
    }

    public function listPrivacyPolicies(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        return response()->json(
            $workspace->privacyPolicies()->orderByDesc('effective_from')->limit(20)->get()
        );
    }

    public function publishPrivacyPolicy(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $data = $request->validate([
            'content' => 'required|string',
            'version' => 'required|string|max:20',
        ]);

        $workspace->privacyPolicies()
            ->whereNull('effective_to')
            ->update(['effective_to' => now()]);

        $policy = $workspace->privacyPolicies()->create([
            'content' => $data['content'],
            'version' => $data['version'],
            'effective_from' => now(),
        ]);

        return response()->json($policy, 201);
    }

    public function complianceChecklist(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'settings.manage');

        $hasPrivacyPolicy = $workspace->privacyPolicies()->exists()
            || ! empty($workspace->privacy_policy_url);

        $hasRetention = $workspace->retentionPolicies()->where('is_active', true)->exists();

        $recentAudit = GdprAuditLog::where('workspace_id', $workspace->id)
            ->where('created_at', '>=', now()->subDays(30))
            ->exists();

        $items = [
            [
                'key' => 'privacy_policy',
                'label' => 'Privacy policy published',
                'ok' => $hasPrivacyPolicy,
            ],
            [
                'key' => 'consent_required',
                'label' => 'Consent required on forms',
                'ok' => (bool) $workspace->require_gdpr_consent,
            ],
            [
                'key' => 'unsubscribe',
                'label' => 'Unsubscribe link in emails',
                'ok' => true,
            ],
            [
                'key' => 'retention_policy',
                'label' => 'Data retention policy set',
                'ok' => $hasRetention,
            ],
            [
                'key' => 'audit_reviewed',
                'label' => 'GDPR audit log activity (last 30 days)',
                'ok' => $recentAudit,
            ],
        ];

        $score = count(array_filter($items, fn ($i) => $i['ok']));

        return response()->json([
            'items' => $items,
            'score' => $score,
            'total' => count($items),
            'percent' => (int) round(($score / count($items)) * 100),
        ]);
    }

    private function authorizeWorkspace(Workspace $workspace, ?string $permission = null): void
    {
        $user = request()->user();
        if (! $user) {
            abort(401);
        }

        if ($user->isSuperAdmin()) {
            return;
        }

        if ($workspace->owner_id !== $user->id) {
            $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
            if (! $member) {
                abort(403);
            }
            if ($permission && ! in_array($permission, $member->effectivePermissions(), true)) {
                abort(403);
            }
        }
    }

    private function assertRequestBelongsToWorkspace(Workspace $workspace, ContactDataRequest $dataRequest): void
    {
        if ($dataRequest->workspace_id !== $workspace->id) {
            abort(404);
        }
    }
}
