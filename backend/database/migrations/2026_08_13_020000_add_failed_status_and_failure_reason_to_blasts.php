<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = Schema::getConnection()->getDriverName();

        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN status ENUM('draft', 'scheduled', 'sending', 'sent', 'cancelled', 'failed') NOT NULL DEFAULT 'draft'");
            DB::statement("ALTER TABLE newsletter_runs MODIFY COLUMN status ENUM('draft', 'sending', 'sent', 'cancelled', 'failed') NOT NULL DEFAULT 'draft'");
        } else {
            // SQLite (tests): enums are stored as strings — no ALTER needed for new value.
        }

        Schema::table('campaigns', function (Blueprint $table) {
            if (! Schema::hasColumn('campaigns', 'failure_reason')) {
                $table->string('failure_reason', 500)->nullable()->after('status');
            }
        });

        Schema::table('newsletter_runs', function (Blueprint $table) {
            if (! Schema::hasColumn('newsletter_runs', 'failure_reason')) {
                $table->string('failure_reason', 500)->nullable()->after('status');
            }
        });
    }

    public function down(): void
    {
        $driver = Schema::getConnection()->getDriverName();

        if ($driver === 'mysql') {
            DB::table('campaigns')->where('status', 'failed')->update(['status' => 'draft']);
            DB::table('newsletter_runs')->where('status', 'failed')->update(['status' => 'draft']);
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN status ENUM('draft', 'scheduled', 'sending', 'sent', 'cancelled') NOT NULL DEFAULT 'draft'");
            DB::statement("ALTER TABLE newsletter_runs MODIFY COLUMN status ENUM('draft', 'sending', 'sent', 'cancelled') NOT NULL DEFAULT 'draft'");
        }

        Schema::table('campaigns', function (Blueprint $table) {
            if (Schema::hasColumn('campaigns', 'failure_reason')) {
                $table->dropColumn('failure_reason');
            }
        });

        Schema::table('newsletter_runs', function (Blueprint $table) {
            if (Schema::hasColumn('newsletter_runs', 'failure_reason')) {
                $table->dropColumn('failure_reason');
            }
        });
    }
};
