<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RateLimitAssistantQueries
{
    public function __construct(private RateLimiter $rateLimiter) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        $workspace = $request->route('workspace');
        $wsId = is_object($workspace) ? $workspace->id : ($workspace ?? 'unknown');
        $userId = $user?->id ?? $request->ip() ?? 'unknown';

        $max = max(1, (int) config('services.assistant.rate_limit_per_hour', 30));
        $key = "assistant-query:{$wsId}:{$userId}";

        if ($this->rateLimiter->tooManyAttempts($key, $max)) {
            $retry = $this->rateLimiter->availableIn($key);

            return response()->json([
                'message' => 'Too many assistant questions. Please try again later.',
                'retry_after_seconds' => $retry,
            ], 429);
        }

        $this->rateLimiter->hit($key, 3600);

        return $next($request);
    }
}
