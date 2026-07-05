<?php

namespace App\Http\Middleware;

use App\Support\Demo;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SetDemoContext
{
    public function handle(Request $request, Closure $next): Response
    {
        Demo::activateContextIfDemoUser($request->user());

        return $next($request);
    }
}
