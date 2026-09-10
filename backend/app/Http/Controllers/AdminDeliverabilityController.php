<?php

namespace App\Http\Controllers;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSuppression;
use App\Services\BounceBreakdownService;
use App\Services\CloudWatchMetricsService;
use App\Services\SesSuppressionSyncService;
use App\Support\SoftBounceSettings;
use Aws\Exception\AwsException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminDeliverabilityController extends Controller
{
    public function __construct(
        private CloudWatchMetricsService $metrics,
        private BounceBreakdownService $bounceBreakdown,
    ) {}

    public function campaigns(): JsonResponse
    {
        $campaigns = Campaign::query()
            ->select(['campaigns.id', 'campaigns.name', 'campaigns.workspace_id', 'campaigns.created_at'])
            ->whereExists(function ($query) {
                $query->select(DB::raw(1))
                    ->from('email_sends')
                    ->where('email_sends.sendable_type', (new Campaign)->getMorphClass())
                    ->whereColumn('email_sends.sendable_id', 'campaigns.id');
            })
            ->with('workspace:id,name,owner_id')
            ->orderByDesc('campaigns.created_at')
            ->get()
            ->map(fn (Campaign $c) => [
                'id'             => $c->id,
                'name'           => $c->name,
                'workspace_id'   => $c->workspace_id,
                'workspace_name' => $c->workspace?->name,
                'owner_id'       => $c->workspace?->owner_id,
            ]);

        return response()->json($campaigns);
    }

    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'statistic' => 'nullable|in:average,sum',
            'range'     => 'nullable|in:1h,3h,12h,1d,3d,1w,1month,custom',
            'start'     => 'nullable|date',
            'end'       => 'nullable|date',
            'tenant'    => 'nullable|string|max:64',
        ]);

        try {
            $data = $this->metrics->fetch(
                $validated['statistic'] ?? 'sum',
                $validated['range'] ?? '1d',
                $validated['start'] ?? null,
                $validated['end'] ?? null,
                $validated['tenant'] ?? null,
            );
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        } catch (\RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }

        return response()->json($data);
    }

    public function bounceBreakdown(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'range'  => 'nullable|in:1h,3h,12h,1d,3d,1w,1month,custom',
            'start'  => 'nullable|date',
            'end'    => 'nullable|date',
            'tenant' => 'nullable|string|max:64',
            'bounce_type' => 'nullable|string|max:64',
            'bounce_sub_type' => 'nullable|string|max:64',
            'suppressed' => 'nullable|in:all,yes,no',
        ]);

        try {
            $data = $this->bounceBreakdown->fetch(
                $validated['range'] ?? '1d',
                $validated['start'] ?? null,
                $validated['end'] ?? null,
                $validated['tenant'] ?? null,
                $validated['bounce_type'] ?? null,
                $validated['bounce_sub_type'] ?? null,
                $validated['suppressed'] ?? 'all',
            );
        } catch (\InvalidArgumentException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        return response()->json($data);
    }

    public function softBounceSettings(): JsonResponse
    {
        return response()->json(SoftBounceSettings::get());
    }

    public function updateSoftBounceSettings(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'threshold' => 'required|integer|min:1|max:100',
            'window_days' => 'required|integer|min:1|max:365',
            'cooldown_days' => 'required|integer|min:1|max:365',
        ]);

        return response()->json([
            'message' => 'Soft-bounce cool-down settings saved.',
            'settings' => SoftBounceSettings::update($validated),
        ]);
    }

    public function suppressEmail(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => 'required|email|max:255',
            'bounce_type' => 'nullable|string|max:64',
            'bounce_sub_type' => 'nullable|string|max:64',
            'diagnostic' => 'nullable|string|max:10000',
        ]);

        $email = EmailSuppression::normalizeEmail($validated['email']);
        $bounceType = $validated['bounce_type'] ?? null;
        $reason = $bounceType === 'Permanent' ? 'hard_bounce' : 'manual';
        $subType = $validated['bounce_sub_type'] ?? ($reason === 'manual' ? 'admin_bounce_suppress' : null);

        EmailSuppression::suppress(
            $email,
            $reason,
            $subType,
            $validated['diagnostic'] ?? null,
        );

        $contactsDeactivated = Contact::query()
            ->whereRaw('LOWER(TRIM(email)) = ?', [$email])
            ->where('is_active', true)
            ->update(['is_active' => false]);

        $suppression = EmailSuppression::query()->where('email', $email)->first();

        return response()->json([
            'message' => 'Email added to suppression list',
            'suppression' => $suppression,
            'contacts_deactivated' => $contactsDeactivated,
        ]);
    }

    public function suppressions(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => 'nullable|string|max:255',
            'reason' => 'nullable|in:hard_bounce,complaint,manual,soft_bounce',
            'source' => 'nullable|in:ses,app',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = EmailSuppression::query()
            ->orderByDesc('last_seen_at')
            ->orderByDesc('id');

        if (! empty($validated['search'])) {
            $term = addcslashes(EmailSuppression::normalizeEmail($validated['search']), '%_\\');
            $query->where('email', 'like', "%{$term}%");
        }
        if (! empty($validated['reason'])) {
            $query->where('reason', $validated['reason']);
        }
        if (($validated['source'] ?? null) === 'ses') {
            $query->where('sub_type', SesSuppressionSyncService::SUB_TYPE);
        } elseif (($validated['source'] ?? null) === 'app') {
            $query->where(fn ($q) => $q->whereNull('sub_type')
                ->orWhere('sub_type', '!=', SesSuppressionSyncService::SUB_TYPE));
        }

        $summary = [
            'total' => EmailSuppression::query()->count(),
            'active' => EmailSuppression::query()->active()->count(),
            'from_ses' => EmailSuppression::query()->where('sub_type', SesSuppressionSyncService::SUB_TYPE)->count(),
            'by_reason' => EmailSuppression::query()
                ->selectRaw('reason, count(*) as count')
                ->groupBy('reason')
                ->pluck('count', 'reason'),
        ];

        return response()->json(array_merge(
            $query->paginate($validated['per_page'] ?? 50)->toArray(),
            ['summary' => $summary],
        ));
    }

    public function syncSesSuppressions(SesSuppressionSyncService $sync): JsonResponse
    {
        try {
            $result = $sync->sync();
        } catch (AwsException $e) {
            return response()->json([
                'message' => 'SES sync failed: ' . ($e->getAwsErrorMessage() ?? $e->getMessage()),
            ], 502);
        }

        return response()->json([
            'message' => "Imported {$result['imported']} of {$result['ses_total']} SES suppressed address(es); "
                . "{$result['contacts_deactivated']} contact(s) deactivated.",
            'result' => $result,
        ]);
    }
}
