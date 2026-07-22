<?php

namespace App\Http\Controllers\Concerns;

use App\Models\Workspace;
use App\Support\Demo;
use App\Support\Permissions;

trait AuthorizesWorkspaceAccess
{
    protected function authorizeWorkspaceAccess(Workspace $workspace): void
    {
        $this->ensureWorkspaceAccess($workspace);
    }

    protected function authorizeWorkspace(Workspace $workspace, ?string $permission = null): void
    {
        $this->ensureWorkspaceAccess($workspace, $permission);
    }

    /**
     * @param  list<string>  $permissions
     */
    protected function authorizeWorkspaceAny(Workspace $workspace, array $permissions): void
    {
        $user = request()->user();
        if (! $user) {
            abort(401);
        }

        if (Demo::isDemoUser($user) || $user->isSuperAdmin() || $workspace->owner_id === $user->id) {
            $this->ensureWorkspaceAccess($workspace);

            return;
        }

        $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
        if (! $member) {
            abort(403, 'Unauthorized access to workspace');
        }

        $effective = $member->effectivePermissions();
        foreach ($permissions as $permission) {
            if (in_array($permission, $effective, true)) {
                return;
            }
        }

        abort(403);
    }

    protected function ensureWorkspaceAccess(Workspace $workspace, ?string $permission = null): void
    {
        $user = request()->user();
        if (!$user) {
            abort(401);
        }

        if (Demo::isDemoUser($user)) {
            if (!Demo::isDemoWorkspace($workspace)) {
                abort(403, 'Access denied to workspace');
            }

            return;
        }

        if ($user->isSuperAdmin()) {
            return;
        }

        if ($workspace->owner_id === $user->id) {
            return;
        }

        $member = $workspace->workspaceUsers()->where('user_id', $user->id)->first();
        if (!$member) {
            abort(403, 'Unauthorized access to workspace');
        }

        if ($permission && !in_array($permission, $member->effectivePermissions(), true)) {
            abort(403);
        }
    }

    protected function authorizeAccountPermission(string $permission): void
    {
        $user = request()->user();
        if (!$user) {
            abort(401);
        }

        if (Demo::isDemoUser($user)) {
            return;
        }

        if (!Permissions::userHasAny($user, $permission)) {
            abort(403);
        }
    }
}
