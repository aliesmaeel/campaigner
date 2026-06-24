<?php

namespace App\Console\Commands;

use App\Services\GdprService;
use Illuminate\Console\Command;

class ApplyGdprRetentionPolicies extends Command
{
    protected $signature = 'gdpr:apply-retention-policies';

    protected $description = 'Delete contacts matching active GDPR retention policies';

    public function handle(GdprService $gdprService): int
    {
        $deleted = $gdprService->applyRetentionPolicies();
        $this->info("Deleted {$deleted} contact(s) per retention policies.");

        return self::SUCCESS;
    }
}
