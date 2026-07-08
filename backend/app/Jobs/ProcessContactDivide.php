<?php

namespace App\Jobs;

use App\Models\ContactDivide;
use App\Services\ContactDivideService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class ProcessContactDivide implements ShouldQueue
{
    use Queueable;

    public int $timeout = 3600;

    public int $tries = 1;

    public function __construct(public ContactDivide $divide) {}

    public function handle(ContactDivideService $service): void
    {
        try {
            $service->execute($this->divide);
        } catch (\Throwable $e) {
            Log::error('Contact divide failed', [
                'divide_id' => $this->divide->id,
                'workspace_id' => $this->divide->workspace_id,
                'error' => $e->getMessage(),
            ]);

            $this->divide->update([
                'status' => 'failed',
                'error' => $e->getMessage(),
                'completed_at' => now(),
            ]);

            throw $e;
        }
    }
}
