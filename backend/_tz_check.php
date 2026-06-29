<?php

use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Log;

$when = Carbon::parse('2026-06-30T14:30', 'Europe/London')->utc();
echo 'London 14:30 -> UTC: ' . $when->toIso8601String() . PHP_EOL;

$when2 = Carbon::parse('2026-06-30T14:30', 'Asia/Tokyo')->utc();
echo 'Tokyo  14:30 -> UTC: ' . $when2->toIso8601String() . PHP_EOL;

dispatch(function () {
    Log::info('horizon-test-ok-marker');
});
echo 'dispatched test job' . PHP_EOL;
