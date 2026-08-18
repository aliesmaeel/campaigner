<?php

namespace App\Services;

use App\Models\User;
use App\Support\WorkspaceSending;
use Aws\Exception\AwsException;
use Aws\Ses\SesClient;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\Log;

class SesDomainVerificationService
{
    public function __construct(
        private SesTenantConfigurationService $tenantConfig,
        private SendingDomainDnsChecker $dnsChecker,
        private SendingDomainMxToolboxEnricher $mxEnricher,
    ) {}

    public function client(): SesClient
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');
        $region = config('services.ses.region', 'us-east-1');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException(
                'AWS credentials are not configured. Set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY in .env.'
            );
        }

        return new SesClient([
            'version' => 'latest',
            'region'  => $region,
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }

    /**
     * Start or refresh domain verification in SES (one domain per account).
     *
     * @return array{domain: string, verified: bool, verification_status: string, dns_records: array<int, array<string, string>>, dns_checks: array<string, mixed>}
     */
    public function startVerification(User $user, string $domain): array
    {
        $domain = WorkspaceSending::normalizeDomain($domain);

        if (!WorkspaceSending::isValidDomain($domain)) {
            throw new \InvalidArgumentException('Invalid domain name.');
        }

        WorkspaceSending::assertDomainAvailable($domain, $user);

        $client = $this->client();

        try {
            $client->verifyDomainIdentity(['Domain' => $domain]);
            $client->verifyDomainDkim(['Domain' => $domain]);
        } catch (AwsException $e) {
            Log::error('SES domain verification start failed', [
                'domain' => $domain,
                'error'  => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
            throw new \RuntimeException(
                'Could not start domain verification in Amazon SES: ' . ($e->getAwsErrorMessage() ?? $e->getMessage())
            );
        }

        try {
            $user->update([
                'ses_domain'   => $domain,
                'ses_verified' => false,
            ]);
        } catch (QueryException $e) {
            if ($this->isUniqueConstraintViolation($e)) {
                throw new \InvalidArgumentException(
                    'This domain is already connected to another SwiftCampaign account. '
                    . 'Use a domain you own, or contact support if you believe this is a mistake.'
                );
            }
            throw $e;
        }

        $this->provisionConfigurationSet($user);

        return $this->statusForUser($user->fresh());
    }

    /**
     * Poll SES and update user.ses_verified.
     *
     * @return array{domain: string|null, verified: bool, verification_status: string, dns_records: array<int, array<string, string>>, dns_checks: array<string, mixed>, ses_sender_email: ?string, ses_sender_name: ?string}
     */
    public function statusForUser(User $user): array
    {
        $domain = $user->ses_domain;

        if (!$domain) {
            return [
                'domain'              => null,
                'verified'            => false,
                'verification_status' => 'not_started',
                'dns_records'         => [],
                'dns_checks'          => [],
                'ses_sender_email'    => $user->ses_sender_email,
                'ses_sender_name'     => $user->ses_sender_name,
            ];
        }

        $client = $this->client();
        $status = 'Pending';
        $dkimTokens = [];

        try {
            $identity = $client->getIdentityVerificationAttributes([
                'Identities' => [$domain],
            ]);
            $attrs = $identity['VerificationAttributes'][$domain] ?? [];
            $status = $attrs['VerificationStatus'] ?? 'Pending';

            $dkim = $client->getIdentityDkimAttributes([
                'Identities' => [$domain],
            ]);
            $dkimAttrs = $dkim['DkimAttributes'][$domain] ?? [];
            $dkimTokens = $dkimAttrs['DkimTokens'] ?? [];
        } catch (AwsException $e) {
            Log::warning('SES domain status fetch failed', [
                'domain' => $domain,
                'error'  => $e->getAwsErrorMessage() ?? $e->getMessage(),
            ]);
        }

        $verified = strtoupper($status) === 'SUCCESS';

        // Shared SES account: never trust SES SUCCESS alone if another SwiftCampaign
        // account already owns this domain claim (blocks piggybacking).
        if ($verified && WorkspaceSending::domainClaimedByAnotherUser($domain, $user)) {
            Log::warning('SES domain verified in AWS but claimed by another user; denying local verification', [
                'user_id' => $user->id,
                'domain'  => $domain,
            ]);
            $verified = false;
            $status = 'Pending';
        }

        $wasVerified = (bool) $user->ses_verified;

        if ($user->ses_verified !== $verified) {
            $user->update(['ses_verified' => $verified]);
        }

        if ($verified && !$wasVerified) {
            $this->provisionConfigurationSet($user->fresh());
        }

        $dnsRecords = $this->buildDnsRecords($domain, $dkimTokens);
        $dnsResult = $this->dnsChecker->check($domain, $dnsRecords);
        $enriched = $this->mxEnricher->enrich($domain, $dkimTokens, $dnsResult);

        return [
            'domain'              => $domain,
            'verified'            => $verified,
            'verification_status' => strtolower($status),
            'dns_records'         => $enriched['dns_records'],
            'dns_checks'          => $enriched['dns_checks'],
            'mxtoolbox'           => $enriched['mxtoolbox'],
            'ses_sender_email'    => $user->ses_sender_email,
            'ses_sender_name'     => $user->ses_sender_name,
        ];
    }

    /**
     * @param  array<int, string>  $dkimTokens
     * @return array<int, array<string, string>>
     */
    private function buildDnsRecords(string $domain, array $dkimTokens): array
    {
        $records = [];

        try {
            $identity = $this->client()->getIdentityVerificationAttributes([
                'Identities' => [$domain],
            ]);
            $token = $identity['VerificationAttributes'][$domain]['VerificationToken'] ?? null;
            if ($token) {
                $records[] = [
                    'type'    => 'TXT',
                    'name'    => '_amazonses.' . $domain,
                    'value'   => $token,
                    'purpose' => 'Domain ownership (required)',
                ];
            }
        } catch (AwsException $e) {
            // Token may be unavailable until verifyDomainIdentity runs; still show DKIM rows.
        }

        foreach ($dkimTokens as $token) {
            $records[] = [
                'type'    => 'CNAME',
                'name'    => $token . '._domainkey.' . $domain,
                'value'   => $token . '.dkim.amazonses.com',
                'purpose' => 'DKIM signing (required)',
            ];
        }

        $records[] = [
            'type'    => 'TXT',
            'name'    => $domain,
            'value'   => 'v=spf1 include:amazonses.com ~all',
            'purpose' => 'SPF (recommended)',
        ];

        $records[] = [
            'type'    => 'TXT',
            'name'    => '_dmarc.' . $domain,
            'value'   => 'v=DMARC1; p=none; rua=mailto:dmarc-reports@' . $domain,
            'purpose' => 'DMARC (recommended)',
        ];

        return $records;
    }

    private function provisionConfigurationSet(User $user): void
    {
        try {
            $this->tenantConfig->provisionForUser($user);
        } catch (\Throwable $e) {
            Log::warning('SES configuration set provision failed', [
                'user_id' => $user->id,
                'error'   => $e->getMessage(),
            ]);
        }
    }

    private function isUniqueConstraintViolation(QueryException $e): bool
    {
        $sqlState = $e->errorInfo[0] ?? '';
        $driverCode = (int) ($e->errorInfo[1] ?? 0);
        // MySQL 1062 / Postgres 23505
        return $sqlState === '23505' || $driverCode === 1062 || str_contains(strtolower($e->getMessage()), 'unique');
    }
}
