<?php

namespace App\Console\Commands;

use App\Services\SesSuppressionSyncService;
use Illuminate\Console\Command;

class SyncSesSuppressions extends Command
{
    protected $signature = 'ses:sync-suppressions {--dry-run : Report what would change without writing}';

    protected $description = 'Import the SES account-level suppression list into email_suppressions and deactivate matching contacts';

    public function handle(SesSuppressionSyncService $sync): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $result = $sync->sync($dryRun);

        $prefix = $dryRun ? '[dry run] Would import' : 'Imported';
        $this->info("{$prefix} {$result['imported']} of {$result['ses_total']} SES suppressed address(es); "
            . "{$result['contacts_deactivated']} active contact(s) " . ($dryRun ? 'would be' : 'were') . ' deactivated.');

        return self::SUCCESS;
    }
}
