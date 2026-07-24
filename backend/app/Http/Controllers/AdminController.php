<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Models\Workspace;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Stripe\StripeClient;

class AdminController extends Controller
{
    /**
     * List all workspaces with summary counts. Super-admin only.
     */
    public function workspaces(Request $request): JsonResponse
    {
        $workspaces = Workspace::with('owner:id,name,email')
            ->withCount(['users as members_count', 'contacts', 'campaigns'])
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($workspaces);
    }

    /**
     * Read-only view of a single workspace: members, counts, recent activity.
     */
    public function showWorkspace(Workspace $workspace): JsonResponse
    {
        $workspace->load([
            'owner:id,name,email',
            'workspaceUsers.user:id,name,email',
        ]);
        $workspace->loadCount(['contacts', 'campaigns', 'contactImports']);

        $members = $workspace->workspaceUsers->map(function ($wu) {
            return [
                'id' => $wu->id,
                'user' => $wu->user,
                'role' => $wu->role,
                'permissions' => $wu->effectivePermissions(),
                'permissions_overridden' => is_array($wu->permissions),
                'joined_at' => $wu->joined_at,
            ];
        });

        return response()->json([
            'workspace' => $workspace,
            'members' => $members,
        ]);
    }

    /**
     * List all platform users (super admins flagged separately).
     */
    public function users(Request $request): JsonResponse
    {
        $users = User::select([
                'id', 'name', 'email', 'is_super_admin', 'is_sales', 'referral_code', 'sales_person_id',
                'ses_domain', 'ses_configuration_set', 'created_at', 'last_active_at',
            ])
            ->withCount('ownedWorkspaces')
            ->with('salesPerson:id,name,email')
            ->orderBy('created_at', 'desc')
            ->get();

        return response()->json($users);
    }

    /**
     * Lightweight presence snapshot for polling: who is currently online
     * (dashboard open) plus each user's last activity timestamp. Super-admin only.
     */
    public function presence(Request $request): JsonResponse
    {
        $users = User::select(['id', 'last_active_at'])->get();

        $threshold = now()->subSeconds(User::PRESENCE_WINDOW_SECONDS);
        $onlineCount = $users->filter(
            fn ($u) => $u->last_active_at !== null && $u->last_active_at->gt($threshold)
        )->count();

        return response()->json([
            'online_count' => $onlineCount,
            'window_seconds' => User::PRESENCE_WINDOW_SECONDS,
            'users' => $users->map(fn ($u) => [
                'id' => $u->id,
                'last_active_at' => $u->last_active_at,
            ])->values(),
        ]);
    }

    /**
     * Promote a user to super-admin (creates a new admin user — they already have an account).
     */
    public function promote(Request $request, User $user): JsonResponse
    {
        $user->is_super_admin = true;
        $user->save();

        return response()->json([
            'message' => "Granted super-admin to {$user->email}",
            'user' => $user->only(['id', 'name', 'email', 'is_super_admin']),
        ]);
    }

    public function demote(Request $request, User $user): JsonResponse
    {
        if ($request->user()->id === $user->id) {
            return response()->json([
                'message' => 'Cannot demote yourself; ask another super admin or use the artisan command',
            ], 400);
        }

        $user->is_super_admin = false;
        $user->save();

        return response()->json([
            'message' => "Revoked super-admin from {$user->email}",
            'user' => $user->only(['id', 'name', 'email', 'is_super_admin']),
        ]);
    }

    /**
     * Update a platform user's profile (name / email). Super-admin only.
     */
    public function updateUser(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'name'  => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email,' . $user->id,
        ]);

        $user->update($data);

        return response()->json([
            'message' => 'User updated',
            'user' => $user->only(['id', 'name', 'email', 'is_super_admin', 'created_at']),
        ]);
    }

    /**
     * Delete a platform user and their owned workspaces. Super-admin only.
     */
    public function destroyUser(Request $request, User $user): JsonResponse
    {
        if ($request->user()->id === $user->id) {
            return response()->json([
                'message' => 'Cannot delete your own account from the admin panel',
            ], 400);
        }

        if ($user->stripe_subscription_id) {
            try {
                (new StripeClient(config('services.stripe.secret')))
                    ->subscriptions
                    ->cancel($user->stripe_subscription_id);
            } catch (\Throwable $e) {
                Log::warning('Stripe subscription cancel failed during user delete', [
                    'user_id' => $user->id,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        $email = $user->email;
        $ownedWorkspaces = $user->ownedWorkspaces()->count();

        $user->tokens()->delete();
        $user->delete();

        return response()->json([
            'message' => "Deleted user {$email}",
            'owned_workspaces_deleted' => $ownedWorkspaces,
        ]);
    }

    /**
     * Reset a platform user's password. Super-admin only.
     */
    public function updateUserPassword(Request $request, User $user): JsonResponse
    {
        $request->validate([
            'password' => 'required|string|min:8|confirmed',
        ]);

        $user->update([
            'password' => Hash::make($request->password),
        ]);

        return response()->json([
            'message' => "Password updated for {$user->email}",
        ]);
    }

    /**
     * Static catalog of all permission keys (for the frontend permissions editor).
     */
    public function permissionsCatalog(): JsonResponse
    {
        $labels = [];
        foreach (Permissions::all() as $key) {
            $labels[$key] = Permissions::label($key);
        }

        return response()->json([
            'permissions' => Permissions::all(),
            'groups' => Permissions::groups(),
            'labels' => $labels,
            'role_defaults' => [
                'owner' => Permissions::defaultsForRole('owner'),
                'admin' => Permissions::defaultsForRole('admin'),
                'member' => Permissions::defaultsForRole('member'),
            ],
        ]);
    }
}
