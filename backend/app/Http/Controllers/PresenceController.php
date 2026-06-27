<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PresenceController extends Controller
{
    /**
     * Heartbeat: stamp the authenticated user as active right now. Sent
     * periodically by the dashboard while its tab is open and visible.
     */
    public function ping(Request $request): JsonResponse
    {
        $request->user()->forceFill(['last_active_at' => now()])->saveQuietly();

        return response()->json(null, 204);
    }

    /**
     * Best-effort "going offline" signal fired when the dashboard tab is
     * closed or hidden. Stamps the last activity just outside the presence
     * window so the user flips to offline immediately rather than waiting
     * for the heartbeat timeout.
     */
    public function offline(Request $request): JsonResponse
    {
        $request->user()
            ->forceFill(['last_active_at' => now()->subSeconds(User::PRESENCE_WINDOW_SECONDS + 1)])
            ->saveQuietly();

        return response()->json(null, 204);
    }
}
