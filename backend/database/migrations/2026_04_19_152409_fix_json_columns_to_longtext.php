<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    // MariaDB's `json` column type adds an implicit json_valid() CHECK constraint
    // that rejects data containing surrogate-pair emoji escapes produced by some
    // JSON serialisers (e.g. GrapesJS via JSON.stringify in the browser).
    // Switching to longtext removes that constraint; Laravel's `array` cast still
    // handles encoding/decoding correctly.

    public function up(): void
    {
        DB::statement('ALTER TABLE campaigns MODIFY content_json LONGTEXT NULL');
        DB::statement('ALTER TABLE campaigns MODIFY audience_tag_ids LONGTEXT NULL');
        DB::statement('ALTER TABLE email_templates MODIFY content_json LONGTEXT NULL');
    }

    public function down(): void
    {
        DB::statement('ALTER TABLE campaigns MODIFY content_json JSON NULL');
        DB::statement('ALTER TABLE campaigns MODIFY audience_tag_ids JSON NULL');
        DB::statement('ALTER TABLE email_templates MODIFY content_json JSON NULL');
    }
};
