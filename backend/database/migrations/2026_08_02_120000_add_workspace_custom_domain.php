<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->string('custom_domain', 255)->nullable()->unique()->after('pages_subdomain');
            $table->string('custom_domain_status', 32)->default('none')->after('custom_domain');
            $table->text('custom_domain_error')->nullable()->after('custom_domain_status');
            $table->timestamp('custom_domain_verified_at')->nullable()->after('custom_domain_error');
            $table->timestamp('ssl_expires_at')->nullable()->after('custom_domain_verified_at');
        });
    }

    public function down(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropColumn([
                'custom_domain',
                'custom_domain_status',
                'custom_domain_error',
                'custom_domain_verified_at',
                'ssl_expires_at',
            ]);
        });
    }
};
