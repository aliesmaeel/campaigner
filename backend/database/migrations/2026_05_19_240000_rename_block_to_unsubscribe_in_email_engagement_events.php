<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::statement("ALTER TABLE email_engagement_events MODIFY event_type ENUM('open', 'click', 'spam_report', 'block', 'unsubscribe') NOT NULL");

        DB::table('email_engagement_events')
            ->where('event_type', 'block')
            ->update(['event_type' => 'unsubscribe']);

        DB::statement("ALTER TABLE email_engagement_events MODIFY event_type ENUM('open', 'click', 'spam_report', 'unsubscribe') NOT NULL");
    }

    public function down(): void
    {
        DB::statement("ALTER TABLE email_engagement_events MODIFY event_type ENUM('open', 'click', 'spam_report', 'block', 'unsubscribe') NOT NULL");

        DB::table('email_engagement_events')
            ->where('event_type', 'unsubscribe')
            ->update(['event_type' => 'block']);

        DB::statement("ALTER TABLE email_engagement_events MODIFY event_type ENUM('open', 'click', 'spam_report', 'block') NOT NULL");
    }
};
