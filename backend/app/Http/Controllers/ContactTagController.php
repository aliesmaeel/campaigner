<?php

namespace App\Http\Controllers;

use App\Models\ContactTag;
use App\Models\Workspace;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

class ContactTagController extends Controller
{
    /**
     * Display a listing of tags for a workspace.
     */
    public function index(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $tags = $workspace->contactTags()
            ->withCount('contacts')
            ->orderBy('name')
            ->get();

        return response()->json($tags);
    }

    /**
     * Store a newly created tag.
     */
    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        $validator = Validator::make($request->all(), [
            'name' => [
                'required',
                'string',
                'max:255',
                Rule::unique('contact_tags')->where('workspace_id', $workspace->id)
            ],
            'color' => 'nullable|string|regex:/^#[a-fA-F0-9]{6}$/',
            'description' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        $tag = $workspace->contactTags()->create([
            'name' => $request->name,
            'color' => $request->color ?? '#6366f1',
            'description' => $request->description,
        ]);

        return response()->json($tag, 201);
    }

    /**
     * Display the specified tag.
     */
    public function show(Workspace $workspace, ContactTag $tag): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        if ($tag->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Tag not found'], 404);
        }

        return response()->json($tag->loadCount('contacts'));
    }

    /**
     * Update the specified tag.
     */
    public function update(Request $request, Workspace $workspace, ContactTag $tag): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        if ($tag->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Tag not found'], 404);
        }

        $validator = Validator::make($request->all(), [
            'name' => [
                'sometimes',
                'string',
                'max:255',
                Rule::unique('contact_tags')->where('workspace_id', $workspace->id)->ignore($tag->id)
            ],
            'color' => 'nullable|string|regex:/^#[a-fA-F0-9]{6}$/',
            'description' => 'nullable|string|max:500',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors()
            ], 422);
        }

        $tag->update($request->only(['name', 'color', 'description']));

        return response()->json($tag);
    }

    /**
     * Remove the specified tag.
     */
    public function destroy(Workspace $workspace, ContactTag $tag): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        if ($tag->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Tag not found'], 404);
        }

        // Check if tag is being used
        if ($tag->contacts()->exists()) {
            return response()->json([
                'message' => 'Cannot delete tag that is assigned to contacts'
            ], 422);
        }

        $tag->delete();

        return response()->json(['message' => 'Tag deleted successfully']);
    }

    /**
     * Get contacts for a specific tag.
     */
    public function contacts(Request $request, Workspace $workspace, ContactTag $tag): JsonResponse
    {
        $this->authorizeWorkspaceAccess($workspace);

        if ($tag->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Tag not found'], 404);
        }

        $contacts = $tag->contacts()
            ->orderBy('created_at', 'desc')
            ->paginate($request->get('per_page', 25));

        return response()->json($contacts);
    }

    /**
     * Authorize workspace access for the authenticated user.
     */
    private function authorizeWorkspaceAccess(Workspace $workspace): void
    {
        $user = auth()->user();

        if ($workspace->owner_id !== $user->id &&
            !$workspace->users()->where('user_id', $user->id)->exists()) {
            abort(403, 'Unauthorized access to workspace');
        }
    }
}
