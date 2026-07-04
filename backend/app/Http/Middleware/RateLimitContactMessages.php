<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Cache\RateLimiter;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class RateLimitContactMessages
{
    public function __construct(private RateLimiter $rateLimiter) {}

    public function handle(Request $request, Closure $next): Response
    {
        $key = 'contact-message:' . ($request->ip() ?? 'unknown');

        if ($this->rateLimiter->tooManyAttempts($key, 5)) {
            return response()->json(['error' => 'Too many messages. Please try again later.'], 429);
        }

        $this->rateLimiter->hit($key, 3600);

        return $next($request);
    }
}
