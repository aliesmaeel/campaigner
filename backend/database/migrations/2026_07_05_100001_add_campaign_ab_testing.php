<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->boolean('ab_enabled')->default(false)->after('subject');
            $table->string('subject_b')->nullable()->after('ab_enabled');
            $table->unsignedTinyInteger('ab_split_percent')->default(50)->after('subject_b');
        });

        Schema::table('email_sends', function (Blueprint $table) {
            $table->char('ab_variant', 1)->nullable()->after('email');
        });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropColumn(['ab_enabled', 'subject_b', 'ab_split_percent']);
        });

        Schema::table('email_sends', function (Blueprint $table) {
            $table->dropColumn('ab_variant');
        });
    }
};
