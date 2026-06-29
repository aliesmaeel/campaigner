<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropForeign(['newsletter_id']);
            $table->dropIndex(['newsletter_id']);
            $table->dropColumn('newsletter_id');
        });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->foreignId('newsletter_id')->nullable()->after('user_id')
                ->constrained()->nullOnDelete();
            $table->index('newsletter_id');
        });
    }
};
