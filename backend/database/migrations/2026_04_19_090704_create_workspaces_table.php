<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('workspaces', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('slug')->unique();
            $table->foreignId('owner_id')->constrained('users')->onDelete('cascade');
            $table->string('logo_url')->nullable();
            
            // Billing
            $table->string('subscription_plan')->default('free');
            $table->string('stripe_customer_id')->nullable();
            $table->string('stripe_subscription_id')->nullable();
            
            // SES configuration
            $table->string('ses_sender_email')->nullable();
            $table->string('ses_sender_name')->nullable();
            $table->string('ses_domain')->nullable();
            $table->boolean('ses_verified')->default(false);
            
            $table->timestamps();
            
            $table->index('slug');
            $table->index('owner_id');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('workspaces');
    }
};
