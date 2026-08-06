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
}
