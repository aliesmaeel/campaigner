<?php

namespace Tests\Feature;

use App\Models\Commission;
use App\Models\User;
use App\Services\CommissionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Mockery;
use Stripe\StripeClient;
use Tests\TestCase;

class SalesCommissionSyncTest extends TestCase
{
    use RefreshDatabase;

    public function test_record_from_invoice_stamps_created_at_from_invoice(): void
    {
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);

        $paidAt = 1720000000; // fixed unix timestamp
        $commission = app(CommissionService::class)->recordFromInvoice($customer, (object) [
            'id' => 'in_stamp_test',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_test',
            'created' => $paidAt,
            'status_transitions' => (object) ['paid_at' => $paidAt],
        ]);

        $this->assertNotNull($commission);
        $this->assertSame($paidAt, $commission->fresh()->created_at->timestamp);
        $this->assertSame(5250, $commission->amount_cents); // 50000 * 0.7 * 15%
    }

    public function test_sync_paid_invoices_creates_missing_commissions(): void
    {
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create([
            'sales_person_id' => $sales->id,
            'stripe_customer_id' => 'cus_sync_test',
        ]);

        $invoiceA = (object) [
            'id' => 'in_sync_a',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_a',
            'created' => 1_720_000_000,
        ];
        $invoiceB = (object) [
            'id' => 'in_sync_b',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_a',
            'created' => 1_722_000_000,
        ];

        $collection = new class([$invoiceA, $invoiceB]) {
            public function __construct(private array $items) {}

            public function autoPagingIterator(): \Generator
            {
                foreach ($this->items as $item) {
                    yield $item;
                }
            }
        };

        $invoicesApi = Mockery::mock();
        $invoicesApi->shouldReceive('all')
            ->once()
            ->with(Mockery::on(fn ($p) => ($p['customer'] ?? null) === 'cus_sync_test'
                && ($p['status'] ?? null) === 'paid'))
            ->andReturn($collection);

        $stripe = Mockery::mock(StripeClient::class);
        $stripe->invoices = $invoicesApi;

        $created = app(CommissionService::class)->syncPaidInvoicesForCustomer($customer, $stripe);

        $this->assertSame(2, $created);
        $this->assertSame(2, Commission::where('sales_person_id', $sales->id)->count());
        $this->assertSame(100000, (int) Commission::where('sales_person_id', $sales->id)->sum('payment_amount_cents'));
    }

    public function test_assign_sales_person_backfills_commissions(): void
    {
        $admin = User::factory()->create(['is_super_admin' => true]);
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create([
            'sales_person_id' => null,
            'stripe_customer_id' => 'cus_assign_test',
        ]);

        $this->mock(CommissionService::class, function ($mock) use ($customer) {
            $mock->shouldReceive('syncPaidInvoicesForCustomer')
                ->once()
                ->withArgs(function (User $u) use ($customer) {
                    return (int) $u->id === (int) $customer->id
                        && (int) $u->sales_person_id > 0;
                })
                ->andReturn(3);
        });

        $this->actingAsUser($admin)
            ->putJson("/api/admin/users/{$customer->id}/sales-person", [
                'sales_person_id' => $sales->id,
            ])
            ->assertOk()
            ->assertJsonPath('user.sales_person_id', $sales->id)
            ->assertJsonPath('commissions_created', 3);

        $this->assertSame($sales->id, $customer->fresh()->sales_person_id);
    }

    public function test_each_paid_invoice_creates_its_own_commission_row(): void
    {
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create(['sales_person_id' => $sales->id]);
        $svc = app(CommissionService::class);

        $first = $svc->recordFromInvoice($customer, (object) [
            'id' => 'in_renew_1',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_savoir',
            'created' => 1_720_000_000,
        ]);
        $second = $svc->recordFromInvoice($customer, (object) [
            'id' => 'in_renew_2',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_savoir',
            'created' => 1_722_592_000,
        ]);

        $this->assertNotNull($first);
        $this->assertNotNull($second);
        $this->assertNotSame($first->id, $second->id);
        $this->assertSame(2, Commission::where('customer_id', $customer->id)->count());
        $this->assertSame(2, Commission::where('sales_person_id', $sales->id)->where('status', 'pending')->count());
    }

    public function test_sync_is_idempotent(): void
    {
        $sales = User::factory()->salesPerson()->create();
        $customer = User::factory()->create([
            'sales_person_id' => $sales->id,
            'stripe_customer_id' => 'cus_idem',
        ]);

        Commission::create([
            'sales_person_id' => $sales->id,
            'customer_id' => $customer->id,
            'stripe_invoice_id' => 'in_idem',
            'amount_cents' => 5250,
            'payment_amount_cents' => 50000,
            'percentage' => 15,
            'currency' => 'usd',
            'status' => Commission::STATUS_PENDING,
        ]);

        $invoice = (object) [
            'id' => 'in_idem',
            'amount_paid' => 50000,
            'currency' => 'usd',
            'subscription' => 'sub_idem',
            'created' => 1_720_000_000,
        ];

        $collection = new class([$invoice]) {
            public function __construct(private array $items) {}

            public function autoPagingIterator(): \Generator
            {
                foreach ($this->items as $item) {
                    yield $item;
                }
            }
        };

        $invoicesApi = Mockery::mock();
        $invoicesApi->shouldReceive('all')->once()->andReturn($collection);
        $stripe = Mockery::mock(StripeClient::class);
        $stripe->invoices = $invoicesApi;

        $created = app(CommissionService::class)->syncPaidInvoicesForCustomer($customer, $stripe);

        $this->assertSame(0, $created);
        $this->assertSame(1, Commission::count());
    }
}
