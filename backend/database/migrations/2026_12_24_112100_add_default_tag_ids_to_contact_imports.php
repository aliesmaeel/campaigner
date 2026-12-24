<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contact_imports', function (Blueprint $table) {
            if (! Schema::hasColumn('contact_imports', 'default_tag_ids')) {
                $table->json('default_tag_ids')->nullable()->after('field_mapping');
            }
        });
    }

    public function down(): void
    {
        Schema::table('contact_imports', function (Blueprint $table) {
            if (Schema::hasColumn('contact_imports', 'default_tag_ids')) {
                $table->dropColumn('default_tag_ids');
            }
        });
    }
};
