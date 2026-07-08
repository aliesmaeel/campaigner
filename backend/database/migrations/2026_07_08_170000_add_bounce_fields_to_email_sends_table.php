<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_sends', function (Blueprint $table) {
            $table->string('bounce_type', 32)->nullable()->after('error');
            $table->string('bounce_sub_type', 64)->nullable()->after('bounce_type');

            $table->index(['status', 'bounce_type', 'bounce_sub_type'], 'email_sends_bounce_breakdown_idx');
        });
    }

    public function down(): void
    {
        Schema::table('email_sends', function (Blueprint $table) {
            $table->dropIndex('email_sends_bounce_breakdown_idx');
            $table->dropColumn(['bounce_type', 'bounce_sub_type']);
        });
    }
};
