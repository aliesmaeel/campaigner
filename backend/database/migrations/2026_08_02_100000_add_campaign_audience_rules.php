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
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags', 'emails', 'segment', 'rules') NOT NULL DEFAULT 'all'");
        }

        Schema::table('campaigns', function (Blueprint $table) {
            $table->json('audience_rules')->nullable()->after('audience_segment_id');
        });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropColumn('audience_rules');
        });

        $driver = Schema::getConnection()->getDriverName();
        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags', 'emails', 'segment') NOT NULL DEFAULT 'all'");
        }
    }
};
