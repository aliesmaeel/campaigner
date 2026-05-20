<?php

namespace App\Http\Middleware;

use App\Models\Workspace;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class WorkspaceAuth
{
    /**
     * Handle an incoming request.
     *
     * @param  Closure(Request): (Response)  $next
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = Auth::user();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        $workspaceId = $request->route('workspace');
        if (!$workspaceId) {
            return response()->json(['message' => 'Workspace not specified'], 400);
        }

        $workspace = Workspace::find($workspaceId);
        if (!$workspace) {
            return response()->json(['message' => 'Workspace not found'], 404);
        }

        // Check if user is member of workspace
        $isMember = $workspace->users()->where('user_id', $user->id)->exists();
        if (!$isMember) {
            return response()->json(['message' => 'Access denied to workspace'], 403);
        }

        // Attach workspace to request for convenience
        $request->merge(['current_workspace' => $workspace]);

        return $next($request);
    }
}
