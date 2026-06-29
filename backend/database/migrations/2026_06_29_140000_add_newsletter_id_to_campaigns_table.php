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
            $table->foreignId('newsletter_id')->nullable()->after('user_id')
                ->constrained()->nullOnDelete();
            $table->index('newsletter_id');
        });

        // Backfill: link existing run campaigns to their newsletter using the
        // "{newsletter name} - {date}" naming convention used by materializeCampaign().
        DB::table('newsletters')->orderBy('id')->each(function ($newsletter) {
            DB::table('campaigns')
                ->whereNull('newsletter_id')
                ->where('workspace_id', $newsletter->workspace_id)
                ->where('name', 'like', str_replace(['%', '_'], ['\%', '\_'], $newsletter->name) . ' - %')
                ->update(['newsletter_id' => $newsletter->id]);
        });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropForeign(['newsletter_id']);
            $table->dropIndex(['newsletter_id']);
            $table->dropColumn('newsletter_id');
        });
    }
};
