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
        $middleware->alias([
            'workspace.auth' => \App\Http\Middleware\WorkspaceAuth::class,
            'workspace.permission' => \App\Http\Middleware\WorkspacePermission::class,
            'super.admin' => \App\Http\Middleware\EnsureSuperAdmin::class,
            'rate.limit.forms' => \App\Http\Middleware\RateLimitFormSubmissions::class,
            'rate.limit.contact' => \App\Http\Middleware\RateLimitContactMessages::class,
        ]);

    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
