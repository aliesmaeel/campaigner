<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('newsletters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->onDelete('cascade');
            $table->foreignId('user_id')->constrained()->onDelete('cascade');
            $table->string('name');
            $table->string('subject');
            $table->string('from_name');
            $table->string('from_email');
            $table->string('reply_to')->nullable();
            $table->longText('content_html')->nullable();
            $table->json('content_json')->nullable();
            $table->enum('audience_type', ['all', 'tags'])->default('all');
            $table->json('audience_tag_ids')->nullable();

            $table->enum('frequency', ['weekly', 'monthly'])->default('weekly');
            $table->unsignedTinyInteger('day_of_week')->nullable();   // 0 (Sun) - 6 (Sat), weekly
            $table->unsignedTinyInteger('day_of_month')->nullable();  // 1 - 28, monthly
            $table->string('send_time', 5)->default('09:00');         // HH:MM (24h)
            $table->string('timezone')->default('UTC');

            $table->enum('status', ['active', 'paused'])->default('active');
            $table->timestamp('last_run_at')->nullable();
            $table->timestamp('next_run_at')->nullable()->index();
            $table->unsignedInteger('runs_count')->default(0);

            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('newsletters');
    }
};
