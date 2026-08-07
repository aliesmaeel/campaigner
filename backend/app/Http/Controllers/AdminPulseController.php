<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;

class AdminPulseController extends Controller
{
    /**
     * Issue a one-time URL so the browser can open Pulse with a web session.
     * XHR cannot reliably set session cookies cross-origin (SPA on :3000, API on :8000).
     */
    public function pulseLaunchToken(Request $request): JsonResponse
    {
        $token = Str::random(64);

        Cache::put("pulse_launch:{$token}", $request->user()->id, now()->addMinutes(2));

        return response()->json([
            'url' => url("/admin/pulse-launch?launch={$token}"),
        ]);
    }

    public function pulseLaunchRedirect(Request $request): RedirectResponse
    {
        $token = (string) $request->query('launch', '');
        $userId = $token !== '' ? Cache::pull("pulse_launch:{$token}") : null;

        abort_unless($userId, 403);

        $user = User::find($userId);
        abort_unless($user?->isSuperAdmin(), 403);

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return redirect('/'.trim((string) config('pulse.path', 'pulse'), '/'));
    }
}
