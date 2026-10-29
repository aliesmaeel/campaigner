<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Services\CommissionService;
use Illuminate\Console\Command;

class SyncSalesCommissions extends Command
{
    protected $signature = 'commissions:sync
                            {--customer= : Only sync this customer user id}
                            {--dry-run : List attributed customers without writing}';

    protected $description = 'Backfill sales commissions from paid Stripe invoices for attributed customers';

    public function handle(CommissionService $commissions): int
    {
        if ($this->option('dry-run')) {
            $query = User::query()
                ->whereNotNull('sales_person_id')
                ->whereNotNull('stripe_customer_id');

            if ($id = $this->option('customer')) {
                $query->whereKey((int) $id);
            }

            $rows = $query->get(['id', 'email', 'sales_person_id', 'stripe_customer_id']);
            $this->table(
                ['id', 'email', 'sales_person_id', 'stripe_customer_id'],
                $rows->map(fn (User $u) => [
                    $u->id,
                    $u->email,
                    $u->sales_person_id,
                    $u->stripe_customer_id,
                ])->all(),
            );
            $this->info('Dry run — '.$rows->count().' customer(s) would be synced.');

            return self::SUCCESS;
        }

        if ($id = $this->option('customer')) {
            $customer = User::find((int) $id);
            if (! $customer) {
                $this->error("Customer {$id} not found");

                return self::FAILURE;
            }
            $created = $commissions->syncPaidInvoicesForCustomer($customer);
            $this->info("Synced customer {$customer->email}: created {$created} commission(s).");

            return self::SUCCESS;
        }

        $result = $commissions->syncAllAttributedCustomers();
        $this->info("Synced {$result['customers']} customer(s); created {$result['created']} commission(s).");

        return self::SUCCESS;
    }
}
