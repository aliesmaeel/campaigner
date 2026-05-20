<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('next_plan_id')->nullable()->after('plan_id')->constrained('plans')->nullOnDelete();
            $table->timestamp('canceled_at')->nullable()->after('last_plan_change_at');
        });

        Schema::table('plans', function (Blueprint $table) {
            $table->boolean('is_default')->default(false)->after('is_active');
        });

        // Seed: mark the cheapest active plan as the default if any plans exist.
        $cheapest = DB::table('plans')->where('is_active', true)->orderBy('price_cents')->first();
        if ($cheapest) {
            DB::table('plans')->where('id', $cheapest->id)->update(['is_default' => true]);
        }
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropForeign(['next_plan_id']);
            $table->dropColumn(['next_plan_id', 'canceled_at']);
        });
        Schema::table('plans', function (Blueprint $table) {
            $table->dropColumn('is_default');
        });
    }
};
