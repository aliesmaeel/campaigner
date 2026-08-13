<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_suppressions', function (Blueprint $table) {
            $table->timestamp('expires_at')->nullable()->after('last_seen_at')->index();
        });

        $driver = Schema::getConnection()->getDriverName();
        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE email_suppressions MODIFY reason ENUM('hard_bounce', 'complaint', 'manual', 'soft_bounce') NOT NULL");
        } else {
            // sqlite / others used in some environments — widen string column if needed
            Schema::table('email_suppressions', function (Blueprint $table) {
                $table->string('reason', 30)->change();
            });
        }
    }

    public function down(): void
    {
        DB::table('email_suppressions')->where('reason', 'soft_bounce')->delete();

        $driver = Schema::getConnection()->getDriverName();
        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE email_suppressions MODIFY reason ENUM('hard_bounce', 'complaint', 'manual') NOT NULL");
        }

        Schema::table('email_suppressions', function (Blueprint $table) {
            $table->dropColumn('expires_at');
        });
    }
};
