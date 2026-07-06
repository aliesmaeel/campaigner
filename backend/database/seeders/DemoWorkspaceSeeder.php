<?php

namespace Database\Seeders;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\ContactTag;
use App\Models\EmailEngagementEvent;
use App\Models\EmailSend;
use App\Models\EmailTemplate;
use App\Models\GdprAuditLog;
use App\Models\GdprRetentionPolicy;
use App\Models\Newsletter;
use App\Models\NewsletterRun;
use App\Models\User;
use App\Models\Workspace;
use App\Models\WorkspaceApiKey;
use App\Models\WorkspacePrivacyPolicy;
use App\Models\WorkspaceUser;
use App\Support\Demo;
use App\Support\NewsletterScheduler;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

class DemoWorkspaceSeeder extends Seeder
{
    public const SENT_CAMPAIGN_NAME = 'Spring Sale 2026';

    public function run(): void
    {
        $this->ensureMainAuthUser();

        $conn = Demo::connectionName();

        DB::connection($conn)->transaction(function () use ($conn) {
            $users = $this->seedDemoUsers($conn);
            $owner = $users['owner'];
            $workspace = $this->ensureDemoWorkspace($conn, $owner, $users);
            $this->purgeDemoData($conn, $workspace);
            $this->seedMembers($conn, $workspace, $users);
            $tags = $this->seedTags($conn, $workspace);
            $contacts = $this->seedContacts($conn, $workspace, $tags);
            $template = $this->seedEmailTemplate($conn, $workspace);
            $this->seedCampaigns($conn, $workspace, $owner, $contacts);
            $this->seedNewsletters($conn, $workspace, $owner, $tags, $contacts);
            $this->seedTestEmails($conn, $workspace, $owner);
            $this->seedIntegrations($conn, $workspace, $template, $tags);
            $this->seedGdpr($conn, $workspace, $contacts[0] ?? null);
        });
    }

    private function ensureMainAuthUser(): void
    {
        User::updateOrCreate(
            ['email' => Demo::userEmail()],
            [
                'name' => 'Demo Explorer',
                'password' => Hash::make(Str::random(32)),
                'email_verified_at' => now(),
                'is_super_admin' => false,
            ],
        );
    }

    /** @return array{owner: User, alex: User, jordan: User} */
    private function seedDemoUsers(string $conn): array
    {
        $owner = User::on($conn)->updateOrCreate(
            ['email' => Demo::userEmail()],
            [
                'name' => 'Demo Explorer',
                'password' => Hash::make(Str::random(32)),
                'email_verified_at' => now(),
                'is_super_admin' => false,
            ],
        );

        $alex = User::on($conn)->updateOrCreate(
            ['email' => 'alex.chen@acme-demo.example'],
            [
                'name' => 'Alex Chen',
                'password' => Hash::make(Str::random(32)),
                'email_verified_at' => now(),
                'is_super_admin' => false,
            ],
        );

        $jordan = User::on($conn)->updateOrCreate(
            ['email' => 'jordan.lee@acme-demo.example'],
            [
                'name' => 'Jordan Lee',
                'password' => Hash::make(Str::random(32)),
                'email_verified_at' => now(),
                'is_super_admin' => false,
            ],
        );

        return compact('owner', 'alex', 'jordan');
    }

    /** @param array{owner: User, alex: User, jordan: User} $users */
    private function ensureDemoWorkspace(string $conn, User $owner, array $users): Workspace
    {
        $workspace = Workspace::on($conn)->updateOrCreate(
            ['slug' => Demo::workspaceSlug(), 'owner_id' => $owner->id],
            [
                'name' => 'Acme Demo Workspace',
                'is_demo' => true,
                'require_gdpr_consent' => true,
                'gdpr_consent_text' => 'I agree to receive marketing emails and understand I can unsubscribe at any time.',
                'privacy_policy_url' => 'https://demo.swiftcampaign.net/privacy',
            ],
        );

        WorkspaceUser::on($conn)->updateOrCreate(
            ['workspace_id' => $workspace->id, 'user_id' => $owner->id],
            ['role' => 'owner', 'joined_at' => now()->subMonths(6)],
        );

        return $workspace->fresh();
    }

