<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessContactDivide;
use App\Models\ContactDivide;
use App\Models\Workspace;
use App\Services\ContactDivideService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class ContactDivideController extends Controller
{
    public function __construct(private ContactDivideService $service) {}

    public function preview(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.read');

        $validator = Validator::make($request->all(), [
            'segments' => 'required|integer|min:2|max:50',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        return response()->json(
            $this->service->preview($workspace, (int) $request->segments)
        );
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.write');

        $validator = Validator::make($request->all(), [
            'segments' => 'required|integer|min:2|max:50',
            'tag_prefix' => ['required', 'string', 'max:100', 'regex:/^[A-Za-z0-9][A-Za-z0-9 \-]*$/'],
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $total = $workspace->contacts()->count();
        if ($total === 0) {
            return response()->json([
                'message' => 'This workspace has no contacts to divide.',
            ], 422);
        }

        $inProgress = ContactDivide::where('workspace_id', $workspace->id)
            ->whereIn('status', ['queued', 'processing'])
            ->exists();

        if ($inProgress) {
            return response()->json([
                'message' => 'A divide is already in progress for this workspace. Please wait for it to finish.',
            ], 422);
        }

        $divide = $workspace->contactDivides()->create([
            'segments' => (int) $request->segments,
            'tag_prefix' => trim($request->tag_prefix),
            'status' => 'queued',
            'total_contacts' => $total,
        ]);

        ProcessContactDivide::dispatch($divide);

        return response()->json([
            'message' => 'Divide started successfully',
            'divide' => $divide,
        ], 201);
    }

    public function show(Workspace $workspace, ContactDivide $divide): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.read');

        if ($divide->workspace_id !== $workspace->id) {
            return response()->json(['message' => 'Divide not found'], 404);
        }

        return response()->json($divide);
    }
}
