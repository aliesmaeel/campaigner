<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->text('gdpr_consent_text')->nullable()->after('require_gdpr_consent');
            $table->string('privacy_policy_url')->nullable()->after('gdpr_consent_text');
        });

        Schema::create('gdpr_retention_policies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('policy_type');
            $table->integer('retention_days');
            $table->text('description')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamp('effective_from')->useCurrent();
            $table->timestamps();

            $table->index(['workspace_id', 'is_active']);
        });

        Schema::create('workspace_privacy_policies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->text('content');
            $table->string('version', 20);
            $table->timestamp('effective_from')->useCurrent();
            $table->timestamp('effective_to')->nullable();
            $table->timestamps();

            $table->index(['workspace_id', 'effective_from']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('workspace_privacy_policies');
        Schema::dropIfExists('gdpr_retention_policies');

        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropColumn(['gdpr_consent_text', 'privacy_policy_url']);
        });
    }
};
