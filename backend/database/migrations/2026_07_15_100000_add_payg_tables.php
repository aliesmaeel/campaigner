<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('payg_enabled')->default(false)->after('canceled_at');
            $table->unsignedInteger('payg_spend_cap_cents')->nullable()->after('payg_enabled');
            $table->boolean('payg_overage_blocked')->default(false)->after('payg_spend_cap_cents');
        });

        Schema::create('usage_meters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('metric', 32); // emails_sent
            $table->timestamp('period_start');
            $table->timestamp('period_end');
            $table->unsignedInteger('included_quantity')->default(0);
            $table->unsignedInteger('used_quantity')->default(0);
            $table->unsignedInteger('overage_quantity')->default(0);
            $table->json('alerts_sent')->nullable(); // ["80","100","spend_cap"]
            $table->timestamps();

            $table->unique(['user_id', 'metric', 'period_start']);
            $table->index(['metric', 'period_end']);
        });

        Schema::create('overage_prices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('plan_id')->nullable()->constrained()->nullOnDelete();
            $table->string('metric', 32); // emails_sent
            $table->unsignedInteger('unit_price_cents');
            $table->string('currency', 8)->default('usd');
            $table->string('stripe_price_id')->nullable();
            $table->timestamps();

            $table->unique(['plan_id', 'metric']);
        });

        Schema::create('overage_charges', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->timestamp('period_start');
            $table->timestamp('period_end');
            $table->unsignedInteger('quantity')->default(0);
            $table->unsignedInteger('amount_cents')->default(0);
            $table->string('stripe_invoice_item_id')->nullable();
            $table->string('status', 16)->default('pending'); // pending / invoiced / failed
            $table->timestamps();

            $table->index(['user_id', 'status', 'period_start']);
            $table->index(['status', 'period_end']);
        });

        Schema::create('user_credits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->integer('amount_cents'); // positive = credit granted
            $table->string('reason', 32); // plan_conversion / manual_purchase
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_credits');
        Schema::dropIfExists('overage_charges');
        Schema::dropIfExists('overage_prices');
        Schema::dropIfExists('usage_meters');

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['payg_enabled', 'payg_spend_cap_cents', 'payg_overage_blocked']);
        });
    }
};
