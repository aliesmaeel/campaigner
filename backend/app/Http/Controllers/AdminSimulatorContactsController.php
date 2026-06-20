<?php

namespace App\Http\Controllers;

use App\Models\Workspace;
use App\Support\SimulatorEmailBuilder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AdminSimulatorContactsController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'workspace_id' => 'required|integer|exists:workspaces,id',
            'user_id'      => 'nullable|integer|exists:users,id',
            'base_email'   => 'required|email|max:255',
            'keyword'      => 'required|string|max:32|regex:/^[a-zA-Z0-9_]+$/',
            'start'        => 'required|integer|min:1|max:9999',
            'count'        => 'required|integer|min:1|max:100',
        ]);

        $workspace = Workspace::findOrFail($validated['workspace_id']);

        if (!empty($validated['user_id']) && (int) $workspace->owner_id !== (int) $validated['user_id']) {
            throw ValidationException::withMessages([
                'workspace_id' => ['The selected workspace does not belong to this user.'],
            ]);
        }

        $emails = SimulatorEmailBuilder::build(
            $validated['base_email'],
            $validated['keyword'],
            (int) $validated['start'],
            (int) $validated['count'],
        );

        $now = now();
        $rows = array_map(fn (string $email) => [
            'workspace_id'  => $workspace->id,
            'email'         => $email,
            'is_active'     => true,
            'subscribed_at' => $now,
            'created_at'    => $now,
            'updated_at'    => $now,
        ], $emails);

        $created = DB::table('contacts')->insertOrIgnore($rows);

        return response()->json([
            'created'  => $created,
            'skipped'  => count($emails) - $created,
            'emails'   => $emails,
            'workspace_id' => $workspace->id,
        ], 201);
    }
}
