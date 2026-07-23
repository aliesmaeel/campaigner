<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('retired_pro_templates', function (Blueprint $table) {
            $table->id();
            $table->string('pro_template_id')->unique();
            $table->string('name')->nullable();
            $table->foreignId('moved_to_workspace_id')->nullable()->constrained('workspaces')->nullOnDelete();
            $table->foreignId('moved_by_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('retired_pro_templates');
    }
};
