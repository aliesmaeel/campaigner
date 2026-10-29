<?php

namespace Tests\Feature;

use App\Models\Commission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SalesCommissionTest extends TestCase
{
    use RefreshDatabase;

    public function test_non_sales_user_cannot_access_dashboard(): void
    {
        $user = User::factory()->create(['is_sales' => false]);

        $this->actingAsUser($user)
            ->getJson('/api/sales/dashboard')
            ->assertForbidden();
    }

    public function test_sales_user_can_read_dashboard(): void
    {
        $sales = User::factory()->salesPerson()->create();

        $this->actingAsUser($sales)
            ->getJson('/api/sales/dashboard')
            ->assertOk()
            ->assertJsonStructure([
                'referral_code',
                'customers_count',
                'commission_pending_cents',
                'commission_paid_cents',
            ]);
    }

    public function test_sales_user_sees_pending_commission_total(): void
    {
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);

        Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_test_'.uniqid(),
            'amount_cents' => 1500,
            'payment_amount_cents' => 10000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PENDING,
        ]);

        $this->actingAsUser($sales)
            ->getJson('/api/sales/dashboard')
            ->assertOk()
            ->assertJsonPath('commission_pending_cents', 1500);
    }

    public function test_admin_can_toggle_commission_between_pending_and_paid(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);

        $commission = Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_toggle_'.uniqid(),
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PENDING,
        ]);

        $this->actingAsUser($admin)
            ->postJson("/api/admin/commissions/{$commission->id}/mark-paid")
            ->assertOk()
            ->assertJsonPath('commission.status', 'paid');

        $this->assertSame(Commission::STATUS_PAID, $commission->fresh()->status);
        $this->assertNotNull($commission->fresh()->paid_at);

        $this->actingAsUser($admin)
            ->postJson("/api/admin/commissions/{$commission->id}/mark-pending")
            ->assertOk()
            ->assertJsonPath('commission.status', 'pending');

        $this->assertSame(Commission::STATUS_PENDING, $commission->fresh()->status);
        $this->assertNull($commission->fresh()->paid_at);
    }

    public function test_admin_can_bulk_mark_pending(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);

        $a = Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_bulk_a_'.uniqid(),
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PAID,
            'paid_at' => now(),
        ]);
        $b = Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_bulk_b_'.uniqid(),
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PAID,
            'paid_at' => now(),
        ]);

        $this->actingAsUser($admin)
            ->postJson('/api/admin/commissions/mark-pending-bulk', ['ids' => [$a->id, $b->id]])
            ->assertOk()
            ->assertJsonPath('updated_count', 2);

        $this->assertSame(Commission::STATUS_PENDING, $a->fresh()->status);
        $this->assertSame(Commission::STATUS_PENDING, $b->fresh()->status);
    }
}
