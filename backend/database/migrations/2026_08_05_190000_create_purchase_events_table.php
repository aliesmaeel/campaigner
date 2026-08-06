<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchase_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->string('email');
            $table->unsignedInteger('amount_cents');
            $table->char('currency', 3);
            $table->string('order_id')->nullable();
            $table->timestamp('occurred_at');
            $table->string('source', 50)->default('zapier');
            $table->foreignId('workspace_api_key_id')->nullable()->constrained('workspace_api_keys')->nullOnDelete();
            $table->foreignId('attributed_campaign_id')->nullable()->constrained('campaigns')->nullOnDelete();
            $table->foreignId('attributed_click_event_id')->nullable()->constrained('email_engagement_events')->nullOnDelete();
            $table->json('raw_data')->nullable();
            $table->timestamps();

            $table->index(['workspace_id', 'email']);
            $table->index('attributed_campaign_id');
            $table->unique(['workspace_id', 'order_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchase_events');
    }
};
