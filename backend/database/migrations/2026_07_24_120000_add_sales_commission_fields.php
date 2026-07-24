<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('is_sales')->default(false)->after('is_super_admin');
            $table->string('referral_code')->nullable()->unique()->after('is_sales');
            $table->foreignId('sales_person_id')->nullable()->after('referral_code')
                ->constrained('users')->nullOnDelete();
        });

        Schema::create('commissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('sales_person_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('customer_id')->constrained('users')->cascadeOnDelete();
            $table->string('stripe_invoice_id')->unique();
            $table->string('stripe_subscription_id')->nullable();
            $table->unsignedInteger('amount_cents');
            $table->unsignedInteger('payment_amount_cents');
            $table->unsignedTinyInteger('percentage');
            $table->string('currency', 10)->default('usd');
            $table->string('status', 20)->default('pending');
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();

            $table->index(['sales_person_id', 'status']);
            $table->index(['customer_id']);
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('commissions');

        Schema::table('users', function (Blueprint $table) {
            $table->dropConstrainedForeignId('sales_person_id');
            $table->dropColumn(['is_sales', 'referral_code']);
        });
    }
};
