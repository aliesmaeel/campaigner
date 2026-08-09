<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RateLimitPublicAssistant
{
    public function __construct(private RateLimiter $rateLimiter) {}

    public function handle(Request $request, Closure $next): Response
    {
        $max = max(1, (int) config('services.assistant.public_rate_limit_per_hour', 20));
        $key = 'public-assistant:'.($request->ip() ?? 'unknown');

        if ($this->rateLimiter->tooManyAttempts($key, $max)) {
            $retry = $this->rateLimiter->availableIn($key);

            return response()->json([
                'message' => 'Too many questions. Please try again later.',
                'retry_after_seconds' => $retry,
            ], 429);
        }

        $this->rateLimiter->hit($key, 3600);

        return $next($request);
    }
}
