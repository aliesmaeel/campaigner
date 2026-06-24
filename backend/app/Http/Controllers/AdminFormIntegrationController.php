<?php

namespace App\Http\Controllers;

use App\Models\FormSubmission;
use App\Models\FormSubmissionBlock;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class AdminFormIntegrationController extends Controller
{
    public function rateLimitDashboard(): JsonResponse
    {
        $since = now()->subDays(30);

        $blocksByWorkspace = FormSubmissionBlock::query()
            ->where('form_submission_blocks.blocked_at', '>=', $since)
            ->join('workspaces', 'workspaces.id', '=', 'form_submission_blocks.workspace_id')
            ->select(
                'form_submission_blocks.workspace_id',
                'workspaces.name as workspace_name',
                DB::raw('count(*) as total')
            )
            ->groupBy('form_submission_blocks.workspace_id', 'workspaces.name')
            ->orderByDesc('total')
            ->limit(20)
            ->get();

        $topBlockedEmails = FormSubmissionBlock::where('blocked_at', '>=', $since)
            ->where('block_reason', 'like', '%email%')
            ->select('blocked_value', DB::raw('count(*) as total'))
            ->groupBy('blocked_value')
            ->orderByDesc('total')
            ->limit(10)
            ->get();

        return response()->json([
            'totals' => [
                'submissions_30d' => FormSubmission::where('created_at', '>=', $since)->count(),
                'blocks_30d' => FormSubmissionBlock::where('blocked_at', '>=', $since)->count(),
            ],
            'blocks_by_workspace' => $blocksByWorkspace,
            'top_blocked_emails' => $topBlockedEmails,
        ]);
    }
}
