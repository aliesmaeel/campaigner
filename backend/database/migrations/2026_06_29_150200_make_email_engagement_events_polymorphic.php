<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->string('sendable_type')->nullable()->after('email_send_id');
            $table->unsignedBigInteger('sendable_id')->nullable()->after('sendable_type');
            $table->foreignId('workspace_id')->nullable()->after('sendable_id')
                ->constrained()->nullOnDelete();
        });

        DB::statement("UPDATE email_engagement_events SET sendable_type = 'campaign', sendable_id = campaign_id WHERE campaign_id IS NOT NULL");
        DB::statement('UPDATE email_engagement_events ev JOIN campaigns c ON c.id = ev.campaign_id SET ev.workspace_id = c.workspace_id');

        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->dropForeign(['campaign_id']);
            $table->dropIndex(['campaign_id', 'event_type', 'occurred_at']);
            $table->dropColumn('campaign_id');

            $table->index(['sendable_type', 'sendable_id', 'event_type', 'occurred_at'], 'eee_sendable_event_idx');
            $table->index(['workspace_id', 'event_type', 'occurred_at'], 'eee_workspace_event_idx');
        });
    }

    public function down(): void
    {
        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->foreignId('campaign_id')->nullable()->after('email_send_id');
        });

        DB::statement("UPDATE email_engagement_events SET campaign_id = sendable_id WHERE sendable_type = 'campaign'");

        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->dropIndex('eee_sendable_event_idx');
            $table->dropConstrainedForeignId('workspace_id');
            $table->dropColumn(['sendable_type', 'sendable_id']);
            $table->index(['campaign_id', 'event_type', 'occurred_at']);
        });
    }
};