    /** @param array{owner: User, alex: User, jordan: User} $users */
    private function seedMembers(string $conn, Workspace $workspace, array $users): void
    {
        WorkspaceUser::on($conn)->updateOrCreate(
            ['workspace_id' => $workspace->id, 'user_id' => $users['alex']->id],
            [
                'role' => 'member',
                'permissions' => ['contacts.read', 'campaigns.read', 'templates.read'],
                'joined_at' => now()->subMonths(3),
            ],
        );

        WorkspaceUser::on($conn)->updateOrCreate(
            ['workspace_id' => $workspace->id, 'user_id' => $users['jordan']->id],
            [
                'role' => 'member',
                'permissions' => null,
                'joined_at' => now()->subMonths(2),
            ],
        );
    }

    private function purgeDemoData(string $conn, Workspace $workspace): void
    {
        EmailEngagementEvent::on($conn)->where('workspace_id', $workspace->id)->delete();
        EmailSend::on($conn)->where('workspace_id', $workspace->id)->delete();
        Campaign::on($conn)->where('workspace_id', $workspace->id)->delete();
        NewsletterRun::on($conn)->where('workspace_id', $workspace->id)->delete();
        Newsletter::on($conn)->where('workspace_id', $workspace->id)->delete();
        WorkspaceApiKey::on($conn)->where('workspace_id', $workspace->id)->delete();
        GdprAuditLog::on($conn)->where('workspace_id', $workspace->id)->delete();
        GdprRetentionPolicy::on($conn)->where('workspace_id', $workspace->id)->delete();
        WorkspacePrivacyPolicy::on($conn)->where('workspace_id', $workspace->id)->delete();
        EmailTemplate::on($conn)->where('workspace_id', $workspace->id)->delete();

        $tagIds = ContactTag::on($conn)->where('workspace_id', $workspace->id)->pluck('id');
        if ($tagIds->isNotEmpty()) {
            DB::connection($conn)->table('contact_tag')->whereIn('tag_id', $tagIds)->delete();
        }
        Contact::on($conn)->where('workspace_id', $workspace->id)->delete();
        ContactTag::on($conn)->where('workspace_id', $workspace->id)->delete();
    }

    /** @return array<string, ContactTag> */
    private function seedTags(string $conn, Workspace $workspace): array
    {
        $defs = [
            'VIP' => ['color' => '#f59e0b', 'description' => 'High-value customers'],
            'Newsletter' => ['color' => '#2563eb', 'description' => 'Weekly newsletter subscribers'],
            'Cold' => ['color' => '#6b7280', 'description' => 'Inactive or unengaged contacts'],
        ];

        $tags = [];
        foreach ($defs as $name => $meta) {
            $tags[$name] = ContactTag::on($conn)->create([
                'workspace_id' => $workspace->id,
                'name' => $name,
                'color' => $meta['color'],
                'description' => $meta['description'],
            ]);
        }

        return $tags;
    }

    /** @return list<Contact> */
    private function seedContacts(string $conn, Workspace $workspace, array $tags): array
    {
        $firstNames = ['Sarah', 'Marco', 'Priya', 'Alex', 'Jordan', 'Taylor', 'Casey', 'Riley', 'Morgan', 'Quinn'];
        $lastNames = ['Lin', 'Delgado', 'Rao', 'Müller', 'Smith', 'Johnson', 'Williams', 'Brown', 'Davis', 'Miller'];
        $contacts = [];

        for ($i = 1; $i <= 48; $i++) {
            $first = $firstNames[($i - 1) % count($firstNames)];
            $last = $lastNames[intdiv($i - 1, count($firstNames)) % count($lastNames)];
            $active = $i !== 42;

            $contact = Contact::on($conn)->create([
                'workspace_id' => $workspace->id,
                'email' => "demo.contact{$i}@example.com",
                'first_name' => $first,
                'last_name' => $last,
                'is_active' => $active,
                'subscribed_at' => $active ? now()->subDays(90 - $i) : null,
                'unsubscribed_at' => $active ? null : now()->subDays(14),
            ]);

            $tagNames = match (true) {
                $i <= 8 => ['VIP', 'Newsletter'],
                $i <= 36 => ['Newsletter'],
                $i <= 44 => ['Cold'],
                default => ['VIP'],
            };
            $contact->tags()->sync(array_map(fn ($n) => $tags[$n]->id, $tagNames));
            $contacts[] = $contact;
        }

        return $contacts;
    }

