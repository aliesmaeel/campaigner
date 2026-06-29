<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_sends', function (Blueprint $table) {
            $table->string('sendable_type')->nullable()->after('id');
            $table->unsignedBigInteger('sendable_id')->nullable()->after('sendable_type');
            $table->foreignId('workspace_id')->nullable()->after('sendable_id')
                ->constrained()->nullOnDelete();
        });

        // Backfill: every existing send belonged to a campaign.
        DB::statement("UPDATE email_sends SET sendable_type = 'campaign', sendable_id = campaign_id");
        DB::statement('UPDATE email_sends es JOIN campaigns c ON c.id = es.campaign_id SET es.workspace_id = c.workspace_id');

        Schema::table('email_sends', function (Blueprint $table) {
            $table->dropForeign(['campaign_id']);
            $table->dropIndex(['campaign_id', 'status']);
            $table->dropColumn('campaign_id');

            $table->index(['sendable_type', 'sendable_id', 'status']);
            $table->index(['workspace_id', 'status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::table('email_sends', function (Blueprint $table) {
            $table->foreignId('campaign_id')->nullable()->after('id');
        });

        DB::statement("UPDATE email_sends SET campaign_id = sendable_id WHERE sendable_type = 'campaign'");

        Schema::table('email_sends', function (Blueprint $table) {
            $table->dropIndex(['sendable_type', 'sendable_id', 'status']);
            $table->dropConstrainedForeignId('workspace_id');
            $table->dropColumn(['sendable_type', 'sendable_id']);
            $table->index(['campaign_id', 'status']);
        });
    }
};
