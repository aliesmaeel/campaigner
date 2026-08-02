<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('deliverability_scores', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('domain', 255);
            $table->unsignedTinyInteger('score');
            $table->string('spf_status', 32)->default('unknown');
            $table->string('dkim_status', 32)->default('unknown');
            $table->string('dmarc_status', 32)->default('unknown');
            $table->decimal('bounce_rate', 8, 6)->default(0);
            $table->decimal('complaint_rate', 8, 6)->default(0);
            $table->json('details')->nullable();
            $table->timestamp('checked_at');
            $table->timestamps();

            $table->index(['user_id', 'checked_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('deliverability_scores');
    }
};
