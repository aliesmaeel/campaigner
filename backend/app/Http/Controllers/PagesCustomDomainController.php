<?php

namespace App\Http\Controllers;

use App\Models\Workspace;
use App\Services\PagesCustomDomainService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use InvalidArgumentException;

class PagesCustomDomainController extends Controller
{
    public function __construct(private PagesCustomDomainService $domains) {}

    public function show(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.read');

        return response()->json($this->domains->status($workspace));
    }

    public function store(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');

        $request->validate([
            'domain' => 'required|string|max:255',
        ]);

        try {
            $status = $this->domains->start($workspace, $request->input('domain'));
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($status, 201);
    }

    public function check(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');

        try {
            $status = $this->domains->checkDns($workspace);
        } catch (InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($status);
    }

    public function destroy(Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'pages.write');

        return response()->json($this->domains->remove($workspace));
    }
}
