<?php

namespace App\Console\Commands\Admin;

use App\Models\User;
use App\Services\SesTenantConfigurationService;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;

#[Signature('admin:provision-ses-config-sets')]
#[Description('Provision SES configuration sets for users with a sending domain')]
class ProvisionSesConfigSets extends Command
{
    public function handle(SesTenantConfigurationService $service): int
    {
        $users = User::query()
            ->where(function ($q) {
                $q->where('ses_verified', true)->orWhereNotNull('ses_domain');
            })
            ->get();

        if ($users->isEmpty()) {
            $this->info('No users with sending domains found.');
            return self::SUCCESS;
        }

        $ok = 0;
        $failed = 0;

        foreach ($users as $user) {
            try {
                $name = $service->provisionForUser($user);
                $this->line("OK  {$user->email} → {$name}");
                $ok++;
            } catch (\Throwable $e) {
                $this->error("FAIL {$user->email}: {$e->getMessage()}");
                $failed++;
            }
        }

        $this->info("Done. {$ok} provisioned, {$failed} failed.");

        return $failed > 0 ? self::FAILURE : self::SUCCESS;
    }
}
