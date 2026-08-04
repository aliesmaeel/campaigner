<?php

namespace App\Http\Middleware;

use App\Models\Workspace;
use App\Support\Demo;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class DemoReadOnly
{
    /** @var list<string> */
    private const ALLOWED_MUTATIONS = [
        'api/presence/ping',
        'api/presence/offline',
        'api/auth/logout',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (!$user || !Demo::isDemoUser($user)) {
            return $next($request);
        }

        $path = trim($request->path(), '/');

        if (str_starts_with($path, 'api/admin')) {
            return response()->json(['message' => 'Not available in demo mode'], 403);
        }

        if (str_starts_with($path, 'api/billing') && ! $this->isAllowedBillingRead($request, $path)) {
            return response()->json(['message' => 'Not available in demo mode'], 403);
        }

        if (in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            if (! $this->isAllowedMutation($request, $path)) {
                return response()->json(['message' => 'Demo mode is read-only'], 403);
            }
        }

        $workspace = $request->route('workspace');
        if ($workspace instanceof Workspace && !Demo::isDemoWorkspace($workspace)) {
            return response()->json(['message' => 'Access denied to this workspace'], 403);
        }

        if ($request->isMethod('POST') && $path === 'api/workspaces') {
            return response()->json(['message' => 'Demo mode is read-only'], 403);
        }

        return $next($request);
    }

    private function isAllowedBillingRead(Request $request, string $path): bool
    {
        return $request->isMethod('GET') && $path === 'api/billing/status';
    }

    private function isAllowedMutation(Request $request, string $path): bool
    {
        return in_array($path, self::ALLOWED_MUTATIONS, true);
    }
}
