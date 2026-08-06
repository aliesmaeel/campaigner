<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('workflows', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('status', 20)->default('draft'); // draft|active|paused
            $table->string('trigger_type', 40);
            $table->json('trigger_config')->nullable();
            $table->string('from_name')->nullable();
            $table->string('from_email')->nullable();
            $table->string('reply_to')->nullable();
            $table->timestamps();

            $table->index(['workspace_id', 'status', 'trigger_type']);
        });

        Schema::create('workflow_steps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workflow_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('position');
            $table->string('type', 20); // delay|condition|action
            $table->json('config');
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['workflow_id', 'position']);
        });

        Schema::create('workflow_enrollments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workflow_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->json('trigger_context')->nullable();
            $table->unsignedSmallInteger('next_step_position')->default(1);
            $table->string('status', 30)->default('active'); // active|cancelled|completed|completed_skipped
            $table->timestamp('enrolled_at');
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['workflow_id', 'contact_id', 'status']);
            $table->index(['workspace_id', 'status']);
        });

        Schema::create('workflow_step_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workflow_enrollment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workflow_step_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 20); // queued|ran|skipped|failed
            $table->json('detail')->nullable();
            $table->timestamps();

            $table->index(['workflow_enrollment_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workflow_step_logs');
        Schema::dropIfExists('workflow_enrollments');
        Schema::dropIfExists('workflow_steps');
        Schema::dropIfExists('workflows');
    }
};
