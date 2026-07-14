<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->index(
                ['contact_id', 'event_type', 'occurred_at'],
                'email_engagement_events_contact_type_occurred_index'
            );
        });
    }

    public function down(): void
    {
        Schema::table('email_engagement_events', function (Blueprint $table) {
            $table->dropIndex('email_engagement_events_contact_type_occurred_index');
        });
    }
};
