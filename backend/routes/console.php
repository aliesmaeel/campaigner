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

Schedule::command('billing:reconcile-overage')->hourly();

// Safety net: if a Stripe invoice.paid webhook is missed, still create sales commissions.
Schedule::command('commissions:sync')->hourly()->withoutOverlapping();

Schedule::command('horizon:snapshot')->everyFiveMinutes();

// Pulse Servers card — samples CPU/memory/storage on each beat.
Schedule::command('pulse:check')->everyMinute()->withoutOverlapping();

Schedule::call(function () {
    \App\Models\ContactDataRequest::where('expires_at', '<', now())
        ->where('status', 'pending')
        ->delete();
})->dailyAt('03:00');

Schedule::command('gdpr:apply-retention-policies')->dailyAt('02:00');

Schedule::command('deliverability:snapshot-scores')->dailyAt('04:00');

// Mirror the SES account-level suppression list so campaigns skip those addresses before sending.
Schedule::command('ses:sync-suppressions')->dailyAt('23:00')->withoutOverlapping();

// Refresh MXToolbox SPF/DKIM/DMARC cache for sending domains (page loads are cache-only).
Schedule::command('mxtoolbox:refresh-sending-domains')->hourly()->withoutOverlapping();

Schedule::command('contacts:refresh-best-send-hours')->dailyAt('04:30');

Schedule::command('demo:reset')->dailyAt('03:00');

// Dispatch recurring newsletters whose next run time has arrived.
Schedule::command('newsletters:dispatch-due')->everyMinute()->withoutOverlapping();

// Dispatch one-time scheduled campaigns whose scheduled_at has passed.
Schedule::command('campaigns:dispatch-scheduled')->everyMinute()->withoutOverlapping();
