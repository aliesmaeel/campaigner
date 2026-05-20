<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->foreignId('plan_id')->nullable()->after('subscription_plan')->constrained('plans')->nullOnDelete();
            $table->string('subscription_status')->nullable()->after('stripe_subscription_id'); // active, trialing, canceled, past_due
            $table->timestamp('current_period_end')->nullable()->after('subscription_status');
        });
    }

    public function down(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropForeign(['plan_id']);
            $table->dropColumn(['plan_id', 'subscription_status', 'current_period_end']);
        });
    }
};
