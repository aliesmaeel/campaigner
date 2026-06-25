<?php

namespace App\Services;

use Aws\Exception\AwsException;
use Aws\Ses\SesClient;
use Illuminate\Support\Facades\Log;

class SesQuotaService
{
    /**
     * Fetch the SES account-level sending quota for the rolling 24-hour window.
     *
     * @return array{
     *     daily_limit: float,
     *     sent: float,
     *     remaining: float,
     *     max_send_rate: float,
     *     region: string,
     *     unlimited: bool
     * }
     */
    public function quota(): array
    {
        try {
            $result = $this->client()->getSendQuota();
        } catch (AwsException $e) {
            $message = $e->getAwsErrorMessage() ?? $e->getMessage();
            Log::warning('SES GetSendQuota failed', ['error' => $message, 'code' => $e->getAwsErrorCode()]);
            throw new \RuntimeException('Could not fetch SES sending quota: ' . $message);
        }

        // SES returns Max24HourSend = -1 when the account has no sending limit.
        $dailyLimit = (float) ($result['Max24HourSend'] ?? 0);
        $sent = (float) ($result['SentLast24Hours'] ?? 0);
        $unlimited = $dailyLimit < 0;

        return [
            'daily_limit'   => $dailyLimit,
            'sent'          => $sent,
            'remaining'     => $unlimited ? -1 : max(0, $dailyLimit - $sent),
            'max_send_rate' => (float) ($result['MaxSendRate'] ?? 0),
            'region'        => config('services.ses.region', 'us-east-1'),
            'unlimited'     => $unlimited,
        ];
    }

    private function client(): SesClient
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');
        $region = config('services.ses.region', 'us-east-1');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException('AWS credentials are not configured.');
        }

        return new SesClient([
            'version'     => 'latest',
            'region'      => $region,
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }
}
