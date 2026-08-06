<?php

namespace App\Http\Controllers;

use App\Services\PurchaseIngestService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PurchaseEventController extends Controller
{
    public function __construct(
        private PurchaseIngestService $ingest,
    ) {}

    public function store(Request $request): JsonResponse
    {
        // Zapier sends Accept: */* — force JSON so validation errors are not HTML redirects.
        $request->headers->set('Accept', 'application/json');

        $apiKey = $this->ingest->authenticateApiKey(
            $request->bearerToken(),
            $request->input('api_key'),
        );

        if (! $apiKey) {
            return response()->json(['error' => 'Invalid API key'], 401);
        }

        try {
            $result = $this->ingest->ingest($apiKey, $request->all());
        } catch (ValidationException $e) {
            return response()->json([
                'message' => 'Validation failed',
                'errors'  => $e->errors(),
            ], 422);
        }

        return response()->json($result['body'], $result['status']);
    }
}
