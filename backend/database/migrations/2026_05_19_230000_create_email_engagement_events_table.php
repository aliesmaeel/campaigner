<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('email_engagement_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('email_send_id')->nullable()->constrained('email_sends')->nullOnDelete();
            $table->foreignId('campaign_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->string('email');
            $table->string('ses_message_id')->nullable();
            $table->enum('event_type', ['open', 'click', 'spam_report', 'block']);
            $table->string('link_url', 2048)->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('occurred_at');
            $table->timestamps();

            $table->index(['campaign_id', 'event_type', 'occurred_at']);
            $table->index(['email_send_id', 'event_type']);
            $table->index('ses_message_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('email_engagement_events');
    }
};
