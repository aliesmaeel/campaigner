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
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags', 'emails', 'segment') NOT NULL DEFAULT 'all'");
            DB::statement("ALTER TABLE newsletters MODIFY COLUMN audience_type ENUM('all', 'tags', 'segment') NOT NULL DEFAULT 'all'");
            DB::statement("ALTER TABLE newsletter_runs MODIFY COLUMN audience_type ENUM('all', 'tags', 'segment') NOT NULL DEFAULT 'all'");
        }

        Schema::table('campaigns', function (Blueprint $table) {
            $table->foreignId('audience_segment_id')
                ->nullable()
                ->after('audience_tag_ids')
                ->constrained('segments')
                ->nullOnDelete();
        });

        Schema::table('newsletters', function (Blueprint $table) {
            $table->foreignId('audience_segment_id')
                ->nullable()
                ->after('audience_tag_ids')
                ->constrained('segments')
                ->nullOnDelete();
        });

        Schema::table('newsletter_runs', function (Blueprint $table) {
            $table->foreignId('audience_segment_id')
                ->nullable()
                ->after('audience_tag_ids')
                ->constrained('segments')
                ->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('newsletter_runs', function (Blueprint $table) {
            $table->dropConstrainedForeignId('audience_segment_id');
        });

        Schema::table('newsletters', function (Blueprint $table) {
            $table->dropConstrainedForeignId('audience_segment_id');
        });

        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropConstrainedForeignId('audience_segment_id');
        });

        $driver = Schema::getConnection()->getDriverName();
        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags', 'emails') NOT NULL DEFAULT 'all'");
            DB::statement("ALTER TABLE newsletters MODIFY COLUMN audience_type ENUM('all', 'tags') NOT NULL DEFAULT 'all'");
            DB::statement("ALTER TABLE newsletter_runs MODIFY COLUMN audience_type ENUM('all', 'tags') NOT NULL DEFAULT 'all'");
        }
    }
};
