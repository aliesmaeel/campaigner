<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            // Most queries filter/sort by workspace_id + created_at
            $table->index(['workspace_id', 'created_at'], 'contacts_workspace_created_idx');
            // Status filter
            $table->index(['workspace_id', 'is_active'], 'contacts_workspace_active_idx');
            // Email search/uniqueness check per workspace
            $table->index(['workspace_id', 'email'], 'contacts_workspace_email_idx');
        });
    }

    public function down(): void
    {
        Schema::table('contacts', function (Blueprint $table) {
            $table->dropIndex('contacts_workspace_created_idx');
            $table->dropIndex('contacts_workspace_active_idx');
            $table->dropIndex('contacts_workspace_email_idx');
        });
    }
};
