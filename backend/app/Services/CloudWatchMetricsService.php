<?php

namespace App\Services;

use App\Models\EmailSend;
use App\Support\SimulatorEmailPatterns;
use Aws\CloudWatch\CloudWatchClient;
use Aws\Exception\AwsException;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class CloudWatchMetricsService
{
    private const METRIC_DEFS = [
        ['id' => 'bounce_rate', 'name' => 'Reputation bounce rate', 'metric' => 'Reputation.BounceRate', 'is_rate' => true, 'threshold' => ['warning' => 0.03, 'critical' => 0.05]],
        ['id' => 'complaint_rate', 'name' => 'Reputation complaint rate', 'metric' => 'Reputation.ComplaintRate', 'is_rate' => true, 'threshold' => ['warning' => 0.0005, 'critical' => 0.001]],
        ['id' => 'send', 'name' => 'Send', 'metric' => 'Send', 'is_rate' => false, 'threshold' => null],
        ['id' => 'delivery', 'name' => 'Delivery', 'metric' => 'Delivery', 'is_rate' => false, 'threshold' => null],
        ['id' => 'bounce', 'name' => 'Bounce', 'metric' => 'Bounce', 'is_rate' => false, 'threshold' => null],
        ['id' => 'complaint', 'name' => 'Complaint', 'metric' => 'Complaint', 'is_rate' => false, 'threshold' => null],
    ];

    public function fetch(
        string $statistic,
        string $range,
        ?string $start = null,
        ?string $end = null,
        ?string $tenant = null,
    ): array {
        $stat = strtolower($statistic) === 'average' ? 'Average' : 'Sum';
        [$startAt, $endAt] = $this->resolveWindow($range, $start, $end);
        $period = $this->resolvePeriod($startAt, $endAt);

        $campaignId = null;
        $workspaceId = null;
        $userId = null;

        if ($tenant && str_starts_with($tenant, 'campaign:')) {
            $campaignId = (int) substr($tenant, 9);
        } elseif ($tenant && str_starts_with($tenant, 'workspace:')) {
            $workspaceId = (int) substr($tenant, 10);
        } elseif ($tenant && str_starts_with($tenant, 'user:')) {
            $userId = (int) substr($tenant, 5);
        } elseif ($tenant) {
            throw new \InvalidArgumentException('Invalid tenant filter');
        }

        $data = $this->fetchFromDatabase(
            $campaignId,
            $workspaceId,
            $userId,
            $stat,
            $startAt,
            $endAt,
            $period,
            $range,
        );

        return $this->finalizeMetrics($data, $startAt, $endAt, $period);
    }

    private function finalizeMetrics(array $data, Carbon $startAt, Carbon $endAt, int $period): array
    {
        $data['metrics'] = $this->applyWeightedRateSummaries($data['metrics']);

        $reputation = $this->fetchCloudWatchReputation($startAt, $endAt, $period);
        if ($reputation !== null) {
            $data['metrics'] = $this->mergeMetricsById($data['metrics'], $reputation);
            $data['reputation_source'] = 'cloudwatch';
        } else {
            $data['reputation_source'] = 'database';
        }

        return $data;
    }

    /** @return array<int, array<string, mixed>>|null */
    private function fetchCloudWatchReputation(Carbon $startAt, Carbon $endAt, int $period): ?array
    {
        $defs = array_values(array_filter(self::METRIC_DEFS, fn ($d) => $d['is_rate']));

        try {
            $result = $this->fetchFromCloudWatch(
                'Average',
                $startAt,
                $endAt,
                $period,
                '1d',
                null,
                'cloudwatch',
                $defs,
            );
        } catch (\RuntimeException) {
            return null;
        }

        return $result['metrics'];
    }

    /** @param array<int, array<string, mixed>> $base */
    /** @param array<int, array<string, mixed>> $overrides */
    private function mergeMetricsById(array $base, array $overrides): array
    {
        $byId = [];
        foreach ($overrides as $metric) {
            $byId[$metric['id']] = $metric;
        }

        return array_map(
            fn (array $metric) => $byId[$metric['id']] ?? $metric,
            $base,
        );
    }

    /** Weighted period rates from count metrics (used when CloudWatch reputation is unavailable). */
    private function applyWeightedRateSummaries(array $metrics): array
    {
        $byId = collect($metrics)->keyBy('id');
        $sends = (float) ($byId['send']['summary']['value'] ?? 0);
        $bounces = (float) ($byId['bounce']['summary']['value'] ?? 0);
        $complaints = (float) ($byId['complaint']['summary']['value'] ?? 0);

        return array_map(function (array $metric) use ($sends, $bounces, $complaints) {
            if ($metric['id'] === 'bounce_rate') {
                $value = $sends > 0 ? $bounces / $sends : 0;
                $metric['summary'] = $this->rateSummary($value, 'bounce_rate');
            } elseif ($metric['id'] === 'complaint_rate') {
                $value = $sends > 0 ? $complaints / $sends : 0;
                $metric['summary'] = $this->rateSummary($value, 'complaint_rate');
            }

            return $metric;
        }, $metrics);
    }

    private function rateSummary(float $value, string $id): array
    {
        return [
            'value'     => $value,
            'formatted' => round($value * 100, $id === 'complaint_rate' ? 3 : 2) . '%',
        ];
    }

    private function fetchFromCloudWatch(
        string $stat,
        Carbon $startAt,
        Carbon $endAt,
        int $period,
        string $range,
        ?string $configurationSet,
        string $source,
        ?array $defs = null,
    ): array {
        $defs = $defs ?? self::METRIC_DEFS;
        $client = $this->client();
        $queries = [];
        foreach ($defs as $i => $def) {
            $metric = [
                'Namespace'  => 'AWS/SES',
                'MetricName' => $def['metric'],
            ];
            if ($configurationSet) {
                $metric['Dimensions'] = [
                    ['Name' => 'ConfigurationSet', 'Value' => $configurationSet],
                ];
            }
            $queries[] = [
                'Id'         => 'm' . $i,
                'MetricStat' => [
                    'Metric' => $metric,
                    'Period' => $period,
                    'Stat'   => $stat,
                ],
                'ReturnData' => true,
            ];
        }

        try {
            $result = $client->getMetricData([
                'StartTime'         => $startAt->toIso8601String(),
                'EndTime'           => $endAt->toIso8601String(),
                'MetricDataQueries' => $queries,
            ]);
        } catch (AwsException $e) {
            $message = $e->getAwsErrorMessage() ?? $e->getMessage();
            Log::warning('CloudWatch GetMetricData failed', ['error' => $message, 'code' => $e->getAwsErrorCode()]);
            throw new \RuntimeException('Could not fetch SES metrics from CloudWatch: ' . $message);
        }

        $byId = [];
        foreach ($result['MetricDataResults'] ?? [] as $row) {
            $byId[$row['Id']] = $row;
        }

        $metrics = [];
        foreach ($defs as $i => $def) {
            $row = $byId['m' . $i] ?? ['Timestamps' => [], 'Values' => []];
            $metrics[] = $this->formatMetric($def, $row['Timestamps'] ?? [], $row['Values'] ?? [], $stat);
        }

        return [
            'source'    => $source,
            'statistic' => strtolower($stat),
            'range'     => $range,
            'period'    => $period,
            'start'     => $startAt->toIso8601String(),
            'end'       => $endAt->toIso8601String(),
            'metrics'   => $metrics,
        ];
    }

    private function fetchFromDatabase(
        ?int $campaignId,
        ?int $workspaceId,
        ?int $userId,
        string $stat,
        Carbon $startAt,
        Carbon $endAt,
        int $period,
        string $range,
    ): array {
        $query = EmailSend::query()
            ->whereBetween('email_sends.created_at', [$startAt, $endAt]);

        if ($campaignId) {
            $query->where('email_sends.sendable_type', (new \App\Models\Campaign)->getMorphClass())
                ->where('email_sends.sendable_id', $campaignId);
        } elseif ($workspaceId) {
            $query->where('email_sends.workspace_id', $workspaceId);
        } elseif ($userId) {
            $query->join('workspaces', 'workspaces.id', '=', 'email_sends.workspace_id')
                ->where('workspaces.owner_id', $userId);
        }

        $bucketExpr = $this->bucketSql($period);
        $bounceSql = SimulatorEmailPatterns::bounceCountSql();
        $complaintSql = SimulatorEmailPatterns::complaintCountSql();
        $deliverySql = SimulatorEmailPatterns::deliveryCountSql();

        $rows = $query
            ->select([
                DB::raw("{$bucketExpr} as bucket"),
                DB::raw("{$deliverySql} as deliveries"),
                DB::raw("{$bounceSql} as bounces"),
                DB::raw("{$complaintSql} as complaints"),
                DB::raw('COUNT(*) as total'),
            ])
            ->groupBy('bucket')
            ->orderBy('bucket')
            ->get();

        $maps = [
            'send'           => [],
            'delivery'       => [],
            'bounce'         => [],
            'bounce_rate'    => [],
            'complaint'      => [],
            'complaint_rate' => [],
        ];

        foreach ($rows as $row) {
            $ts = Carbon::parse($row->bucket)->toIso8601String();
            $total = (int) $row->total;
            $bounces = (int) $row->bounces;
            $complaints = (int) $row->complaints;
            $deliveries = (int) $row->deliveries;
            $maps['send'][$ts] = $total;
            $maps['delivery'][$ts] = $deliveries;
            $maps['bounce'][$ts] = $bounces;
            $maps['complaint'][$ts] = $complaints;
            $maps['bounce_rate'][$ts] = $total > 0 ? $bounces / $total : 0;
            $maps['complaint_rate'][$ts] = $total > 0 ? $complaints / $total : 0;
        }

        $metrics = [];
        foreach (self::METRIC_DEFS as $def) {
            $timestamps = array_keys($maps[$def['id']]);
            $values = array_values($maps[$def['id']]);
            $useStat = $def['is_rate'] ? 'Average' : $stat;
            $metrics[] = $this->formatMetric($def, $timestamps, $values, $useStat);
        }

        return [
            'source'    => 'database',
            'statistic' => strtolower($stat),
            'range'     => $range,
            'period'    => $period,
            'start'     => $startAt->toIso8601String(),
            'end'       => $endAt->toIso8601String(),
            'metrics'   => $metrics,
        ];
    }

    private function formatMetric(array $def, array $timestamps, array $values, string $stat): array
    {
        $pairs = [];
        foreach ($timestamps as $i => $ts) {
            $pairs[] = [
                'timestamp' => Carbon::parse($ts)->toIso8601String(),
                'value'     => (float) ($values[$i] ?? 0),
            ];
        }

        usort($pairs, fn ($a, $b) => strcmp($a['timestamp'], $b['timestamp']));

        $vals = array_column($pairs, 'value');
        if ($stat === 'Average') {
            $summaryVal = count($vals) > 0 ? array_sum($vals) / count($vals) : 0;
        } else {
            $summaryVal = array_sum($vals);
        }

        return [
            'id'                => $def['id'],
            'name'              => $def['name'],
            'cloudwatch_metric' => $def['metric'],
            'summary'           => [
                'value'     => $summaryVal,
                'formatted' => $def['is_rate']
                    ? round($summaryVal * 100, $def['id'] === 'complaint_rate' ? 3 : 2) . '%'
                    : number_format($summaryVal),
            ],
            'datapoints'        => $pairs,
            'threshold'         => $def['threshold'],
        ];
    }

    private function resolveWindow(string $range, ?string $start, ?string $end): array
    {
        $endAt = $end ? Carbon::parse($end) : now();

        if ($range === 'custom') {
            if (!$start) {
                throw new \InvalidArgumentException('start is required for custom range');
            }
            return [Carbon::parse($start), $endAt];
        }

        $startAt = match ($range) {
            '1h'      => $endAt->copy()->subHour(),
            '3h'      => $endAt->copy()->subHours(3),
            '12h'     => $endAt->copy()->subHours(12),
            '1d'      => $endAt->copy()->subDay(),
            '3d'      => $endAt->copy()->subDays(3),
            '1w'      => $endAt->copy()->subWeek(),
            '1month'  => $endAt->copy()->subMonth(),
            default   => throw new \InvalidArgumentException('Invalid range'),
        };

        return [$startAt, $endAt];
    }

    private function resolvePeriod(Carbon $start, Carbon $end): int
    {
        $seconds = max(60, $end->diffInSeconds($start));
        $candidates = [300, 900, 1800, 3600, 10800, 21600, 86400];

        foreach (array_reverse($candidates) as $period) {
            if ($seconds / $period <= 36) {
                return $period;
            }
        }

        return 86400;
    }

    private function bucketSql(int $period): string
    {
        if (DB::connection()->getDriverName() === 'mysql') {
            $seconds = max(60, $period);
            return "FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(email_sends.created_at) / {$seconds}) * {$seconds})";
        }

        return "date_trunc('hour', email_sends.created_at)";
    }

    private function client(): CloudWatchClient
    {
        $key    = config('services.ses.key');
        $secret = config('services.ses.secret');
        $region = config('services.ses.region', 'us-east-1');

        if (empty($key) || empty($secret)) {
            throw new \RuntimeException('AWS credentials are not configured.');
        }

        return new CloudWatchClient([
            'version'     => 'latest',
            'region'      => $region,
            'credentials' => [
                'key'    => $key,
                'secret' => $secret,
            ],
        ]);
    }
}
