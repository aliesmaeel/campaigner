<?php

namespace App\Http\Controllers;

use App\Models\Commission;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SalesController extends Controller
{
    public function dashboard(Request $request): JsonResponse
    {
        $sales = $this->salesUser($request);
        $frontend = rtrim(config('services.frontend.url'), '/');

        $monthStart = now()->startOfMonth();

        $pendingCents = (int) $sales->commissionsEarned()
            ->where('status', Commission::STATUS_PENDING)
            ->sum('amount_cents');
        $paidCents = (int) $sales->commissionsEarned()
            ->where('status', Commission::STATUS_PAID)
            ->sum('amount_cents');
        $monthlyRevenueCents = (int) $sales->commissionsEarned()
            ->where('created_at', '>=', $monthStart)
            ->sum('payment_amount_cents');

        $customers = $sales->referredCustomers()
            ->select(['id', 'name', 'email', 'subscription_status', 'plan_id', 'created_at', 'sales_person_id'])
            ->with('plan:id,name')
            ->orderByDesc('created_at')
            ->limit(50)
            ->get();

        $recent = $sales->commissionsEarned()
            ->with('customer:id,name,email')
            ->orderByDesc('created_at')
            ->limit(20)
            ->get();

        return response()->json([
            'referral_code' => $sales->referral_code,
            'referral_url' => $sales->referral_code
                ? "{$frontend}/signup?ref=".urlencode($sales->referral_code)
                : null,
            'customers_count' => $sales->referredCustomers()
                ->where(function ($q) {
                    $q->whereNull('subscription_status')
                        ->orWhereNotIn('subscription_status', ['canceled']);
                })
                ->count(),
            'active_customers_count' => $sales->referredCustomers()
                ->whereIn('subscription_status', User::ACTIVE_SUBSCRIPTION_STATUSES)
                ->count(),
            'monthly_revenue_cents' => $monthlyRevenueCents,
            'commission_pending_cents' => $pendingCents,
            'commission_paid_cents' => $paidCents,
            'commission_percentage' => (int) config('commission.percentage', 15),
            'commission_base_rate' => (float) config('commission.base_rate', 0.7),
            'customers' => $customers,
            'recent_commissions' => $recent,
        ]);
    }

    public function commissions(Request $request): JsonResponse
    {
        $sales = $this->salesUser($request);

        $data = $request->validate([
            'status' => 'nullable|string|in:pending,paid,void',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = $sales->commissionsEarned()
            ->with('customer:id,name,email')
            ->orderByDesc('created_at');

        if (! empty($data['status'])) {
            $query->where('status', $data['status']);
        }

        return response()->json($query->paginate($data['per_page'] ?? 25));
    }

    private function salesUser(Request $request): User
    {
        return $request->user();
    }
}
