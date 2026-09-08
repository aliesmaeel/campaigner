<?php

namespace App\Providers;

use App\Models\User;
use App\Support\HorizonTuning;
use Illuminate\Support\Facades\Gate;
use Laravel\Horizon\Horizon;
use Laravel\Horizon\HorizonApplicationServiceProvider;

class HorizonServiceProvider extends HorizonApplicationServiceProvider
{
    public function boot(): void
    {
        parent::boot();

        // Layer admin-panel supervisor overrides onto config/horizon.php. The
        // master reads this once at boot, so a saved change needs
        // `horizon:terminate` (Admin -> Monitoring -> Queue tuning -> Apply).
        HorizonTuning::applyToConfig();

        // Horizon::routeSmsNotificationsTo('15556667777');
        // Horizon::routeMailNotificationsTo('example@example.com');
        // Horizon::routeSlackNotificationsTo('slack-webhook-url', '#channel');
    }

    /**
     * Register Horizon auth — no local-environment bypass.
     */
    protected function authorization(): void
    {
        $this->gate();

        Horizon::auth(function ($request) {
            return Gate::check('viewHorizon', [$request->user()]);
        });
    }

    /**
     * Super admins only (web session, e.g. via Admin → Monitoring → Horizon).
     */
    protected function gate(): void
    {
        Gate::define('viewHorizon', function (?User $user = null) {
            return $user?->isSuperAdmin() ?? false;
        });
    }
}
