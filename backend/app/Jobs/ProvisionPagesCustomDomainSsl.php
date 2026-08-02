<?php

namespace App\Jobs;

use App\Models\Workspace;
use App\Services\PagesCustomDomainService;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

class ProvisionPagesCustomDomainSsl implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function __construct(public int $workspaceId) {}

    public function handle(PagesCustomDomainService $service): void
    {
        $workspace = Workspace::query()->find($this->workspaceId);
        if (! $workspace || ! $workspace->custom_domain) {
            return;
        }

        if (! in_array($workspace->custom_domain_status, ['pending_ssl', 'error'], true)) {
            return;
        }

        try {
            $service->provisionSsl($workspace->fresh());
        } catch (\Throwable $e) {
            Log::error('ProvisionPagesCustomDomainSsl failed', [
                'workspace_id' => $this->workspaceId,
                'domain' => $workspace->custom_domain,
                'error' => $e->getMessage(),
            ]);
            $service->markError($workspace->fresh(), $e->getMessage());
            throw $e;
        }
    }
}
