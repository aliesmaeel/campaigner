<?php

namespace App\Http\Controllers;

use App\Services\SesQuotaService;
use Illuminate\Http\JsonResponse;

class AdminEmailUsageController extends Controller
{
    public function __construct(private SesQuotaService $quota) {}

    /**
     * SES account-level daily (rolling 24h) sending usage for the super admin dashboard.
     */
    public function index(): JsonResponse
    {
        try {
            $quota = $this->quota->quota();
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }

        return response()->json($quota);
    }
}
