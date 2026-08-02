<?php

namespace App\Console\Commands;

use App\Services\DeliverabilityScoreService;
use Illuminate\Console\Command;

class SnapshotDeliverabilityScores extends Command
{
    protected $signature = 'deliverability:snapshot-scores';

    protected $description = 'Snapshot sender deliverability scores (SPF/DKIM/DMARC + bounce/complaint rates) for each sending domain';

    public function handle(DeliverabilityScoreService $scores): int
    {
        $count = $scores->snapshotAll();
        $this->info("Wrote {$count} deliverability score snapshot(s).");

        return self::SUCCESS;
    }
}
