<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('ses_sender_email')->nullable()->after('email');
            $table->string('ses_sender_name')->nullable()->after('ses_sender_email');
            $table->string('ses_domain')->nullable()->after('ses_sender_name');
            $table->boolean('ses_verified')->default(false)->after('ses_domain');
        });

        // Copy each workspace owner's SES config to their user account (latest workspace wins).
        $rows = DB::table('workspaces')
            ->whereNotNull('ses_domain')
            ->orderByDesc('updated_at')
            ->get(['owner_id', 'ses_sender_email', 'ses_sender_name', 'ses_domain', 'ses_verified']);

        $seen = [];
        foreach ($rows as $row) {
            if (isset($seen[$row->owner_id])) {
                continue;
            }
            $seen[$row->owner_id] = true;
            DB::table('users')->where('id', $row->owner_id)->update([
                'ses_sender_email' => $row->ses_sender_email,
                'ses_sender_name'  => $row->ses_sender_name,
                'ses_domain'       => $row->ses_domain,
                'ses_verified'     => (bool) $row->ses_verified,
            ]);
        }

        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropColumn([
                'ses_sender_email',
                'ses_sender_name',
                'ses_domain',
                'ses_verified',
            ]);
        });
    }

    public function down(): void
    {
        Schema::table('workspaces', function (Blueprint $table) {
            $table->string('ses_sender_email')->nullable();
            $table->string('ses_sender_name')->nullable();
            $table->string('ses_domain')->nullable();
            $table->boolean('ses_verified')->default(false);
        });

        $users = DB::table('users')->whereNotNull('ses_domain')->get();
        foreach ($users as $user) {
            DB::table('workspaces')
                ->where('owner_id', $user->id)
                ->orderBy('id')
                ->limit(1)
                ->update([
                    'ses_sender_email' => $user->ses_sender_email,
                    'ses_sender_name'  => $user->ses_sender_name,
                    'ses_domain'       => $user->ses_domain,
                    'ses_verified'     => $user->ses_verified,
                ]);
        }

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'ses_sender_email',
                'ses_sender_name',
                'ses_domain',
                'ses_verified',
            ]);
        });
    }
};
