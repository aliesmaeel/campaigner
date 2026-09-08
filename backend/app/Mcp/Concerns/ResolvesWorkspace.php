<?php

namespace App\Mcp\Concerns;

use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceUser;
use App\Support\Demo;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;

/**
 * Workspace membership + permission checks for MCP tools.
 *
 * Mirrors AuthorizesWorkspaceAccess::ensureWorkspaceAccess() (super admin and
 * owner bypass, members need the permission) but returns a Response::error
 * the model can read instead of abort()ing with an HTTP status.
 */
trait ResolvesWorkspace
{
    protected function resolveWorkspace(Request $request, ?string $permission = null): Workspace|Response
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return Response::error('Not authenticated.');
        }

        if (Demo::isDemoUser($user)) {
            return Response::error('Demo accounts cannot use the MCP server.');
        }

        $id = (int) $request->get('workspace_id');
        $workspace = $id > 0 ? Workspace::find($id) : null;
        if (! $workspace) {
            return Response::error("Workspace {$id} was not found. Call list_workspaces to see the workspaces you can use.");
        }

        if ($user->isSuperAdmin() || (int) $workspace->owner_id === (int) $user->id) {
            return $workspace;
        }

        $membership = WorkspaceUser::query()
            ->where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->first();

        if (! $membership) {
            return Response::error("You are not a member of workspace '{$workspace->name}'.");
        }

        if ($permission !== null && ! $membership->can($permission)) {
            return Response::error("You do not have the '{$permission}' permission in workspace '{$workspace->name}'.");
        }

        return $workspace;
    }

    /** Turn a controller-style JsonResponse error into a tool error. */
    protected function errorFromJson(\Illuminate\Http\JsonResponse $response): Response
    {
        $data = (array) $response->getData(true);

        return Response::error((string) ($data['message'] ?? 'The request was rejected.'));
    }
}
