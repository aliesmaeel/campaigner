<?php

namespace App\Console\Commands;

use App\Jobs\RefreshMxToolboxForDomain;
use App\Models\User;
use App\Services\MxToolboxLookupService;
use App\Services\SesDomainVerificationService;
use Aws\Exception\AwsException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class RefreshMxToolboxSendingDomains extends Command
{
    protected $signature = 'mxtoolbox:refresh-sending-domains';

    protected $description = 'Queue MXToolbox SPF/DKIM/DMARC cache refreshes for all configured sending domains';

    public function handle(MxToolboxLookupService $mxToolbox, SesDomainVerificationService $ses): int
    {
        if (! $mxToolbox->isEnabled()) {
            $this->info('MXToolbox is disabled (no API key); nothing to refresh.');

            return self::SUCCESS;
        }

        $dispatched = 0;

        User::query()
            ->whereNotNull('ses_domain')
            ->where('ses_domain', '!=', '')
            ->orderBy('id')
            ->chunkById(50, function ($users) use ($ses, &$dispatched) {
                foreach ($users as $user) {
                    $domain = strtolower(rtrim((string) $user->ses_domain, '.'));
                    if ($domain === '') {
                        continue;
                    }

                    $tokens = $this->fetchDkimTokens($ses, $domain);
                    RefreshMxToolboxForDomain::dispatch($domain, $tokens);
                    $dispatched++;
                }
            });

        $this->info("Dispatched {$dispatched} MXToolbox refresh job(s).");

        return self::SUCCESS;
    }

    /**
     * @return list<string>
     */
    private function fetchDkimTokens(SesDomainVerificationService $ses, string $domain): array
    {
        try {
            $dkim = $ses->client()->getIdentityDkimAttributes([
                'Identities' => [$domain],
            ]);
            $tokens = $dkim['DkimAttributes'][$domain]['DkimTokens'] ?? [];

            return is_array($tokens) ? array_values(array_filter(array_map('strval', $tokens))) : [];
        } catch (AwsException|\Throwable $e) {
            Log::warning('MXToolbox refresh: DKIM token fetch failed', [
                'domain' => $domain,
                'error' => $e->getMessage(),
            ]);

            return [];
        }
    }
}
