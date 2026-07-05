<?php

namespace App\Http\Middleware;

use App\Models\Workspace;
use App\Models\WorkspaceUser;
use App\Support\Demo;
use App\Support\Permissions;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Verifies the authenticated user is a member of the workspace and (optionally)
 * holds a given permission. Super admins bypass both checks.
 *
 * Usage in routes:
 *   ->middleware('workspace.permission')                       // membership only
 *   ->middleware('workspace.permission:contacts.delete')       // membership + permission
 */
class WorkspacePermission
{
    public function handle(Request $request, Closure $next, ?string $permission = null): Response
    {
        $user = Auth::user();
        if (!$user) {
            return response()->json(['message' => 'Unauthorized'], 401);
        }

        $workspaceId = $request->route('workspace');
        if ($workspaceId instanceof Workspace) {
            $workspace = $workspaceId;
        } elseif (Demo::isDemoUser($user)) {
            Demo::activateContextIfDemoUser($user);
            $workspace = Workspace::on(Demo::connectionName())->find($workspaceId);
        } else {
            $workspace = Workspace::find($workspaceId);
        }
        if (!$workspace) {
            return response()->json(['message' => 'Workspace not found'], 404);
        }

        if (Demo::isDemoUser($user)) {
            if (!Demo::isDemoWorkspace($workspace)) {
                return response()->json(['message' => 'Access denied to workspace'], 403);
            }
            $request->attributes->set('current_workspace', $workspace);
            return $next($request);
        }

        // Super admins bypass workspace membership and permission checks
        if ($user->isSuperAdmin()) {
            $request->attributes->set('current_workspace', $workspace);
            return $next($request);
        }

        $membership = WorkspaceUser::where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->first();

        if (!$membership) {
            return response()->json(['message' => 'Access denied to workspace'], 403);
        }

        if ($permission !== null && !$membership->can($permission)) {
            return response()->json([
                'message' => 'Permission denied',
                'required' => $permission,
            ], 403);
        }

        $request->attributes->set('current_workspace', $workspace);
        $request->attributes->set('current_membership', $membership);

        return $next($request);
    }
}
