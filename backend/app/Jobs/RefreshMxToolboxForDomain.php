<?php

namespace App\Jobs;

use App\Services\MxToolboxLookupService;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class RefreshMxToolboxForDomain implements ShouldQueue, ShouldBeUnique
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 60;

    /** Unique lock window so banner traffic cannot stampede MXToolbox. */
    public int $uniqueFor = 600;

    /**
     * @param  list<string>  $dkimTokens
     */
    public function __construct(
        public string $domain,
        public array $dkimTokens = [],
    ) {
        $this->domain = strtolower(rtrim($domain, '.'));
    }

    public function uniqueId(): string
    {
        return $this->domain;
    }

    public function handle(MxToolboxLookupService $mxToolbox): void
    {
        if (! $mxToolbox->isEnabled()) {
            return;
        }

        try {
            $mxToolbox->refreshEmailAuthChecks($this->domain, $this->dkimTokens);
        } catch (\Throwable $e) {
            Log::warning('MXToolbox domain refresh failed', [
                'domain' => $this->domain,
                'error' => $e->getMessage(),
            ]);
        }
    }
}
