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
            $table->boolean('is_test')->default(false);
            $table->json('audience_emails')->nullable();
            $table->index(['workspace_id', 'is_test']);
        });

        $driver = Schema::getConnection()->getDriverName();
        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags', 'emails') NOT NULL DEFAULT 'all'");
        }

        if ($driver === 'sqlite') {
            Schema::table('email_sends', function (Blueprint $table) {
                $table->unsignedBigInteger('contact_id')->nullable()->change();
            });
        } else {
            Schema::table('email_sends', function (Blueprint $table) {
                $table->dropForeign(['contact_id']);
            });
            Schema::table('email_sends', function (Blueprint $table) {
                $table->unsignedBigInteger('contact_id')->nullable()->change();
                $table->foreign('contact_id')->references('id')->on('contacts')->nullOnDelete();
            });
        }
    }

    public function down(): void
    {
        $driver = Schema::getConnection()->getDriverName();

        if ($driver === 'sqlite') {
            Schema::table('email_sends', function (Blueprint $table) {
                $table->unsignedBigInteger('contact_id')->nullable(false)->change();
            });
        } else {
            Schema::table('email_sends', function (Blueprint $table) {
                $table->dropForeign(['contact_id']);
            });
            Schema::table('email_sends', function (Blueprint $table) {
                $table->unsignedBigInteger('contact_id')->nullable(false)->change();
                $table->foreign('contact_id')->references('id')->on('contacts')->cascadeOnDelete();
            });
        }

        if ($driver === 'mysql') {
            DB::statement("ALTER TABLE campaigns MODIFY COLUMN audience_type ENUM('all', 'tags') NOT NULL DEFAULT 'all'");
        }

        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropIndex(['workspace_id', 'is_test']);
            $table->dropColumn(['is_test', 'audience_emails']);
        });
    }
};
