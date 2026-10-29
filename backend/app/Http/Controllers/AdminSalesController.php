<?php

namespace App\Http\Controllers;

use App\Models\Commission;
use App\Models\User;
use App\Services\CommissionService;
use App\Services\ReferralAttributionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

class AdminSalesController extends Controller
{
    public function salesPeople(Request $request): JsonResponse
    {
        $frontend = rtrim(config('services.frontend.url'), '/');

        $people = User::query()
            ->where('is_sales', true)
            ->select(['id', 'name', 'email', 'referral_code', 'created_at'])
            ->withCount([
                'referredCustomers as referred_customers_count' => function ($q) {
                    $q->where(function ($inner) {
                        $inner->whereNull('subscription_status')
                            ->orWhereNotIn('subscription_status', ['canceled']);
                    });
                },
            ])
            ->orderBy('name')
            ->get()
            ->map(function (User $u) use ($frontend) {
                $pending = (int) $u->commissionsEarned()
                    ->where('status', Commission::STATUS_PENDING)
                    ->sum('amount_cents');
                $paid = (int) $u->commissionsEarned()
                    ->where('status', Commission::STATUS_PAID)
                    ->sum('amount_cents');

                return [
                    'id' => $u->id,
                    'name' => $u->name,
                    'email' => $u->email,
                    'referral_code' => $u->referral_code,
                    'referral_url' => $u->referral_code
                        ? "{$frontend}/signup?ref=".urlencode($u->referral_code)
                        : null,
                    'referred_customers_count' => $u->referred_customers_count,
                    'commission_pending_cents' => $pending,
                    'commission_paid_cents' => $paid,
                    'created_at' => $u->created_at,
                ];
            });

        return response()->json($people);
    }