    private function seedEmailTemplate(string $conn, Workspace $workspace): EmailTemplate
    {
        $html = $this->sampleEmailHtml();

        return EmailTemplate::on($conn)->create([
            'workspace_id' => $workspace->id,
            'name' => 'Welcome email',
            'description' => 'Default welcome template for form sign-ups',
            'content_html' => $html,
            'content_json' => $this->sampleContentJson(),
        ]);
    }

    /** @param list<Contact> $contacts */
    private function seedCampaigns(string $conn, Workspace $workspace, User $user, array $contacts): void
    {
        $html = $this->sampleEmailHtml();
        $contentJson = $this->sampleContentJson();
        $fromEmail = 'hello@demo.swiftcampaign.net';

        $sent = Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => false,
            'name' => self::SENT_CAMPAIGN_NAME,
            'subject' => 'Spring savings inside ☀️',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'reply_to' => 'support@demo.swiftcampaign.net',
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'sent',
            'audience_type' => 'all',
            'sent_at' => now()->subDays(5),
            'total_recipients' => count($contacts),
            'sent_count' => count($contacts),
            'failed_count' => 0,
        ]);

        $this->seedEngagement($conn, $sent, $workspace, $contacts);

        Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => false,
            'name' => 'May product update',
            'subject' => 'What\'s new in May',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'scheduled',
            'audience_type' => 'all',
            'scheduled_at' => now()->addDays(3),
            'timezone' => 'UTC',
        ]);

        Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => false,
            'name' => 'Re-engagement Q2',
            'subject' => 'We miss you — here\'s 15% off',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'draft',
            'audience_type' => 'tags',
            'audience_tag_ids' => [ContactTag::on($conn)->where('workspace_id', $workspace->id)->where('name', 'Cold')->value('id')],
        ]);

        Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => false,
            'name' => 'Welcome series · v3',
            'subject' => 'Welcome to Acme!',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'cancelled',
            'audience_type' => 'all',
        ]);
    }

    /** @param array<string, ContactTag> $tags */
    /** @param list<Contact> $contacts */
    private function seedNewsletters(string $conn, Workspace $workspace, User $user, array $tags, array $contacts): void
    {
        $html = $this->sampleEmailHtml();
        $contentJson = $this->sampleContentJson();
        $fromEmail = 'hello@demo.swiftcampaign.net';
        $scheduler = app(NewsletterScheduler::class);

        $weekly = Newsletter::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Weekly Digest',
            'subject' => 'Your weekly roundup 🗞️',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'reply_to' => 'support@demo.swiftcampaign.net',
            'content_html' => $html,
            'content_json' => $contentJson,
            'audience_type' => 'tags',
            'audience_tag_ids' => [$tags['Newsletter']->id],
            'frequency' => 'weekly',
            'day_of_week' => 2,
            'send_time' => '09:00',
            'timezone' => 'America/New_York',
            'status' => 'active',
            'runs_count' => 1,
            'last_run_at' => now()->subWeek(),
        ]);
        $weekly->update(['next_run_at' => $scheduler->nextRunAt($weekly, Carbon::now())]);

        $run = NewsletterRun::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'newsletter_id' => $weekly->id,
            'name' => $weekly->name,
            'subject' => $weekly->subject,
            'from_name' => $weekly->from_name,
            'from_email' => $weekly->from_email,
            'reply_to' => $weekly->reply_to,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'sent',
            'audience_type' => 'tags',
            'audience_tag_ids' => [$tags['Newsletter']->id],
            'total_recipients' => 36,
            'sent_count' => 36,
            'failed_count' => 0,
            'sent_at' => now()->subWeek(),
        ]);

        $sentAt = $run->sent_at ?? now()->subWeek();
        foreach (array_slice($contacts, 0, 12) as $index => $contact) {
            $send = EmailSend::on($conn)->create([
                'sendable_type' => 'newsletter_run',
                'sendable_id' => $run->id,
                'workspace_id' => $workspace->id,
                'contact_id' => $contact->id,
                'email' => $contact->email,
                'status' => 'sent',
                'ses_message_id' => 'demo-nl-' . Str::uuid(),
                'sent_at' => $sentAt,
            ]);

            if ($index % 3 !== 2) {
                EmailEngagementEvent::on($conn)->create([
                    'email_send_id' => $send->id,
                    'sendable_type' => 'newsletter_run',
                    'sendable_id' => $run->id,
                    'workspace_id' => $workspace->id,
                    'contact_id' => $contact->id,
                    'email' => $contact->email,
                    'event_type' => 'open',
                    'occurred_at' => $sentAt->copy()->addHours(1 + $index),
                ]);
            }
        }

        Newsletter::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'name' => 'Monthly Highlights',
            'subject' => 'What you missed this month',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'audience_type' => 'all',
            'frequency' => 'monthly',
            'day_of_month' => 0,
            'send_time' => '10:30',
            'timezone' => 'UTC',
            'status' => 'paused',
            'runs_count' => 0,
            'next_run_at' => null,
        ]);
    }

    private function seedTestEmails(string $conn, Workspace $workspace, User $user): void
    {
        $html = $this->sampleEmailHtml();
        $contentJson = $this->sampleContentJson();
        $fromEmail = 'hello@demo.swiftcampaign.net';

        Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => true,
            'name' => 'Welcome flow check',
            'subject' => 'Test: Welcome to Acme',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'sent',
            'audience_emails' => ['qa@acme-demo.example', 'design@acme-demo.example'],
            'sent_at' => now()->subDays(2),
            'total_recipients' => 2,
            'sent_count' => 2,
            'failed_count' => 0,
        ]);

        Campaign::on($conn)->create([
            'workspace_id' => $workspace->id,
            'user_id' => $user->id,
            'is_test' => true,
            'name' => 'CTA button spacing',
            'subject' => 'Test: CTA layout',
            'from_name' => 'Acme Store',
            'from_email' => $fromEmail,
            'content_html' => $html,
            'content_json' => $contentJson,
            'status' => 'draft',
            'audience_emails' => ['qa@acme-demo.example'],
        ]);
    }

    /** @param list<Contact> $contacts */
    private function seedEngagement(string $conn, Campaign $campaign, Workspace $workspace, array $contacts): void
    {
        $shopUrl = 'https://demo.swiftcampaign.net/shop';
        $sentAt = $campaign->sent_at ?? now()->subDays(5);

        foreach ($contacts as $index => $contact) {
            $send = EmailSend::on($conn)->create([
                'sendable_type' => 'campaign',
                'sendable_id' => $campaign->id,
                'workspace_id' => $workspace->id,
                'contact_id' => $contact->id,
                'email' => $contact->email,
                'status' => 'sent',
                'ses_message_id' => 'demo-' . Str::uuid(),
                'sent_at' => $sentAt,
            ]);

            $opens = $index % 100 < 46;
            $clicks = $index % 100 < 12;

            if ($opens) {
                EmailEngagementEvent::on($conn)->create([
                    'email_send_id' => $send->id,
                    'sendable_type' => 'campaign',
                    'sendable_id' => $campaign->id,
                    'workspace_id' => $workspace->id,
                    'contact_id' => $contact->id,
                    'email' => $contact->email,
                    'event_type' => 'open',
                    'occurred_at' => $sentAt->copy()->addHours(2 + ($index % 48)),
                ]);
            }

            if ($clicks) {
                EmailEngagementEvent::on($conn)->create([
                    'email_send_id' => $send->id,
                    'sendable_type' => 'campaign',
                    'sendable_id' => $campaign->id,
                    'workspace_id' => $workspace->id,
                    'contact_id' => $contact->id,
                    'email' => $contact->email,
                    'event_type' => 'click',
                    'link_url' => $shopUrl,
                    'occurred_at' => $sentAt->copy()->addHours(4 + ($index % 24)),
                ]);
            }
        }
    }

    private function seedIntegrations(string $conn, Workspace $workspace, EmailTemplate $template, array $tags): void
    {
        $plainKey = 'pk_live_demo_' . Str::random(32);

        WorkspaceApiKey::on($conn)->create([
            'workspace_id' => $workspace->id,
            'name' => 'Demo Website Form',
            'key_hash' => hash('sha256', $plainKey),
            'key_prefix' => substr($plainKey, 0, 12),
            'rate_limit_daily' => 1000,
            'rate_limit_hourly' => 100,
            'field_mapping' => [
                'email' => ['email'],
                'first_name' => ['first_name', 'fname'],
                'last_name' => ['last_name'],
                'notes' => ['message'],
            ],
            'submission_tag_ids' => [$tags['Newsletter']->id],
            'lifecycle_from_name' => 'Acme Store',
            'lifecycle_from_email' => 'hello@demo.swiftcampaign.net',
            'is_active' => true,
            'last_used_at' => now()->subDays(2),
        ]);
    }

    private function seedGdpr(string $conn, Workspace $workspace, ?Contact $sampleContact): void
    {
        GdprRetentionPolicy::on($conn)->create([
            'workspace_id' => $workspace->id,
            'policy_type' => 'contact_inactivity',
            'retention_days' => 730,
            'description' => 'Remove contacts inactive for 2 years',
            'is_active' => true,
        ]);

        WorkspacePrivacyPolicy::on($conn)->create([
            'workspace_id' => $workspace->id,
            'content' => 'We respect your privacy. Contact data is used only to send the communications you opted into.',
            'version' => '1.0',
            'effective_from' => now()->subMonths(6),
        ]);

        GdprAuditLog::on($conn)->create([
            'workspace_id' => $workspace->id,
            'contact_id' => $sampleContact?->id,
            'action' => 'consent_recorded',
            'details' => ['source' => 'demo_form', 'consent_type' => 'marketing'],
            'triggered_by' => 'system',
        ]);

        GdprAuditLog::on($conn)->create([
            'workspace_id' => $workspace->id,
            'action' => 'policy_published',
            'details' => ['version' => '1.0'],
            'triggered_by' => 'demo@swiftcampaign.net',
        ]);
    }

    private function sampleEmailHtml(): string
    {
        return <<<'HTML'
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:0 auto;background:#ffffff;">
    <tr>
      <td style="padding:32px 40px;background:linear-gradient(135deg,#2563eb,#6366f1);color:#fff;text-align:center;">
        <h1 style="margin:0;font-size:28px;">Spring is here ☀️</h1>
      </td>
    </tr>
    <tr>
      <td style="padding:32px 40px;color:#374151;font-size:16px;line-height:1.6;">
        <p>Hi {{name}},</p>
        <p>Your favorite picks are back — and they're <strong>25% off</strong> this week only.</p>
        <p style="text-align:center;margin:32px 0;">
          <a href="https://demo.swiftcampaign.net/shop" style="display:inline-block;padding:14px 28px;background:#2563eb;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Shop the sale →</a>
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;font-size:12px;color:#9ca3af;">
        <a href="{{unsubscribe_url}}" style="color:#6b7280;">Unsubscribe</a>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;
    }

    /** @return array<string, mixed> */
    private function sampleContentJson(): array
    {
        $path = __DIR__ . '/data/demo-campaign-content.json';
        $raw = file_get_contents($path);
        if ($raw === false) {
            throw new \RuntimeException("Missing demo content JSON at {$path}");
        }

        $decoded = json_decode($raw, true);
        if (! is_array($decoded)) {
            throw new \RuntimeException('Invalid demo content JSON');
        }

        return $decoded;
    }
}
