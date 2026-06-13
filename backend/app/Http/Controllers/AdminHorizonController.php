<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Laravel\Horizon\Contracts\JobRepository;
use Laravel\Horizon\Contracts\MasterSupervisorRepository;
use Laravel\Horizon\Contracts\MetricsRepository;
use Laravel\Horizon\Contracts\SupervisorRepository;
use Laravel\Horizon\Jobs\RetryFailedJob;
use Laravel\Horizon\WaitTimeCalculator;

class AdminHorizonController extends Controller
{
    public function __construct(
        private JobRepository $jobs,
        private MetricsRepository $metrics,
    ) {}

    public function stats(): JsonResponse
    {
        $masters = app(MasterSupervisorRepository::class)->all();
        $wait = collect(app(WaitTimeCalculator::class)->calculate())->take(1);

        $status = 'inactive';
        if ($masters) {
            $status = collect($masters)->every(fn ($master) => $master->status === 'paused')
                ? 'paused'
                : 'running';
        }

        $supervisors = app(SupervisorRepository::class)->all();
        $processes = collect($supervisors)
            ->reduce(fn ($carry, $supervisor) => $carry + collect($supervisor->processes)->sum(), 0);

        $pausedMasters = $masters
            ? collect($masters)->filter(fn ($master) => $master->status === 'paused')->count()
            : 0;

        return response()->json([
            'failedJobs' => $this->jobs->countRecentlyFailed(),
            'jobsPerMinute' => $this->metrics->jobsProcessedPerMinute(),
            'pausedMasters' => $pausedMasters,
            'periods' => [
                'failedJobs' => config('horizon.trim.recent_failed', config('horizon.trim.failed')),
                'recentJobs' => config('horizon.trim.recent'),
            ],
            'processes' => $processes,
            'queueWithMaxRuntime' => $this->metrics->queueWithMaximumRuntime(),
            'queueWithMaxThroughput' => $this->metrics->queueWithMaximumThroughput(),
            'recentJobs' => $this->jobs->countRecent(),
            'status' => $status,
            'wait' => $wait,
        ]);
    }

    public function recentJobs(Request $request): JsonResponse
    {
        return $this->jobListResponse(
            $this->jobs->getRecent($request->query('starting_at', -1)),
            $this->jobs->countRecent(),
        );
    }

    public function pendingJobs(Request $request): JsonResponse
    {
        return $this->jobListResponse(
            $this->jobs->getPending($request->query('starting_at', -1)),
            $this->jobs->countPending(),
        );
    }

    public function failedJobs(Request $request): JsonResponse
    {
        $jobs = $this->jobs
            ->getFailed($request->query('starting_at', -1))
            ->map(fn ($job) => $this->formatJob($job, includeException: true));

        return response()->json([
            'jobs' => $jobs->take(25)->values(),
            'total' => $this->jobs->countFailed(),
        ]);
    }

    public function retry(string $id): JsonResponse
    {
        dispatch(new RetryFailedJob($id));

        return response()->json(['message' => 'Job queued for retry']);
    }

    /**
     * Issue a one-time URL so the browser can open Horizon with a web session.
     * XHR cannot reliably set session cookies cross-origin (SPA on :3000, API on :8000).
     */
    public function horizonLaunchToken(Request $request): JsonResponse
    {
        $token = Str::random(64);

        Cache::put("horizon_launch:{$token}", $request->user()->id, now()->addMinutes(2));

        return response()->json([
            'url' => url("/admin/queue/horizon-launch?launch={$token}"),
        ]);
    }

    public function horizonLaunchRedirect(Request $request): RedirectResponse
    {
        $token = (string) $request->query('launch', '');
        $userId = $token !== '' ? Cache::pull("horizon_launch:{$token}") : null;

        abort_unless($userId, 403);

        $user = User::find($userId);
        abort_unless($user?->isSuperAdmin(), 403);

        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return redirect('/horizon');
    }

    private function jobListResponse($jobs, int $total): JsonResponse
    {
        return response()->json([
            'jobs' => $jobs->map(fn ($job) => $this->formatJob($job))->take(25)->values(),
            'total' => $total,
        ]);
    }

    private function formatJob(object $job, bool $includeException = false): array
    {
        $payload = json_decode($job->payload ?? '{}', true) ?: [];
        $displayName = $payload['displayName']
            ?? $payload['data']['commandName']
            ?? class_basename($payload['job'] ?? 'unknown');

        $row = [
            'id' => $job->id ?? null,
            'name' => $displayName,
            'queue' => $job->queue ?? 'default',
            'status' => $job->status ?? null,
            'created_at' => isset($job->created_at) ? (int) $job->created_at : null,
            'completed_at' => isset($job->completed_at) ? (int) $job->completed_at : null,
            'runtime' => isset($job->runtime) ? (float) $job->runtime : null,
        ];

        if ($includeException && !empty($job->exception)) {
            $row['exception'] = mb_convert_encoding((string) $job->exception, 'UTF-8');
        }

        return $row;
    }
}
