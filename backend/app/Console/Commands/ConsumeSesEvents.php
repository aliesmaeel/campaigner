<?php

namespace App\Console\Commands;

use App\Services\SesSqsConsumer;
use App\Services\SesSqsQueue;
use Illuminate\Console\Command;

class ConsumeSesEvents extends Command
{
    protected $signature = 'ses:consume-events {--once : Poll SQS once and exit}';

    protected $description = 'Poll the SES SQS queue and record opens, clicks, bounces, and other delivery events';

    public function handle(SesSqsQueue $queue, SesSqsConsumer $consumer): int
    {
        if (!$queue->configured()) {
            $this->warn('SES_SQS_QUEUE_URL is not set; SES events stay on the HTTPS webhook.');

            return self::SUCCESS;
        }

        if (!$queue->consumeAllowed()) {
            $this->error('Refusing to consume the SES SQS queue in this environment. Set SES_SQS_CONSUME=true only for a dedicated non-production queue.');

            return self::FAILURE;
        }

        $once = (bool) $this->option('once');

        do {
            $result = $consumer->pollOnce();
            if ($result['received'] > 0 || $once) {
                $this->info(sprintf(
                    'SES SQS: received %d, processed %d, failed %d, skipped %d',
                    $result['received'],
                    $result['processed'],
                    $result['failed'],
                    $result['skipped'],
                ));
            }
        } while (!$once);

        return self::SUCCESS;
    }
}
