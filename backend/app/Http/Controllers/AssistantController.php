<?php

namespace App\Http\Controllers;

use App\Exceptions\AssistantTranslationException;
use App\Models\AssistantExport;
use App\Models\Workspace;
use App\Services\Assistant\AssistantService;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AssistantController extends Controller
{
    public function query(Request $request, Workspace $workspace, AssistantService $assistant): JsonResponse
    {
        $this->authorizeWorkspace($workspace, Permissions::ASSISTANT_USE);
        $this->authorizeWorkspace($workspace, Permissions::REPORTS_READ);

        $validated = $request->validate([
            'question' => 'required|string|max:2000',
        ]);

        try {
            $payload = $assistant->query(
                $validated['question'],
                $workspace,
                $request->user(),
            );
        } catch (AssistantTranslationException $e) {
            $status = $e->getCode() >= 400 && $e->getCode() < 600 ? (int) $e->getCode() : 422;

            return response()->json([
                'message' => $e->getMessage(),
                'suggestion' => $e->suggestion,
            ], $status);
        }

        return response()->json($payload);
    }

    public function clearPending(Request $request, Workspace $workspace, AssistantService $assistant): JsonResponse
    {
        $this->authorizeWorkspace($workspace, Permissions::ASSISTANT_USE);
        $assistant->clearPending($workspace, $request->user());

        return response()->json(['ok' => true]);
    }

    public function showExport(Workspace $workspace, AssistantExport $export): JsonResponse
    {
        $this->authorizeWorkspace($workspace, Permissions::ASSISTANT_USE);
        $this->authorizeExport($workspace, $export);

        return response()->json([
            'id' => $export->id,
            'status' => $export->status,
            'total_rows' => $export->total_rows,
            'processed_rows' => $export->processed_rows,
            'error_message' => $export->error_message,
            'params' => $export->params,
            'download_ready' => $export->status === 'completed' && $export->file_path,
            'completed_at' => $export->completed_at?->toIso8601String(),
        ]);
    }

    public function downloadExport(Workspace $workspace, AssistantExport $export): StreamedResponse|JsonResponse
    {
        $this->authorizeWorkspace($workspace, Permissions::ASSISTANT_USE);
        $this->authorizeWorkspace($workspace, Permissions::CONTACTS_EXPORT);
        $this->authorizeExport($workspace, $export);

        if ($export->status !== 'completed' || ! $export->file_path || ! Storage::disk('local')->exists($export->file_path)) {
            return response()->json(['message' => 'Export is not ready for download.'], 422);
        }

        $name = 'segment-export-'.$export->id.'.csv';

        return Storage::disk('local')->download($export->file_path, $name, [
            'Content-Type' => 'text/csv',
        ]);
    }

    private function authorizeExport(Workspace $workspace, AssistantExport $export): void
    {
        if ($export->workspace_id !== $workspace->id) {
            abort(404, 'Export not found');
        }

        $user = request()->user();
        if ($user && ! $user->isSuperAdmin() && (int) $export->user_id !== (int) $user->id && (int) $workspace->owner_id !== (int) $user->id) {
            abort(403, 'Export not found');
        }
    }
}
