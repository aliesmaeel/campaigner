<?php

use App\Http\Controllers\AdminHorizonController;
use App\Http\Controllers\AdminPulseController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\PublicLandingPageController;
use Illuminate\Support\Facades\Route;

$pagesDomain = config('services.campaigner.pages_domain', 'pages.swiftcampaign.net');

Route::domain('{pages_subdomain}.'.$pagesDomain)
    ->middleware('pages.host')
    ->group(function () {
        Route::get('/', [PublicLandingPageController::class, 'home']);
        Route::get('/{slug}', [PublicLandingPageController::class, 'show'])
            ->where('slug', '[a-z0-9]+(?:-[a-z0-9]+)*');
    });

Route::get('/', function () {
    return view('welcome');
});

// Passport redirects guests here from /oauth/authorize (route name 'login').
Route::get('/login', [AuthController::class, 'spaLogin'])->name('login');
// One-time bridge: SPA token -> web session -> back to /oauth/authorize.
Route::get('/auth/web-session', [AuthController::class, 'webSessionRedirect']);

Route::get('/admin/queue/horizon-launch', [AdminHorizonController::class, 'horizonLaunchRedirect']);
Route::get('/admin/pulse-launch', [AdminPulseController::class, 'pulseLaunchRedirect']);

// Clears Horizon/Pulse web session cookie. Path under /admin/queue so existing nginx ^~ /admin/queue proxies it.
Route::match(['get', 'post'], '/admin/queue/end-monitoring-session', [AuthController::class, 'endMonitoringSession']);
