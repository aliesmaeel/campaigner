<?php

namespace App\Http\Controllers;

use App\Exceptions\AssistantTranslationException;
use App\Services\Assistant\PublicAssistantService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PublicAssistantController extends Controller
{
    public function query(Request $request, PublicAssistantService $assistant): JsonResponse
    {
        $validated = $request->validate([
            'question' => 'required|string|max:2000',
        ]);

        try {
            $payload = $assistant->answer($validated['question']);
        } catch (AssistantTranslationException $e) {
            $status = $e->getCode() >= 400 && $e->getCode() < 600 ? (int) $e->getCode() : 422;

            return response()->json([
                'message' => $e->getMessage(),
                'suggestion' => $e->suggestion,
            ], $status);
        }

        return response()->json($payload);
    }
}
