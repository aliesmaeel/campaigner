<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('newsletters', function (Blueprint $table) {
            $table->string('content_source', 16)->default('manual')->after('reply_to');
            $table->string('rss_feed_url', 2048)->nullable()->after('content_source');
            $table->unsignedTinyInteger('rss_max_items')->default(10)->after('rss_feed_url');
            $table->json('rss_seen_guids')->nullable()->after('rss_max_items');
        });
    }

    public function down(): void
    {
        Schema::table('newsletters', function (Blueprint $table) {
            $table->dropColumn(['content_source', 'rss_feed_url', 'rss_max_items', 'rss_seen_guids']);
        });
    }
};
