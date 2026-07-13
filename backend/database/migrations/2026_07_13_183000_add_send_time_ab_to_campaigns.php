<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->string('ab_type', 20)->nullable()->after('ab_enabled');
            $table->timestamp('scheduled_at_b')->nullable()->after('scheduled_at');
        });

        // Existing subject A/B campaigns → ab_type = subject
        DB::table('campaigns')
            ->where('ab_enabled', true)
            ->whereNull('ab_type')
            ->update(['ab_type' => 'subject']);
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropColumn(['ab_type', 'scheduled_at_b']);
        });
    }
};