    public function store(Request $request, ReferralAttributionService $referral): JsonResponse
    {
        $data = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email',
            'password' => 'required|string|min:8|confirmed',
            'referral_code' => [
                'nullable',
                'string',
                'max:64',
                'alpha_dash',
                Rule::unique('users', 'referral_code'),
            ],
        ]);

        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => Hash::make($data['password']),
            'email_verified_at' => Carbon::now(),
            'is_sales' => true,
            'referral_code' => null,
        ]);

        $code = $referral->normalizeCode($data['referral_code'] ?? null)
            ?? $referral->generateReferralCode($user->name, $user->id);

        $user->update(['referral_code' => $code]);

        return response()->json([
            'message' => "Created sales person {$user->email}",
            'user' => $user->fresh()->only(['id', 'name', 'email', 'is_sales', 'referral_code']),
        ], 201);
    }

    public function update(Request $request, User $user, ReferralAttributionService $referral): JsonResponse
    {
        if (! $user->is_sales) {
            return response()->json(['message' => 'User is not a sales person'], 422);
        }

        $data = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|max:255|unique:users,email,'.$user->id,
            'referral_code' => [
                'required',
                'string',
                'max:64',
                'alpha_dash',
                Rule::unique('users', 'referral_code')->ignore($user->id),
            ],
        ]);

        $user->update([
            'name' => $data['name'],
            'email' => $data['email'],
            'referral_code' => $referral->normalizeCode($data['referral_code']),
        ]);

        return response()->json([
            'message' => 'Sales person updated',
            'user' => $user->fresh()->only(['id', 'name', 'email', 'is_sales', 'referral_code']),
        ]);
    }

    public function promote(Request $request, ReferralAttributionService $referral): JsonResponse
    {
        $data = $request->validate([
            'user_id' => 'required|integer|exists:users,id',
            'referral_code' => [
                'nullable',
                'string',
                'max:64',
                'alpha_dash',
                Rule::unique('users', 'referral_code')->ignore($request->input('user_id')),
            ],
        ]);

        $user = User::findOrFail($data['user_id']);

        if ($user->is_sales) {
            return response()->json(['message' => 'User is already a sales person'], 422);
        }

        $code = $referral->normalizeCode($data['referral_code'] ?? null)
            ?? $user->referral_code
            ?? $referral->generateReferralCode($user->name, $user->id);

        // Ensure uniqueness if reusing existing code from another path
        if (User::query()->where('referral_code', $code)->where('id', '!=', $user->id)->exists()) {
            $code = $referral->generateReferralCode($user->name, $user->id);
        }

        $user->update([
            'is_sales' => true,
            'referral_code' => $code,
        ]);

        return response()->json([
            'message' => "Granted sales access to {$user->email}",
            'user' => $user->only(['id', 'name', 'email', 'is_sales', 'referral_code']),
        ]);
    }

    public function destroy(Request $request, User $user): JsonResponse
    {
        if (! $user->is_sales) {
            return response()->json(['message' => 'User is not a sales person'], 422);
        }

        $user->update(['is_sales' => false]);

        return response()->json([
            'message' => "Revoked sales access from {$user->email}",
            'user' => $user->only(['id', 'name', 'email', 'is_sales', 'referral_code']),
        ]);
    }

    /** @deprecated Prefer promote() / destroy() CRUD routes */
    public function promoteSales(Request $request, User $user, ReferralAttributionService $referral): JsonResponse
    {
        $request->merge(['user_id' => $user->id]);

        return $this->promote($request, $referral);
    }

    /** @deprecated Prefer destroy() CRUD route */
    public function demoteSales(Request $request, User $user): JsonResponse
    {
        return $this->destroy($request, $user);
    }

    public function updateReferralCode(Request $request, User $user, ReferralAttributionService $referral): JsonResponse
    {
        if (! $user->is_sales) {
            return response()->json(['message' => 'User is not a sales person'], 422);
        }

        $data = $request->validate([
            'referral_code' => [
                'required',
                'string',
                'max:64',
                'alpha_dash',
                Rule::unique('users', 'referral_code')->ignore($user->id),
            ],
        ]);

        $code = $referral->normalizeCode($data['referral_code']);
        $user->update(['referral_code' => $code]);

        return response()->json([
            'message' => 'Referral code updated',
            'user' => $user->only(['id', 'name', 'email', 'is_sales', 'referral_code']),
        ]);
    }

    public function assignSalesPerson(Request $request, User $user): JsonResponse
    {
        $data = $request->validate([
            'sales_person_id' => 'nullable|integer|exists:users,id',
        ]);

        $salesPersonId = $data['sales_person_id'] ?? null;

        if ($salesPersonId !== null) {
            if ((int) $salesPersonId === (int) $user->id) {
                return response()->json(['message' => 'A user cannot be their own sales person'], 422);
            }
            $sales = User::findOrFail($salesPersonId);
            if (! $sales->is_sales) {
                return response()->json(['message' => 'Assigned user is not a sales person'], 422);
            }
        }

        $user->update(['sales_person_id' => $salesPersonId]);

        $commissionsCreated = 0;
        if ($salesPersonId !== null) {
            try {
                $commissionsCreated = app(CommissionService::class)
                    ->syncPaidInvoicesForCustomer($user->fresh());
            } catch (\Throwable $e) {
                Log::warning('Commission backfill after sales assignment failed', [
                    'user_id' => $user->id,
                    'sales_person_id' => $salesPersonId,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        return response()->json([
            'message' => 'Sales person assignment updated',
            'user' => $user->fresh()->only(['id', 'name', 'email', 'sales_person_id']),
            'commissions_created' => $commissionsCreated,
        ]);
    }

    public function customers(User $user): JsonResponse
    {
        if (! $user->is_sales) {
            return response()->json(['message' => 'User is not a sales person'], 422);
        }

        $customers = $user->referredCustomers()
            ->select([
                'id', 'name', 'email', 'subscription_status', 'plan_id',
                'sales_person_id', 'created_at',
            ])
            ->with('plan:id,name')
            ->orderByDesc('created_at')
            ->get()
            ->map(function (User $c) use ($user) {
                $pending = (int) $c->commissionsAsCustomer()
                    ->where('sales_person_id', $user->id)
                    ->where('status', Commission::STATUS_PENDING)
                    ->sum('amount_cents');
                $paid = (int) $c->commissionsAsCustomer()
                    ->where('sales_person_id', $user->id)
                    ->where('status', Commission::STATUS_PAID)
                    ->sum('amount_cents');

                return [
                    'id' => $c->id,
                    'name' => $c->name,
                    'email' => $c->email,
                    'subscription_status' => $c->subscription_status,
                    'plan' => $c->plan,
                    'created_at' => $c->created_at,
                    'commission_pending_cents' => $pending,
                    'commission_paid_cents' => $paid,
                ];
            });

        return response()->json([
            'sales_person' => $user->only(['id', 'name', 'email', 'referral_code']),
            'customers' => $customers,
        ]);
    }

    public function removeCustomer(User $user, User $customer): JsonResponse
    {
        if (! $user->is_sales) {
            return response()->json(['message' => 'User is not a sales person'], 422);
        }

        if ((int) $customer->sales_person_id !== (int) $user->id) {
            return response()->json(['message' => 'Customer is not attributed to this sales person'], 422);
        }

        $customer->update(['sales_person_id' => null]);

        return response()->json([
            'message' => "Removed {$customer->email} from {$user->name}'s customers",
            'user' => $customer->fresh()->only(['id', 'name', 'email', 'sales_person_id']),
        ]);
    }

    public function commissions(Request $request): JsonResponse
    {
        $data = $request->validate([
            'sales_person_id' => 'nullable|integer|exists:users,id',
            'status' => 'nullable|string|in:pending,paid,void',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = Commission::query()
            ->with([
                'salesPerson:id,name,email',
                'customer:id,name,email',
            ])
            ->orderByDesc('created_at');

        if (! empty($data['sales_person_id'])) {
            $query->where('sales_person_id', $data['sales_person_id']);
        }
        if (! empty($data['status'])) {
            $query->where('status', $data['status']);
        }

        return response()->json(
            $query->paginate($data['per_page'] ?? 25)
        );
    }

    public function markPaid(Request $request, Commission $commission): JsonResponse
    {
        $data = $request->validate([
            'note' => 'nullable|string|max:2000',
        ]);

        if ($commission->status === Commission::STATUS_PAID) {
            return response()->json([
                'message' => 'Commission is already paid',
                'commission' => $commission,
            ]);
        }

        if ($commission->status === Commission::STATUS_VOID) {
            return response()->json(['message' => 'Void commissions cannot be marked paid'], 422);
        }

        $commission->markPaid($data['note'] ?? null);

        return response()->json([
            'message' => 'Commission marked paid',
            'commission' => $commission->fresh(),
        ]);
    }

    public function markPending(Request $request, Commission $commission): JsonResponse
    {
        if ($commission->status === Commission::STATUS_PENDING) {
            return response()->json([
                'message' => 'Commission is already pending',
                'commission' => $commission,
            ]);
        }

        if ($commission->status === Commission::STATUS_VOID) {
            return response()->json(['message' => 'Void commissions cannot be marked pending'], 422);
        }

        $commission->markPending();

        return response()->json([
            'message' => 'Commission marked pending',
            'commission' => $commission->fresh(),
        ]);
    }

    public function markPaidBulk(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer|exists:commissions,id',
            'note' => 'nullable|string|max:2000',
        ]);

        $updated = Commission::query()
            ->whereIn('id', $data['ids'])
            ->where('status', Commission::STATUS_PENDING)
            ->get();

        $note = $data['note'] ?? null;
        foreach ($updated as $commission) {
            $commission->markPaid($note);
        }

        return response()->json([
            'message' => 'Commissions marked paid',
            'updated_count' => $updated->count(),
        ]);
    }

    public function markPendingBulk(Request $request): JsonResponse
    {
        $data = $request->validate([
            'ids' => 'required|array|min:1',
            'ids.*' => 'integer|exists:commissions,id',
        ]);

        $updated = Commission::query()
            ->whereIn('id', $data['ids'])
            ->where('status', Commission::STATUS_PAID)
            ->get();

        foreach ($updated as $commission) {
            $commission->markPending();
        }

        return response()->json([
            'message' => 'Commissions marked pending',
            'updated_count' => $updated->count(),
        ]);
    }

    public function voidCommission(Request $request, Commission $commission): JsonResponse
    {
        if ($commission->status === Commission::STATUS_VOID) {
            return response()->json(['message' => 'Commission is already void'], 422);
        }

        $commission->markVoid();

        return response()->json([
            'message' => 'Commission voided',
            'commission' => $commission->fresh(),
        ]);
    }
}
