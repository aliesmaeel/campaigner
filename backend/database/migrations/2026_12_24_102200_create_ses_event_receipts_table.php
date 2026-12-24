<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ses_event_receipts', function (Blueprint $table) {
            $table->id();
            $table->string('receipt_key', 64)->unique();
            $table->string('event_type', 40)->nullable();
            $table->string('ses_message_id')->nullable()->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ses_event_receipts');
    }
};
