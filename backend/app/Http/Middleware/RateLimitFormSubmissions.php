<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RateLimitFormSubmissions
{
    public function __construct(private RateLimiter $rateLimiter) {}

    public function handle(Request $request, Closure $next): Response
    {
        $key = 'form-submit:' . ($request->ip() ?? 'unknown');

        if ($this->rateLimiter->tooManyAttempts($key, 500)) {
            return response()->json(['error' => 'Too many requests'], 429);
        }

        $this->rateLimiter->hit($key, 60);

        return $next($request);
    }
}
