<?php

namespace App\Http\Controllers;

use App\Jobs\SendWorkspaceInvitation;
use App\Models\Workspace;
use App\Models\WorkspaceInvitation;
use App\Models\WorkspaceUser;
use App\Support\Permissions;
use App\Support\PlanLimits;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class WorkspaceController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        $workspaces = $user->workspaces()->with('owner')->get();

        return response()->json($workspaces);
    }

    public function store(Request $request)
    {
        $user = $request->user();

        $request->validate([
            'name' => 'required|string|max:255',
            'slug' => [
                'nullable',
                'string',
                'max:255',
                Rule::unique('workspaces', 'slug')->where('owner_id', $user->id),
            ],
        ]);

        $slug = $request->filled('slug') ? $request->slug : Str::slug($request->name);
        if ($slug === '') {
            $slug = 'workspace';
        }
        if (! $request->filled('slug')) {
            $baseSlug = $slug;
            $n = 1;
            while (Workspace::where('owner_id', $user->id)->where('slug', $slug)->exists()) {
                $slug = $baseSlug.'-'.(++$n);
            }
        }

        $limits = PlanLimits::for($user);
        $used = PlanLimits::workspacesUsed($user);
        $limit = $limits['workspaces_limit'];
        if ($limit !== null && $used >= $limit) {
            return response()->json([
                'message' => "Your {$limits['plan_name']} plan allows {$limit} workspace(s). Upgrade to add more.",
                'limit_reached' => 'workspaces',
                'used' => $used,
                'limit' => $limit,
            ], 402);
        }

        $workspace = Workspace::create([
            'name' => $request->name,
            'slug' => $slug,
            'owner_id' => $user->id,
        ]);

        // Add owner as member
        WorkspaceUser::create([
            'user_id' => $user->id,
            'workspace_id' => $workspace->id,
            'role' => 'owner',
            'joined_at' => now(),
        ]);

        return response()->json($workspace, 201);
    }

    public function show(Request $request, Workspace $workspace)
    {
        // Middleware already checks access
        return response()->json($workspace->load('owner'));
    }

    public function update(Request $request, Workspace $workspace)
    {
        // Check if user is owner
        if ($workspace->owner_id !== $request->user()->id) {
            return response()->json(['message' => 'Only owner can update workspace'], 403);
        }

        $request->validate([
            'name' => 'string|max:255',
            'slug' => [
                'string',
                'max:255',
                Rule::unique('workspaces', 'slug')
                    ->where('owner_id', $workspace->owner_id)
                    ->ignore($workspace->id),
            ],
        ]);

        $workspace->update($request->only(['name', 'slug']));

        return response()->json($workspace);
    }

    public function destroy(Request $request, Workspace $workspace)
    {
        if ($workspace->owner_id !== $request->user()->id) {
            return response()->json(['message' => 'Only owner can delete workspace'], 403);
        }

        $workspace->delete();

        return response()->json(['message' => 'Workspace deleted']);
    }

    // Team members
    public function members(Request $request, Workspace $workspace)
    {
        $members = $workspace->workspaceUsers()->with('user:id,name,email')->get()
            ->map(function ($wu) {
                return [
                    'id' => $wu->id,
                    'user' => $wu->user,
                    'role' => $wu->role,
                    'permissions' => $wu->effectivePermissions(),
                    'permissions_overridden' => is_array($wu->permissions),
                    'joined_at' => $wu->joined_at,
                ];
            });

        return response()->json($members);
    }

    /**
     * Update the permission overrides for a single workspace member.
     * Pass `permissions` as an array of keys (subset of catalog) or null to reset to role defaults.
     * Owner permissions cannot be reduced.
     */
    public function updateMemberPermissions(Request $request, Workspace $workspace, WorkspaceUser $workspaceUser)
    {
        // Permission already enforced by middleware (members.manage). Defensive owner check below.
        if ($workspaceUser->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Member does not belong to this workspace'], 404);
        }

        if ($workspaceUser->role === 'owner') {
            return response()->json(['message' => 'Owner permissions cannot be modified'], 403);
        }

        $request->validate([
            'permissions' => 'nullable|array',
            'permissions.*' => 'string',
        ]);

        $raw = $request->input('permissions');
        if (is_array($raw)) {
            $clean = array_values(array_intersect($raw, Permissions::all()));
            $workspaceUser->permissions = $clean;
        } else {
            $workspaceUser->permissions = null; // reset to role defaults
        }

        $workspaceUser->save();

        return response()->json([
            'id' => $workspaceUser->id,
            'role' => $workspaceUser->role,
            'permissions' => $workspaceUser->effectivePermissions(),
            'permissions_overridden' => is_array($workspaceUser->permissions),
        ]);
    }

    public function invite(Request $request, Workspace $workspace)
    {
        $request->validate([
            'email' => 'required|email',
            'role' => 'in:owner,admin,member',
        ]);

        $user = $request->user();

        // Check permission: owner or admin
        $workspaceUser = WorkspaceUser::where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->first();

        if (!$workspaceUser || !in_array($workspaceUser->role, ['owner', 'admin'])) {
            return response()->json(['message' => 'Insufficient permissions'], 403);
        }

        // Check if already invited or member
        $existing = WorkspaceUser::where('workspace_id', $workspace->id)
            ->whereHas('user', fn($q) => $q->where('email', $request->email))
            ->exists();

        if ($existing) {
            return response()->json(['message' => 'User already member'], 400);
        }

        $invitation = WorkspaceInvitation::where('workspace_id', $workspace->id)
            ->where('email', $request->email)
            ->first();

        if ($invitation) {
            return response()->json(['message' => 'Invitation already sent'], 400);
        }

        $invitation = WorkspaceInvitation::create([
            'workspace_id' => $workspace->id,
            'email' => $request->email,
            'role' => $request->role ?? 'member',
            'token' => Str::random(32),
            'expires_at' => now()->addDays(7),
        ]);

        SendWorkspaceInvitation::dispatch($invitation->id, $user->id);

        return response()->json($invitation, 201);
    }

    public function pendingInvitations(Request $request, Workspace $workspace)
    {
        $invitations = WorkspaceInvitation::where('workspace_id', $workspace->id)
            ->where('expires_at', '>', now())
            ->orderByDesc('created_at')
            ->get()
            ->map(fn ($inv) => [
                'id' => $inv->id,
                'email' => $inv->email,
                'role' => $inv->role,
                'expires_at' => $inv->expires_at,
                'created_at' => $inv->created_at,
            ]);

        return response()->json($invitations);
    }

    public function revokeInvitation(Request $request, Workspace $workspace, WorkspaceInvitation $invitation)
    {
        if ($invitation->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Invitation not found'], 404);
        }

        $invitation->delete();

        return response()->json(['message' => 'Invitation revoked']);
    }

    public function changeRole(Request $request, Workspace $workspace, WorkspaceUser $workspaceUser)
    {
        $request->validate([
            'role' => 'required|in:owner,admin,member',
        ]);

        $user = $request->user();

        $currentUserRole = WorkspaceUser::where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->value('role');

        if (!$currentUserRole || !in_array($currentUserRole, ['owner', 'admin'])) {
            return response()->json(['message' => 'Insufficient permissions'], 403);
        }

        // Owner can't be demoted by admin
        if ($workspaceUser->role === 'owner' && $currentUserRole !== 'owner') {
            return response()->json(['message' => 'Cannot change owner role'], 403);
        }

        $workspaceUser->update(['role' => $request->role]);

        return response()->json($workspaceUser);
    }

    public function removeMember(Request $request, Workspace $workspace, WorkspaceUser $workspaceUser)
    {
        $user = $request->user();

        $currentUserRole = WorkspaceUser::where('workspace_id', $workspace->id)
            ->where('user_id', $user->id)
            ->value('role');

        if (!$currentUserRole || !in_array($currentUserRole, ['owner', 'admin'])) {
            return response()->json(['message' => 'Insufficient permissions'], 403);
        }

        if ($workspaceUser->role === 'owner') {
            return response()->json(['message' => 'Cannot remove owner'], 403);
        }

        $workspaceUser->delete();

        return response()->json(['message' => 'Member removed']);
    }

    public function acceptInvite(Request $request)
    {
        $request->validate([
            'token' => 'required|string',
        ]);

        $invitation = WorkspaceInvitation::where('token', $request->token)
            ->where('expires_at', '>', now())
            ->first();

        if (!$invitation) {
            return response()->json(['message' => 'Invalid or expired invitation'], 400);
        }

        $user = $request->user();

        if ($user->email !== $invitation->email) {
            return response()->json(['message' => 'Invitation not for this user'], 400);
        }

        // Check if already member
        $existing = WorkspaceUser::where('workspace_id', $invitation->workspace_id)
            ->where('user_id', $user->id)
            ->exists();

        if ($existing) {
            return response()->json(['message' => 'Already a member'], 400);
        }

        WorkspaceUser::create([
            'user_id' => $user->id,
            'workspace_id' => $invitation->workspace_id,
            'role' => $invitation->role,
            'joined_at' => now(),
        ]);

        $invitation->delete();

        return response()->json(['message' => 'Joined workspace']);
    }
}
