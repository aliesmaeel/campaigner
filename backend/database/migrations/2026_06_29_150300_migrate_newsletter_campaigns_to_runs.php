<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Move every campaign that was a materialized newsletter run into the new
     * newsletter_runs table, repoint its sends/engagement events, then drop the
     * now-orphaned campaign rows so newsletters no longer touch the campaigns table.
     */
    public function up(): void
    {
        DB::table('campaigns')
            ->whereNotNull('newsletter_id')
            ->orderBy('id')
            ->each(function ($campaign) {
                $runId = DB::table('newsletter_runs')->insertGetId([
                    'workspace_id'     => $campaign->workspace_id,
                    'user_id'          => $campaign->user_id,
                    'newsletter_id'    => $campaign->newsletter_id,
                    'name'             => $campaign->name,
                    'subject'          => $campaign->subject,
                    'from_name'        => $campaign->from_name,
                    'from_email'       => $campaign->from_email,
                    'reply_to'         => $campaign->reply_to,
                    'content_html'     => $campaign->content_html,
                    'content_json'     => $campaign->content_json,
                    'status'           => in_array($campaign->status, ['draft', 'sending', 'sent', 'cancelled'], true)
                        ? $campaign->status
                        : 'sent',
                    'audience_type'    => $campaign->audience_type,
                    'audience_tag_ids' => $campaign->audience_tag_ids,
                    'total_recipients' => $campaign->total_recipients,
                    'sent_count'       => $campaign->sent_count,
                    'failed_count'     => $campaign->failed_count,
                    'sent_at'          => $campaign->sent_at,
                    'created_at'       => $campaign->created_at,
                    'updated_at'       => $campaign->updated_at,
                ]);

                DB::table('email_sends')
                    ->where('sendable_type', 'campaign')
                    ->where('sendable_id', $campaign->id)
                    ->update(['sendable_type' => 'newsletter_run', 'sendable_id' => $runId]);

                DB::table('email_engagement_events')
                    ->where('sendable_type', 'campaign')
                    ->where('sendable_id', $campaign->id)
                    ->update(['sendable_type' => 'newsletter_run', 'sendable_id' => $runId]);

                DB::table('campaigns')->where('id', $campaign->id)->delete();
            });
    }

    /**
     * Best-effort reverse: rebuild campaign rows from runs and repoint sends back.
     * Newly generated campaign ids will differ from the originals.
     */
    public function down(): void
    {
        DB::table('newsletter_runs')->orderBy('id')->each(function ($run) {
            $campaignId = DB::table('campaigns')->insertGetId([
                'workspace_id'     => $run->workspace_id,
                'user_id'          => $run->user_id,
                'newsletter_id'    => $run->newsletter_id,
                'name'             => $run->name,
                'subject'          => $run->subject,
                'from_name'        => $run->from_name,
                'from_email'       => $run->from_email,
                'reply_to'         => $run->reply_to,
                'content_html'     => $run->content_html,
                'content_json'     => $run->content_json,
                'status'           => $run->status,
                'audience_type'    => $run->audience_type,
                'audience_tag_ids' => $run->audience_tag_ids,
                'total_recipients' => $run->total_recipients,
                'sent_count'       => $run->sent_count,
                'failed_count'     => $run->failed_count,
                'sent_at'          => $run->sent_at,
                'created_at'       => $run->created_at,
                'updated_at'       => $run->updated_at,
            ]);

            DB::table('email_sends')
                ->where('sendable_type', 'newsletter_run')
                ->where('sendable_id', $run->id)
                ->update(['sendable_type' => 'campaign', 'sendable_id' => $campaignId]);

            DB::table('email_engagement_events')
                ->where('sendable_type', 'newsletter_run')
                ->where('sendable_id', $run->id)
                ->update(['sendable_type' => 'campaign', 'sendable_id' => $campaignId]);
        });

        DB::table('newsletter_runs')->delete();
    }
};
