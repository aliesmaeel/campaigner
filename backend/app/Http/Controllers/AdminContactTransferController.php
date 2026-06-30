<?php

namespace App\Http\Controllers;

use App\Jobs\ProcessContactTransfer;
use App\Models\Contact;
use App\Models\ContactTransfer;
use App\Models\Workspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class AdminContactTransferController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $transfers = ContactTransfer::with([
            'sourceWorkspace:id,name,slug',
            'targetWorkspace:id,name,slug',
            'user:id,name,email',
        ])
            ->orderByDesc('created_at')
            ->limit(20)
            ->get();

        return response()->json($transfers);
    }

    public function store(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'source_workspace_id' => 'required|exists:workspaces,id',
            'target_workspace_id' => 'required|exists:workspaces,id|different:source_workspace_id',
            'transfer_all' => 'sometimes|boolean',
            'contact_ids' => 'required_without:transfer_all|array|min:1',
            'contact_ids.*' => 'integer',
            'on_duplicate' => 'sometimes|in:skip,merge',
            'preserve_tags' => 'sometimes|boolean',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $source = Workspace::findOrFail($request->source_workspace_id);
        $target = Workspace::findOrFail($request->target_workspace_id);
        $transferAll = $request->boolean('transfer_all', true);

        if ($transferAll) {
            $totalContacts = $source->contacts()->count();
        } else {
            $ids = $request->contact_ids;
            $totalContacts = $source->contacts()->whereIn('id', $ids)->count();

            if ($totalContacts !== count($ids)) {
                return response()->json([
                    'message' => 'Some contact IDs were not found in the source workspace',
                ], 422);
            }
        }

        if ($totalContacts === 0) {
            return response()->json([
                'message' => 'No contacts to transfer in the source workspace',
            ], 422);
        }

        $transfer = ContactTransfer::create([
            'user_id' => $request->user()->id,
            'source_workspace_id' => $source->id,
            'target_workspace_id' => $target->id,
            'transfer_all' => $transferAll,
            'contact_ids' => $transferAll ? null : $request->contact_ids,
            'on_duplicate' => $request->input('on_duplicate', 'skip'),
            'preserve_tags' => $request->boolean('preserve_tags', true),
            'total_contacts' => $totalContacts,
            'status' => 'pending',
        ]);

        ProcessContactTransfer::dispatch($transfer);

        return response()->json($transfer->load([
            'sourceWorkspace:id,name,slug',
            'targetWorkspace:id,name,slug',
        ]), 202);
    }

    public function show(ContactTransfer $transfer): JsonResponse
    {
        return response()->json($transfer->load([
            'sourceWorkspace:id,name,slug',
            'targetWorkspace:id,name,slug',
            'user:id,name,email',
        ]));
    }

    public function preview(Request $request): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'source_workspace_id' => 'required|exists:workspaces,id',
            'target_workspace_id' => 'required|exists:workspaces,id|different:source_workspace_id',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'message' => 'Validation failed',
                'errors' => $validator->errors(),
            ], 422);
        }

        $source = Workspace::findOrFail($request->source_workspace_id);
        $target = Workspace::findOrFail($request->target_workspace_id);

        $sourceCount = $source->contacts()->count();
        $sourceTagCount = $source->contactTags()->count();

        $duplicateCount = Contact::query()
            ->where('workspace_id', $source->id)
            ->whereIn('email', function ($query) use ($target) {
                $query->select('email')
                    ->from('contacts')
                    ->where('workspace_id', $target->id);
            })
            ->count();

        return response()->json([
            'source_contacts' => $sourceCount,
            'source_tags' => $sourceTagCount,
            'target_contacts' => $target->contacts()->count(),
            'duplicate_emails' => $duplicateCount,
        ]);
    }
}
