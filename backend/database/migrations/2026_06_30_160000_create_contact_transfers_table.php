<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contact_transfers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->onDelete('cascade');
            $table->foreignId('source_workspace_id')->constrained('workspaces')->onDelete('cascade');
            $table->foreignId('target_workspace_id')->constrained('workspaces')->onDelete('cascade');
            $table->enum('status', ['pending', 'processing', 'completed', 'failed'])->default('pending');
            $table->boolean('transfer_all')->default(true);
            $table->json('contact_ids')->nullable();
            $table->enum('on_duplicate', ['skip', 'merge'])->default('skip');
            $table->boolean('preserve_tags')->default(true);
            $table->integer('total_contacts')->default(0);
            $table->integer('processed_contacts')->default(0);
            $table->integer('transferred_count')->default(0);
            $table->integer('merged_count')->default(0);
            $table->integer('skipped_count')->default(0);
            $table->integer('failed_count')->default(0);
            $table->json('errors')->nullable();
            $table->text('error_message')->nullable();
            $table->timestamp('started_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_transfers');
    }
};
