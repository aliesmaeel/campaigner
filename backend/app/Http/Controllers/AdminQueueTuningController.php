<?php

namespace App\Http\Controllers;

use App\Services\QueueCapacityPlanner;
use App\Support\HorizonTuning;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Log;

class AdminQueueTuningController extends Controller
{
    public function __construct(private QueueCapacityPlanner $planner) {}

    /**
     * Measured inputs: host RAM/CPU, real worker RSS, SES ceiling, and the
     * send rates actually achieved by past blasts.
     */
    public function show(): JsonResponse
    {
        return response()->json($this->planner->inputs());
    }

    /**
     * Server-side projection for a proposed plan. The UI mirrors this maths in
     * JS for instant slider feedback and calls this to confirm before saving.
     */
    public function project(Request $request): JsonResponse
    {
        $data = $request->validate([
            'mail_workers' => ['required', 'integer', 'min:1', 'max:' . HorizonTuning::MAX_PROCESSES_CEILING],
            'default_workers' => ['required', 'integer', 'min:1', 'max:' . HorizonTuning::MAX_PROCESSES_CEILING],
            'mail_memory_mb' => ['required', 'integer', 'min:64', 'max:' . HorizonTuning::MEMORY_CEILING_MB],
            'default_memory_mb' => ['required', 'integer', 'min:64', 'max:' . HorizonTuning::MEMORY_CEILING_MB],
            'campaign_size' => ['required', 'integer', 'min:0', 'max:10000000'],
            'seconds_per_email' => ['nullable', 'numeric', 'min:0.01', 'max:60'],
            'cpu_per_worker' => ['nullable', 'numeric', 'min:0.05', 'max:1'],
        ]);

        return response()->json($this->planner->project($data));
    }

    public function update(Request $request): JsonResponse
    {
        $rules = [];
        foreach (HorizonTuning::SUPERVISORS as $name) {
            $rules[$name] = ['required', 'array'];
            $rules["{$name}.maxProcesses"] = ['required', 'integer', 'min:1', 'max:' . HorizonTuning::MAX_PROCESSES_CEILING];
            $rules["{$name}.memory"] = ['required', 'integer', 'min:64', 'max:' . HorizonTuning::MEMORY_CEILING_MB];
            $rules["{$name}.nice"] = ['required', 'integer', 'min:0', 'max:19'];
        }

        $data = $request->validate($rules);
        $settings = HorizonTuning::update($data);

        Log::info('Horizon tuning updated', [
            'by' => $request->user()?->email,
            'settings' => $settings,
        ]);

        return response()->json([
            'settings' => $settings,
            'saved_at' => HorizonTuning::savedAt(),
            'message' => 'Saved. Restart the queue for it to take effect.',
        ]);
    }

    /**
     * Signal the Horizon master to shut down; the process manager (supervisor /
     * systemd, autorestart=true) starts a fresh master that re-reads the config
     * with the saved overrides applied. Without a process manager, nothing
     * comes back up — hence the explicit warning in the response.
     */
    public function apply(Request $request): JsonResponse
    {
        try {
            Artisan::call('horizon:terminate');
        } catch (\Throwable $e) {
            Log::error('Horizon terminate failed', ['error' => $e->getMessage()]);

            return response()->json([
                'message' => 'Could not signal Horizon: ' . $e->getMessage(),
            ], 500);
        }

        Log::warning('Horizon restart requested from admin panel', [
            'by' => $request->user()?->email,
        ]);

        return response()->json([
            'message' => 'Horizon is restarting. Workers reload with the new settings once your process manager brings the master back.',
        ]);
    }

    /**
     * Drop saved overrides and fall back to config/horizon.php.
     */
    public function reset(): JsonResponse
    {
        $settings = HorizonTuning::forget();

        return response()->json([
            'settings' => $settings,
            'message' => 'Reset to the values in config/horizon.php.',
        ]);
    }
}
