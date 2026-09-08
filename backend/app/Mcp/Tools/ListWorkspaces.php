<?php

namespace App\Mcp\Tools;

use App\Models\User;
use App\Models\Workspace;
use App\Support\Demo;
use App\Support\WorkspaceSending;
use Laravel\Mcp\Request;
use Laravel\Mcp\Response;
use Laravel\Mcp\Server\Attributes\Description;
use Laravel\Mcp\Server\Attributes\Name;
use Laravel\Mcp\Server\Tool;
use Laravel\Mcp\Server\Tools\Annotations\IsIdempotent;
use Laravel\Mcp\Server\Tools\Annotations\IsReadOnly;

#[Name('list_workspaces')]
#[IsReadOnly]
#[IsIdempotent]
#[Description('List the workspaces the current user can access: id, name, role, permissions, contact count, and whether the workspace can send email yet. Call this first to find a workspace_id for the other tools.')]
class ListWorkspaces extends Tool
{
    public function handle(Request $request): Response
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return Response::error('Not authenticated.');
        }
        if (Demo::isDemoUser($user)) {
            return Response::error('Demo accounts cannot use the MCP server.');
        }

        $rows = [];

        foreach ($user->ownedWorkspaces()->withCount('contacts')->get() as $workspace) {
            $rows[$workspace->id] = $this->row($workspace, 'owner', ['*']);
        }

        $memberships = $user->workspaceUsers()->with('workspace')->get();
        foreach ($memberships as $membership) {
            $workspace = $membership->workspace;
            if (! $workspace || isset($rows[$workspace->id])) {
                continue;
            }
            $workspace->loadCount('contacts');
            $rows[$workspace->id] = $this->row($workspace, (string) $membership->role, $membership->effectivePermissions());
        }

        return Response::json(['workspaces' => array_values($rows)]);
    }

    /** @param list<string> $permissions */
    private function row(Workspace $workspace, string $role, array $permissions): array
    {
        return [
            'id' => $workspace->id,
            'name' => $workspace->name,
            'role' => $role,
            'permissions' => $permissions,
            'contacts_count' => (int) $workspace->contacts_count,
            // False until the owner verifies a sending domain on SES.
            'can_send_email' => WorkspaceSending::canSendCampaigns($workspace),
        ];
    }
}
