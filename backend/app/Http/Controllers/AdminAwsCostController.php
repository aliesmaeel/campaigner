<?php

namespace App\Http\Controllers;

use App\Services\CostExplorerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AdminAwsCostController extends Controller
{
    public function __construct(private CostExplorerService $costs) {}

    /**
     * AWS unblended cost for the requested billing month (defaults to current month).
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $month = $validated['month'] ?? now()->format('Y-m');

        try {
            $cost = $this->costs->monthlyCost($month);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }

        return response()->json($cost);
    }
}
