<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->prepend(\App\Http\Middleware\RewriteCustomPagesHost::class);

        $middleware->alias([
            'workspace.auth' => \App\Http\Middleware\WorkspaceAuth::class,
            'workspace.permission' => \App\Http\Middleware\WorkspacePermission::class,
            'super.admin' => \App\Http\Middleware\EnsureSuperAdmin::class,
            'sales' => \App\Http\Middleware\EnsureSalesPerson::class,
            'rate.limit.forms' => \App\Http\Middleware\RateLimitFormSubmissions::class,
            'rate.limit.contact' => \App\Http\Middleware\RateLimitContactMessages::class,
            'rate.limit.assistant' => \App\Http\Middleware\RateLimitAssistantQueries::class,
            'rate.limit.public.assistant' => \App\Http\Middleware\RateLimitPublicAssistant::class,
            'set.demo.context' => \App\Http\Middleware\SetDemoContext::class,
            'demo.readonly' => \App\Http\Middleware\DemoReadOnly::class,
            'pages.host' => \App\Http\Middleware\ResolvePagesHost::class,
            'mcp.scope' => \App\Http\Middleware\EnsureMcpScope::class,
        ]);

        $middleware->priority([
            \Illuminate\Auth\Middleware\Authenticate::class,
            \Laravel\Sanctum\Http\Middleware\EnsureFrontendRequestsAreStateful::class,
            \App\Http\Middleware\SetDemoContext::class,
            \Illuminate\Routing\Middleware\SubstituteBindings::class,
        ]);

    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
