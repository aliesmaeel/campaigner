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
            ->postJson("/api/admin/commissions/{$commission->id}/mark-paid", [
                'note' => 'Paid by bank transfer',
            ])
            ->assertOk()
            ->assertJsonPath('commission.status', 'paid')
            ->assertJsonPath('commission.note', 'Paid by bank transfer');

        $this->assertSame(Commission::STATUS_PAID, $commission->fresh()->status);
        $this->assertNotNull($commission->fresh()->paid_at);
        $this->assertSame('Paid by bank transfer', $commission->fresh()->note);

        $this->actingAsUser($admin)
            ->postJson("/api/admin/commissions/{$commission->id}/mark-pending")
            ->assertOk()
            ->assertJsonPath('commission.status', 'pending');

        $this->assertSame(Commission::STATUS_PENDING, $commission->fresh()->status);
        $this->assertNull($commission->fresh()->paid_at);
        $this->assertNull($commission->fresh()->note);
    }

    public function test_admin_can_bulk_mark_paid_with_shared_note(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);

        $a = Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_note_a_'.uniqid(),
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PENDING,
        ]);
        $b = Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_note_b_'.uniqid(),
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PENDING,
        ]);

        $this->actingAsUser($admin)
            ->postJson('/api/admin/commissions/mark-paid-bulk', [
                'ids' => [$a->id, $b->id],
                'note' => 'Q3 payout batch',
            ])
            ->assertOk()
            ->assertJsonPath('updated_count', 2);

        $this->assertSame(Commission::STATUS_PAID, $a->fresh()->status);
        $this->assertSame('Q3 payout batch', $a->fresh()->note);
        $this->assertSame('Q3 payout batch', $b->fresh()->note);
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
            'note' => 'old note',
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
        $this->assertNull($a->fresh()->note);
    }
}
