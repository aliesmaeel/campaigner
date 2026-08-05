<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->unsignedTinyInteger('best_send_hour')->nullable()->after('is_active');
            $table->unsignedSmallInteger('best_send_hour_samples')->default(0)->after('best_send_hour');
            $table->timestamp('best_send_hour_computed_at')->nullable()->after('best_send_hour_samples');
        });

        Schema::table('campaigns', function (Blueprint $table) {
            $table->boolean('optimize_send_time')->default(false)->after('timezone');
        });
    }

    public function down(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->dropColumn([
                'best_send_hour',
                'best_send_hour_samples',
                'best_send_hour_computed_at',
            ]);
        });

        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropColumn('optimize_send_time');
        });
    }
};
