<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->boolean('require_gdpr_consent')->default(true)->after('logo_url');
        });

        Schema::create('workspace_api_keys', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('key_hash', 64)->unique();
            $table->string('key_prefix', 12);
            $table->integer('rate_limit_daily')->default(1000);
            $table->integer('rate_limit_hourly')->default(100);
            $table->boolean('bypass_rate_limiting')->default(false);
            $table->json('whitelisted_ips')->nullable();
            $table->json('field_mapping')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('last_used_at')->nullable();
            $table->timestamps();

            $table->index(['workspace_id', 'is_active']);
        });

        Schema::create('form_submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('workspace_api_key_id')->nullable()->constrained()->nullOnDelete();
            $table->string('form_type', 50);
            $table->json('raw_data');
            $table->json('normalized_data')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->boolean('gdpr_consent')->default(false);
            $table->timestamps();

            $table->index(['workspace_id', 'created_at']);
        });

        Schema::create('form_submission_blocks', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('block_reason');
            $table->string('blocked_value');
            $table->json('request_data')->nullable();
            $table->string('http_status', 3)->default('429');
            $table->timestamp('blocked_at')->useCurrent();
            $table->boolean('is_suspicious')->default(false);
            $table->timestamps();

            $table->index(['workspace_id', 'blocked_at']);
        });

        Schema::create('contact_consents', function (Blueprint $table) {
            $table->id();
            $table->foreignId('contact_id')->constrained()->cascadeOnDelete();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('consent_type')->default('marketing');
            $table->boolean('granted')->default(false);
            $table->text('consent_text')->nullable();
            $table->string('method')->default('form');
            $table->string('form_source')->nullable();
            $table->string('ip_address', 45)->nullable();
            $table->text('user_agent')->nullable();
            $table->timestamp('consented_at')->nullable();
            $table->timestamp('withdrawn_at')->nullable();
            $table->json('metadata')->nullable();
            $table->timestamps();

            $table->unique(['contact_id', 'consent_type']);
            $table->index(['workspace_id', 'consented_at']);
        });

        Schema::create('contact_data_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('request_type');
            $table->string('status')->default('pending');
            $table->string('verification_token', 64)->unique();
            $table->timestamp('verified_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->text('denial_reason')->nullable();
            $table->json('request_data')->nullable();
            $table->json('response_data')->nullable();
            $table->string('completed_by')->nullable();
            $table->timestamp('expires_at');
            $table->timestamps();

            $table->index(['workspace_id', 'status', 'created_at']);
        });

        Schema::create('gdpr_audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->foreignId('contact_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action');
            $table->json('details');
            $table->string('triggered_by')->default('system');
            $table->string('ip_address', 45)->nullable();
            $table->timestamps();

            $table->index(['workspace_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('gdpr_audit_logs');
        Schema::dropIfExists('contact_data_requests');
        Schema::dropIfExists('contact_consents');
        Schema::dropIfExists('form_submission_blocks');
        Schema::dropIfExists('form_submissions');
        Schema::dropIfExists('workspace_api_keys');

        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropColumn('require_gdpr_consent');
        });
    }
};
