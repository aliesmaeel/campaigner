<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            $table->unsignedInteger('annual_price_cents')->nullable()->after('price_cents');
            $table->string('stripe_annual_price_id')->nullable()->after('stripe_price_id');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->string('billing_interval', 10)->default('month')->after('plan_id');
        });
    }

    public function down(): void
    {
        Schema::table('plans', function (Blueprint $table) {
            $table->dropColumn(['annual_price_cents', 'stripe_annual_price_id']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('billing_interval');
        });
    }
};
