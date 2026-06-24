<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Apply scheduled downgrades whose effective date has arrived.
// Runs every hour; idempotent and skips users that aren't due yet.
Schedule::command('billing:apply-pending-changes')->hourly();

Schedule::command('horizon:snapshot')->everyFiveMinutes();

Schedule::call(function () {
    \App\Models\ContactDataRequest::where('expires_at', '<', now())
        ->where('status', 'pending')
        ->delete();
})->dailyAt('03:00');

Schedule::command('gdpr:apply-retention-policies')->dailyAt('02:00');
