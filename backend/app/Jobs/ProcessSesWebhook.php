<?php

namespace App\Jobs;

use App\Services\SesWebhookProcessor;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

class ProcessSesWebhook implements ShouldQueue
{
    use Queueable;

    public int $timeout = 60;

    public int $tries = 3;

    /** @param  array<string, mixed>  $payload */
    public function __construct(public array $payload) {}

    public function handle(SesWebhookProcessor $processor): void
    {
        $processor->handleNotification($this->payload);
    }
}
