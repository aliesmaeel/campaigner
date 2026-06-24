<?php

namespace App\Http\Controllers;

use App\Models\FormSubmission;
use App\Models\FormSubmissionBlock;
use App\Models\FormLifecycleSend;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use App\Support\PlanLimits;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class WorkspaceRateLimitController extends Controller
{
    public function stats(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace);

        $since = now()->subDays(30);

        $submissionsByDay = FormSubmission::where('workspace_id', $workspace->id)
            ->where('created_at', '>=', $since)
            ->select(DB::raw('DATE(created_at) as day'), DB::raw('count(*) as total'))
            ->groupBy('day')
            ->orderBy('day')
            ->get();

        $blocksByDay = FormSubmissionBlock::where('workspace_id', $workspace->id)
            ->where('blocked_at', '>=', $since)
            ->select(DB::raw('DATE(blocked_at) as day'), DB::raw('count(*) as total'))
            ->groupBy('day')
            ->orderBy('day')
            ->get();

        $topBlockReasons = FormSubmissionBlock::where('workspace_id', $workspace->id)
            ->where('blocked_at', '>=', $since)
            ->select('block_reason', DB::raw('count(*) as total'))
            ->groupBy('block_reason')
            ->orderByDesc('total')
            ->limit(5)
            ->get();

        $apiKeys = $workspace->apiKeys()->where('is_active', true)->get();
        $keyUsage = [];

        foreach ($apiKeys as $key) {
            $used = FormSubmission::where('workspace_api_key_id', $key->id)
                ->where('created_at', '>=', now()->subDay())
                ->count();

            $keyUsage[] = [
                'id' => $key->id,
                'name' => $key->name,
                'prefix' => $key->key_prefix,
                'used_today' => $used,
                'limit_daily' => $key->rate_limit_daily,
                'percent' => $key->rate_limit_daily > 0
                    ? min(100, (int) round(($used / $key->rate_limit_daily) * 100))
                    : 0,
            ];
        }

        $owner = $workspace->owner;
        $planEmails = null;
        if ($owner) {
            $limits = PlanLimits::for($owner);
            $used = PlanLimits::emailsUsedThisMonth($owner);
            $limit = $limits['emails_per_month_limit'];
            $planEmails = [
                'used' => $used,
                'limit' => $limit,
                'remaining' => $limit !== null ? max(0, $limit - $used) : null,
                'from_campaigns' => PlanLimits::campaignEmailsUsedThisMonth($owner),
                'from_integrations' => PlanLimits::integrationEmailsUsedThisMonth($owner),
                'plan_name' => $limits['plan_name'],
            ];
        }

        $integrationEmails30d = FormLifecycleSend::where('status', 'sent')
            ->where('created_at', '>=', $since)
            ->whereHas('enrollment', fn ($q) => $q->where('workspace_id', $workspace->id))
            ->count();

        return response()->json([
            'submissions_by_day' => $submissionsByDay,
            'blocks_by_day' => $blocksByDay,
            'top_block_reasons' => $topBlockReasons,
            'api_key_usage' => $keyUsage,
            'plan_emails' => $planEmails,
            'totals' => [
                'submissions_30d' => FormSubmission::where('workspace_id', $workspace->id)
                    ->where('created_at', '>=', $since)->count(),
                'blocks_30d' => FormSubmissionBlock::where('workspace_id', $workspace->id)
                    ->where('blocked_at', '>=', $since)->count(),
                'integration_emails_30d' => $integrationEmails30d,
            ],
        ]);
    }

    public function recentBlocks(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace);

        $blocks = FormSubmissionBlock::where('workspace_id', $workspace->id)
            ->orderByDesc('blocked_at')
            ->limit(20)
            ->get();

        return response()->json($blocks);
    }

    private function authorizeWorkspace(Workspace $workspace): void
    {
        $user = request()->user();
        if (! $user) {
            abort(401);
        }

        $isMember = $workspace->owner_id === $user->id
            || $workspace->workspaceUsers()->where('user_id', $user->id)->exists();

        if (! $isMember && ! $user->isSuperAdmin()) {
            abort(403);
        }
    }
}
