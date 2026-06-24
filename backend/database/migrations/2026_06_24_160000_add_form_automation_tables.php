<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspace_api_keys', function (Blueprint $table) {
            if (! Schema::hasColumn('workspace_api_keys', 'submission_tag_ids')) {
                $table->json('submission_tag_ids')->nullable()->after('field_mapping');
            }
            if (! Schema::hasColumn('workspace_api_keys', 'lifecycle_from_name')) {
                $table->string('lifecycle_from_name')->nullable()->after('submission_tag_ids');
            }
            if (! Schema::hasColumn('workspace_api_keys', 'lifecycle_from_email')) {
                $table->string('lifecycle_from_email')->nullable()->after('lifecycle_from_name');
            }
            if (! Schema::hasColumn('workspace_api_keys', 'lifecycle_reply_to')) {
                $table->string('lifecycle_reply_to')->nullable()->after('lifecycle_from_email');
            }
        });

        if (! Schema::hasTable('form_lifecycle_steps')) {
            Schema::create('form_lifecycle_steps', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_api_key_id')->constrained()->cascadeOnDelete();
            $table->unsignedSmallInteger('position')->default(1);
            $table->string('name');
            $table->unsignedSmallInteger('delay_days')->default(0);
            $table->foreignId('email_template_id')->nullable()->constrained()->nullOnDelete();
            $table->string('subject');
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['workspace_api_key_id', 'position']);
            });
        }

        if (! Schema::hasTable('form_lifecycle_enrollments')) {
            Schema::create('form_lifecycle_enrollments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workspace_api_key_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->foreignId('form_submission_id')->nullable()->constrained()->nullOnDelete();
            $table->unsignedSmallInteger('next_step_position')->default(1);
            $table->string('status', 20)->default('active');
            $table->timestamp('enrolled_at')->useCurrent();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();

            $table->index(['contact_id', 'workspace_api_key_id', 'status'], 'form_lc_enroll_contact_key_status_idx');
            });
        }

        if (! Schema::hasTable('form_lifecycle_sends')) {
            Schema::create('form_lifecycle_sends', function (Blueprint $table) {
            $table->id();
            $table->foreignId('form_lifecycle_enrollment_id')->constrained()->cascadeOnDelete();
            $table->foreignId('form_lifecycle_step_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('status', 20)->default('queued');
            $table->string('ses_message_id')->nullable();
            $table->text('error')->nullable();
            $table->timestamp('scheduled_for')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->index(['form_lifecycle_enrollment_id', 'status'], 'form_lc_sends_enrollment_status_idx');
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('form_lifecycle_sends');
        Schema::dropIfExists('form_lifecycle_enrollments');
        Schema::dropIfExists('form_lifecycle_steps');

        Schema::table('workspace_api_keys', function (Blueprint $table) {
            $table->dropColumn([
                'submission_tag_ids',
                'lifecycle_from_name',
                'lifecycle_from_email',
                'lifecycle_reply_to',
            ]);
        });
    }
};
