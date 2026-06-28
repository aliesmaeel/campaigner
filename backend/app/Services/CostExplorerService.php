<?php

namespace App\Services;

use Aws\CostExplorer\CostExplorerClient;
use Aws\Exception\AwsException;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class CostExplorerService
{
    /**
     * Fetch the AWS unblended cost for a single billing month.
     *
     * @param  string  $month  Month in YYYY-MM format.
     * @return array{
     *     amount: float,
     *     unit: string,
     *     month: string,
     *     start: string,
     *     end: string,
     *     estimated: bool
     * }
     */
    public function monthlyCost(string $month): array
    {
        $start = CarbonImmutable::createFromFormat('Y-m', $month)->startOfMonth();
        $end = $start->addMonth();
        $now = CarbonImmutable::now();
        // The current (and any future) month is incomplete, so AWS figures are estimates.
        $estimated = $end->greaterThan($now);

        return Cache::remember("aws_cost_{$month}", 3600, function () use ($month, $start, $end, $estimated) {
            try {
                $result = $this->client()->getCostAndUsage([
                    'TimePeriod' => [
                        // Cost Explorer Start is inclusive, End is exclusive.
                        'Start' => $start->format('Y-m-d'),
                        'End'   => $end->format('Y-m-d'),
                    ],
                    'Granularity' => 'MONTHLY',
                    'Metrics'     => ['UnblendedCost'],
                ]);
            } catch (AwsException $e) {
                $message = $e->getAwsErrorMessage() ?? $e->getMessage();
                Log::warning('Cost Explorer GetCostAndUsage failed', [
                    'error' => $message,
                    'code'  => $e->getAwsErrorCode(),
                    'month' => $month,
                ]);
                throw new \RuntimeException('Could not fetch AWS cost data: ' . $message);
            }

            $cost = $result['ResultsByTime'][0]['Total']['UnblendedCost'] ?? null;

            return [
                'amount'    => (float) ($cost['Amount'] ?? 0),
                'unit'      => $cost['Unit'] ?? 'USD',
                'month'     => $month,
                'start'     => $start->format('Y-m-d'),
                'end'       => $end->format('Y-m-d'),
                'estimated' => $estimated,
            ];
        });
    }

    private function client(): CostExplorerClient
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException('AWS credentials are not configured.');
        }

        return new CostExplorerClient([
            'version'     => 'latest',
            // Cost Explorer is a global service only reachable via us-east-1.
            'region'      => 'us-east-1',
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }
}
