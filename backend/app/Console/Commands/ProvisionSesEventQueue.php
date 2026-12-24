<?php

namespace App\Console\Commands;

use App\Services\SesSqsProvisioner;
use Illuminate\Console\Command;

class ProvisionSesEventQueue extends Command
{
    protected $signature = 'ses:provision-event-queue';

    protected $description = 'Create the SES SQS queue and DLQ, allow SNS to publish, and subscribe the queue to ses-events';

    public function handle(SesSqsProvisioner $provisioner): int
    {
        try {
            $result = $provisioner->provision();
        } catch (\Throwable $e) {
            $this->error($e->getMessage());

            return self::FAILURE;
        }

        $this->info('SES SQS queue ready.');
        $this->line('SES_SQS_QUEUE_URL='.$result['queue_url']);
        $this->line('SES_SQS_DLQ_URL='.$result['dlq_url']);
        $this->line('queue_arn='.$result['queue_arn']);
        $this->line('subscription_arn='.($result['subscription_arn'] ?? 'pending'));

        return self::SUCCESS;
    }
}
