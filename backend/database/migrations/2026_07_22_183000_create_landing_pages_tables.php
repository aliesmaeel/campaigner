<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->string('pages_subdomain', 63)->nullable()->unique()->after('slug');
        });

        Schema::create('landing_pages', function (Blueprint $table) {
            $table->id();
            $table->uuid('public_id')->unique();
            $table->foreignId('workspace_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->string('slug', 100);
            $table->string('status', 20)->default('draft'); // draft|published
            $table->json('blocks')->nullable();
            $table->json('styles')->nullable();
            $table->json('thank_you')->nullable();
            $table->json('form_settings')->nullable();
            $table->json('seo')->nullable();
            $table->timestamp('published_at')->nullable();
            $table->timestamps();

            $table->unique(['workspace_id', 'slug']);
            $table->index(['workspace_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('landing_pages');

        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropUnique(['pages_subdomain']);
            $table->dropColumn('pages_subdomain');
        });
    }
};
