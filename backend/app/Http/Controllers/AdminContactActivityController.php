<?php

namespace App\Http\Controllers;

use App\Models\GdprAuditLog;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminContactActivityController extends Controller
{
    /**
     * List contact resubscribe events across all workspaces.
     *
     * Resubscribing previously opted-out contacts carries sender-reputation
     * risk, so super admins can review who was resubscribed, where, and by whom.
     */
    public function resubscribes(Request $request): JsonResponse
    {
        $limit = (int) $request->query('limit', 200);
        $limit = max(1, min($limit, 500));

        $events = GdprAuditLog::query()
            ->where('gdpr_audit_logs.action', 'contact_resubscribed')
            ->leftJoin('workspaces', 'workspaces.id', '=', 'gdpr_audit_logs.workspace_id')
            ->orderByDesc('gdpr_audit_logs.created_at')
            ->limit($limit)
            ->get([
                'gdpr_audit_logs.id',
                'gdpr_audit_logs.workspace_id',
                'workspaces.name as workspace_name',
                'gdpr_audit_logs.contact_id',
                'gdpr_audit_logs.details',
                'gdpr_audit_logs.triggered_by',
                'gdpr_audit_logs.ip_address',
                'gdpr_audit_logs.created_at',
            ])
            ->map(fn (GdprAuditLog $log) => [
                'id'             => $log->id,
                'workspace_id'   => $log->workspace_id,
                'workspace_name' => $log->workspace_name,
                'contact_id'     => $log->contact_id,
                'email'          => $log->details['email'] ?? null,
                'triggered_by'   => $log->triggered_by,
                'ip_address'     => $log->ip_address,
                'created_at'     => $log->created_at,
            ]);

        return response()->json($events);
    }

    /**
     * Delete a single resubscribe activity record.
     *
     * Only resubscribe entries can be removed here; other GDPR audit rows are
     * out of scope for this super-admin view.
     */
    public function destroyResubscribe(GdprAuditLog $log): JsonResponse
    {
        if ($log->action !== 'contact_resubscribed') {
            return response()->json(['message' => 'Record not found'], 404);
        }

        $log->delete();

        return response()->json(['message' => 'Resubscribe record deleted']);
    }
}
