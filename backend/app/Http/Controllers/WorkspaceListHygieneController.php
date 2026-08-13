<?php

namespace App\Http\Controllers;

use App\Models\Contact;
use App\Models\EmailSuppression;
use App\Models\Workspace;
use App\Services\BounceBreakdownService;
use App\Support\SoftBounceSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class WorkspaceListHygieneController extends Controller
{
    public function __construct(
        private BounceBreakdownService $bounces,
    ) {}

    public function show(Request $request, Workspace $workspace): JsonResponse
    {
        $this->authorizeWorkspace($workspace, 'contacts.read');

        $range = (string) $request->query('range', '1month');
        if (! in_array($range, ['1w', '1month'], true)) {
            $range = '1month';
        }

        $bounceSummary = $this->bounces->fetch(
            range: $range,
            tenant: 'workspace:' . $workspace->id,
        );

        $inactiveCount = Contact::query()
            ->where('workspace_id', $workspace->id)
            ->where('is_active', false)
            ->count();

        $suppressedCount = Contact::query()
            ->where('workspace_id', $workspace->id)
            ->whereExists(function ($q) {
                $q->select(DB::raw(1))
                    ->from('email_suppressions')
                    ->whereColumn('email_suppressions.email', 'contacts.email');
                EmailSuppression::constrainActive($q);
            })
            ->count();

        $softCoolDownCount = Contact::query()
            ->where('workspace_id', $workspace->id)
            ->whereExists(function ($q) {
                $q->select(DB::raw(1))
                    ->from('email_suppressions')
                    ->whereColumn('email_suppressions.email', 'contacts.email')
                    ->where('email_suppressions.reason', EmailSuppression::REASON_SOFT_BOUNCE);
                EmailSuppression::constrainActive($q);
            })
            ->count();

        $recentSuppressions = Contact::query()
            ->where('workspace_id', $workspace->id)
            ->join('email_suppressions', 'email_suppressions.email', '=', 'contacts.email')
            ->where(function ($q) {
                $q->whereNull('email_suppressions.expires_at')
                    ->orWhere('email_suppressions.expires_at', '>', now());
            })
            ->orderByDesc('email_suppressions.last_seen_at')
            ->limit(25)
            ->get([
                'contacts.email',
                'email_suppressions.reason',
                'email_suppressions.sub_type',
                'email_suppressions.diagnostic',
                'email_suppressions.last_seen_at',
                'email_suppressions.expires_at',
            ])
            ->map(fn ($row) => [
                'email' => $row->email,
                'reason' => $row->reason,
                'sub_type' => $row->sub_type,
                'diagnostic' => $row->diagnostic,
                'last_seen_at' => $row->last_seen_at
                    ? (is_string($row->last_seen_at)
                        ? $row->last_seen_at
                        : $row->last_seen_at->toIso8601String())
                    : null,
                'expires_at' => $row->expires_at
                    ? (is_string($row->expires_at)
                        ? $row->expires_at
                        : $row->expires_at->toIso8601String())
                    : null,
            ])
            ->all();

        return response()->json([
            'range' => $range,
            'inactive_contacts' => $inactiveCount,
            'suppressed_contacts' => $suppressedCount,
            'soft_bounce_cooldowns' => $softCoolDownCount,
            'bounces' => [
                'total' => $bounceSummary['total_bounces'] ?? 0,
                'by_type' => $bounceSummary['by_type'] ?? [],
                'recent' => $bounceSummary['recent'] ?? [],
            ],
            'recent_suppressions' => $recentSuppressions,
            'soft_bounce_settings' => SoftBounceSettings::get(),
            'advice' => (static function () {
                $s = SoftBounceSettings::get();

                return 'Hard bounces stay suppressed. Soft bounces pause sending for '
                    . $s['cooldown_days']
                    . ' days after '
                    . $s['threshold']
                    . '+ temporary failure(s) in '
                    . $s['window_days']
                    . ' days. Export inactive contacts before big sends.';
            })(),
        ]);
    }
}
