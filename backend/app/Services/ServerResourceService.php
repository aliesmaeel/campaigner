<?php

namespace App\Services;

/**
 * Live host metrics (Linux /proc) used to size Horizon supervisors.
 *
 * Everything here is measured, never assumed: the tuning UI needs to say
 * "a worker really uses 78 MB", not "the config says 256".
 */
class ServerResourceService
{
    /** Horizon worker processes are identified by this argv fragment. */
    private const WORKER_NEEDLE = 'horizon:work';

    /** Master + per-supervisor coordinator processes. */
    private const OVERHEAD_NEEDLES = ['horizon:supervisor', 'artisan horizon'];

    /**
     * @return array{
     *     available: bool,
     *     memory: array{total_mb: int, available_mb: int, used_mb: int, swap_total_mb: int, swap_used_mb: int},
     *     cpu: array{cores: int, load_1: float, load_5: float, load_15: float},
     *     workers: array{count: int, total_rss_mb: int, avg_rss_mb: int, max_rss_mb: int, by_queue: array<string, int>},
     *     overhead_mb: int,
     *     baseline_mb: int
     * }
     */
    public function snapshot(): array
    {
        $mem = $this->memory();
        $workers = $this->workerProcesses();
        $overhead = $this->overheadMb();

        // Everything that is not a Horizon process: MySQL, Redis, PHP-FPM, nginx, OS.
        // This is the floor the queue has to share the box with.
        $baseline = max(0, $mem['used_mb'] - $workers['total_rss_mb'] - $overhead);

        return [
            'available' => $mem['total_mb'] > 0,
            'memory' => $mem,
            'cpu' => $this->cpu(),
            'workers' => $workers,
            'overhead_mb' => $overhead,
            'baseline_mb' => $baseline,
        ];
    }

    /**
     * @return array{total_mb: int, available_mb: int, used_mb: int, swap_total_mb: int, swap_used_mb: int}
     */
    private function memory(): array
    {
        $info = $this->parseMeminfo();

        $totalKb = $info['MemTotal'] ?? 0;
        $availKb = $info['MemAvailable'] ?? 0;
        $swapTotalKb = $info['SwapTotal'] ?? 0;
        $swapFreeKb = $info['SwapFree'] ?? 0;

        return [
            'total_mb' => intdiv($totalKb, 1024),
            'available_mb' => intdiv($availKb, 1024),
            'used_mb' => intdiv(max(0, $totalKb - $availKb), 1024),
            'swap_total_mb' => intdiv($swapTotalKb, 1024),
            'swap_used_mb' => intdiv(max(0, $swapTotalKb - $swapFreeKb), 1024),
        ];
    }

    /**
     * @return array<string, int> Field name => kB
     */
    private function parseMeminfo(): array
    {
        $raw = @file_get_contents('/proc/meminfo');
        if ($raw === false) {
            return [];
        }

        $out = [];
        foreach (explode("\n", $raw) as $line) {
            if (preg_match('/^(\w+):\s+(\d+)\s*kB/', $line, $m) === 1) {
                $out[$m[1]] = (int) $m[2];
            }
        }

        return $out;
    }

    /**
     * @return array{cores: int, load_1: float, load_5: float, load_15: float}
     */
    private function cpu(): array
    {
        $load = [0.0, 0.0, 0.0];
        $raw = @file_get_contents('/proc/loadavg');
        if ($raw !== false) {
            $parts = preg_split('/\s+/', trim($raw)) ?: [];
            $load = [(float) ($parts[0] ?? 0), (float) ($parts[1] ?? 0), (float) ($parts[2] ?? 0)];
        }

        return [
            'cores' => $this->cores(),
            'load_1' => $load[0],
            'load_5' => $load[1],
            'load_15' => $load[2],
        ];
    }

    private function cores(): int
    {
        $raw = @file_get_contents('/proc/cpuinfo');
        if ($raw === false) {
            return 1;
        }

        return max(1, substr_count($raw, 'processor'));
    }

    /**
     * Measured RSS of every live `horizon:work` process, split by queue.
     *
     * @return array{count: int, total_rss_mb: int, avg_rss_mb: int, max_rss_mb: int, by_queue: array<string, int>}
     */
    public function workerProcesses(): array
    {
        $rssMb = [];
        $byQueue = [];

        foreach ($this->procList() as [$pid, $cmdline]) {
            if (!str_contains($cmdline, self::WORKER_NEEDLE)) {
                continue;
            }

            $rss = $this->rssMb($pid);
            if ($rss === null) {
                continue;
            }

            $rssMb[] = $rss;

            // `--supervisor=host:supervisor-mail` is the reliable grouping key;
            // `--queue=` is a comma list and `--name=` is always "default".
            $queue = 'unknown';
            if (preg_match('/--supervisor=\S*?:?(supervisor-[\w-]+)/', $cmdline, $m) === 1) {
                $queue = $m[1];
            } elseif (preg_match('/--queue=([\w,-]+)/', $cmdline, $m) === 1) {
                $queue = $m[1];
            }
            $byQueue[$queue] = ($byQueue[$queue] ?? 0) + 1;
        }

        $count = count($rssMb);

        return [
            'count' => $count,
            'total_rss_mb' => (int) array_sum($rssMb),
            'avg_rss_mb' => $count > 0 ? (int) round(array_sum($rssMb) / $count) : 0,
            'max_rss_mb' => $count > 0 ? (int) max($rssMb) : 0,
            'by_queue' => $byQueue,
        ];
    }

    /**
     * RSS of the Horizon master and supervisor coordinators — fixed cost that
     * does not scale with maxProcesses, so it must not be counted per worker.
     */
    private function overheadMb(): int
    {
        $total = 0;

        foreach ($this->procList() as [$pid, $cmdline]) {
            if (str_contains($cmdline, self::WORKER_NEEDLE)) {
                continue;
            }

            foreach (self::OVERHEAD_NEEDLES as $needle) {
                if (str_contains($cmdline, $needle)) {
                    $total += $this->rssMb($pid) ?? 0;
                    break;
                }
            }
        }

        return $total;
    }

    /**
     * @return list<array{0: string, 1: string}> [pid, cmdline]
     */
    private function procList(): array
    {
        static $cache = null;
        if ($cache !== null) {
            return $cache;
        }

        $out = [];
        foreach (@scandir('/proc') ?: [] as $entry) {
            if (!ctype_digit($entry)) {
                continue;
            }

            $raw = @file_get_contents("/proc/{$entry}/cmdline");
            if ($raw === false || $raw === '') {
                continue;
            }

            $out[] = [$entry, str_replace("\0", ' ', $raw)];
        }

        return $cache = $out;
    }

    private function rssMb(string $pid): ?int
    {
        $raw = @file_get_contents("/proc/{$pid}/status");
        if ($raw === false) {
            return null;
        }

        if (preg_match('/^VmRSS:\s+(\d+)\s*kB/m', $raw, $m) !== 1) {
            return null;
        }

        return (int) round(((int) $m[1]) / 1024);
    }
}
