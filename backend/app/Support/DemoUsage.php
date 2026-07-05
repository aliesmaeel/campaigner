<?php

namespace App\Support;

use App\Models\Campaign;
use App\Models\Contact;
use App\Models\EmailSend;
use App\Models\Plan;
use App\Models\Workspace;
use Illuminate\Support\Carbon;

class DemoUsage
{
    public static function billingStatus(): array
    {
        $conn = Demo::connectionName();
        $workspace = Demo::demoWorkspace();
        $workspaceId = $workspace?->id;

        $contactsUsed = $workspaceId
            ? (int) Contact::on($conn)->where('workspace_id', $workspaceId)->count()
            : 0;

        $start = Carbon::now()->startOfMonth();
        $emailsFromCampaigns = $workspaceId
            ? (int) EmailSend::on($conn)
                ->where('workspace_id', $workspaceId)
                ->where('created_at', '>=', $start)
                ->where('status', 'sent')
                ->count()
            : 0;

        $plan = Plan::where('slug', 'pro')->first()
            ?? Plan::where('is_featured', true)->first()
            ?? Plan::orderBy('id')->first();

        $planName = $plan?->name ?? 'Pro';
        $contactsLimit = $plan?->contacts_limit ?? 10000;
        $emailsLimit = $plan?->emails_per_month_limit ?? 50000;
        $workspacesLimit = $plan?->workspaces_limit ?? 5;

        return [
            'plan' => $plan,
            'billing_interval' => 'month',
            'next_plan' => null,
            'next_change_at' => null,
            'canceled_at' => null,
            'stripe_customer_id' => null,
            'stripe_subscription_id' => null,
            'subscription_status' => 'active',
            'current_period_end' => now()->addMonth()->toIso8601String(),
            'customer_balance' => null,
            'available_credit' => null,
            'usage' => [
                'plan' => $plan?->slug ?? 'pro',
                'plan_name' => $planName,
                'workspaces' => [
                    'used' => (int) Workspace::on($conn)->count(),
                    'limit' => $workspacesLimit,
                ],
                'contacts' => [
                    'used' => $contactsUsed,
                    'limit' => $contactsLimit,
                ],
                'emails_this_month' => [
                    'used' => $emailsFromCampaigns,
                    'limit' => $emailsLimit,
                    'from_campaigns' => $emailsFromCampaigns,
                    'from_integrations' => 0,
                ],
            ],
        ];
    }

    public static function sendingDomainStatus(): array
    {
        return [
            'domain' => 'demo.swiftcampaign.net',
            'status' => 'success',
            'verification_status' => 'success',
            'verified' => true,
            'dkim_status' => 'success',
            'mail_from_status' => 'success',
            'ses_sender_name' => 'Acme Store',
            'ses_sender_email' => 'hello@demo.swiftcampaign.net',
            'dns_records' => [
                [
                    'type' => 'TXT',
                    'name' => '_amazonses.demo.swiftcampaign.net',
                    'value' => 'demo-verification-token',
                    'status' => 'verified',
                ],
                [
                    'type' => 'CNAME',
                    'name' => 'demo-dkim._domainkey.demo.swiftcampaign.net',
                    'value' => 'demo-dkim.dkim.amazonses.com',
                    'status' => 'verified',
                ],
            ],
        ];
    }
}
