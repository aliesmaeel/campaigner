<?php

use App\Models\Campaign;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->string('content_fingerprint', 64)->nullable()->after('content_json');
            $table->index('content_fingerprint');
        });

        Campaign::query()
            ->select(['id', 'content_html', 'content_json'])
            ->orderBy('id')
            ->chunkById(100, function ($campaigns) {
                foreach ($campaigns as $campaign) {
                    $fingerprint = Campaign::fingerprintFor(
                        $campaign->content_json,
                        $campaign->content_html
                    );
                    if ($fingerprint === null) {
                        continue;
                    }
                    Campaign::whereKey($campaign->id)->update([
                        'content_fingerprint' => $fingerprint,
                    ]);
                }
            });
    }

    public function down(): void
    {
        Schema::table('campaigns', function (Blueprint $table) {
            $table->dropIndex(['content_fingerprint']);
            $table->dropColumn('content_fingerprint');
        });
    }
};
