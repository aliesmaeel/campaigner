<?php

namespace App\Console\Commands;

use App\Services\SendTimeOptimizationService;
use Illuminate\Console\Command;

class RefreshContactBestSendHours extends Command
{
    protected $signature = 'contacts:refresh-best-send-hours';

    protected $description = 'Recompute per-contact best send hours from historical email opens';

    public function handle(SendTimeOptimizationService $service): int
    {
        $updated = $service->refreshAll();
        $this->info("Updated best-send-hour fields on {$updated} contact row(s).");

        return self::SUCCESS;
    }
}
