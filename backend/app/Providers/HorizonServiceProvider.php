<?php

namespace App\Providers;

use App\Models\User;
use Illuminate\Support\Facades\Gate;
use Laravel\Horizon\Horizon;
use Laravel\Horizon\HorizonApplicationServiceProvider;

class HorizonServiceProvider extends HorizonApplicationServiceProvider
{
    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        parent::boot();

        // Horizon::routeSmsNotificationsTo('15556667777');
        // Horizon::routeMailNotificationsTo('example@example.com');
        // Horizon::routeSlackNotificationsTo('slack-webhook-url', '#channel');
    }

    /**
     * Register the Horizon gate.
     *
     * This gate determines who can access Horizon in non-local environments.
     */
    protected function gate(): void
    {
        Gate::define('viewHorizon', function ($user = null) {
            // 1. If they happen to have a session, check if they are Super Admin
            if ($user && $user->isSuperAdmin()) {
                return true;
            }

            // 2. Otherwise, check if they passed the correct secret token in the URL
            $secureToken = config('app.horizon_secret'); // Loaded from config/app.php

            if ($secureToken && request()->query('secret') === $secureToken) {
                // Store it in a short-lived cookie or session so they don't lose access 
                // when clicking around different tabs inside the Horizon dashboard
                session(['horizon_authenticated' => true]);
                return true;
            }

            // 3. Keep access alive if they already validated the token on this browser session
            if (session('horizon_authenticated') === true) {
                return true;
            }

            return false;
        });
    }
}
