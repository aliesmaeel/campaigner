<?php

namespace App\Http\Controllers;

use App\Models\ContactDataRequest;
use App\Models\Workspace;
use App\Services\GdprService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GdprController extends Controller
{
    public function __construct(private GdprService $gdprService) {}

    public function initiateAccess(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email',
            'workspace_id' => 'required|integer|exists:workspaces,id',
        ]);

        $workspace = Workspace::findOrFail($data['workspace_id']);

        $this->gdprService->initiateDataAccessRequest($workspace, $data['email']);

        return response()->json([
            'success' => true,
            'verification_sent_to' => $data['email'],
        ]);
    }

    public function initiateDeletion(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => 'required|email',
            'workspace_id' => 'required|integer|exists:workspaces,id',
        ]);

        $workspace = Workspace::findOrFail($data['workspace_id']);

        $this->gdprService->initiateDeleteRequest($workspace, $data['email']);

        return response()->json([
            'success' => true,
            'verification_sent_to' => $data['email'],
        ]);
    }

    public function verify(string $token): JsonResponse
    {
        $request = ContactDataRequest::where('verification_token', hash('sha256', $token))->first();

        if (! $request) {
            return response()->json(['error' => 'Invalid or expired token'], 404);
        }

        if ($request->request_type === 'access') {
            $data = $this->gdprService->completeDataAccessRequest($request, $token);

            if ($data === null) {
                return response()->json(['error' => 'Invalid or expired token'], 400);
            }

            return response()->json(['success' => true, 'data' => $data]);
        }

        $deleted = $this->gdprService->completeDeleteRequest($request, $token);

        if (! $deleted) {
            return response()->json(['error' => 'Invalid or expired token'], 400);
        }

        return response()->json(['success' => true, 'deleted' => true]);
    }

    public function verificationStatus(string $token): JsonResponse
    {
        $request = ContactDataRequest::where('verification_token', hash('sha256', $token))->first();

        if (! $request) {
            return response()->json(['error' => 'Not found'], 404);
        }

        return response()->json([
            'status' => $request->status,
            'request_type' => $request->request_type,
            'expires_at' => $request->expires_at,
        ]);
    }
}
