<?php

namespace App\Providers;

use App\Models\Campaign;
use App\Models\NewsletterRun;
use App\Models\User;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        //
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Stable morph aliases for the polymorphic `sendable` relation on
        // email_sends / email_engagement_events.
        Relation::enforceMorphMap([
            'campaign'       => Campaign::class,
            'newsletter_run' => NewsletterRun::class,
            'user'           => User::class,
        ]);
    }
}
