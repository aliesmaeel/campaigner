<?php

namespace App\Http\Controllers;

use App\Support\FirstSendChecklist;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FirstSendChecklistController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        $workspaceId = $request->query('workspace_id');
        $workspaceId = is_numeric($workspaceId) ? (int) $workspaceId : null;

        return response()->json(
            FirstSendChecklist::for($request->user(), $workspaceId)
        );
    }

    public function dismiss(Request $request): JsonResponse
    {
        FirstSendChecklist::dismiss($request->user());

        return response()->json(
            FirstSendChecklist::for($request->user(), null)
        );
    }
}
