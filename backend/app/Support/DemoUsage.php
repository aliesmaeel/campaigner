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
            'payg' => [
                'payg_enabled' => false,
                'payg_spend_cap_cents' => null,
                'max_spend_cap_cents' => 0,
                'effective_spend_cap_cents' => 0,
                'payg_overage_blocked' => false,
                'overage_unit_price_cents' => null,
                'overage_currency' => 'usd',
                'overage_accrued_cents' => 0,
                'local_credit_cents' => 0,
                'meter' => null,
            ],
            'email_quota' => [
                'used' => $emailsFromCampaigns,
                'limit' => $emailsLimit,
                'overage' => 0,
                'remaining' => max(0, (int) $emailsLimit - $emailsFromCampaigns),
                'period' => 'calendar_month',
                'period_label' => 'this month',
                'period_start' => null,
                'period_end' => null,
                'at_limit_behavior' => 'block',
                'can_send_more' => $emailsFromCampaigns < (int) $emailsLimit,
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
            'dns_checks' => [
                'domain_ownership' => ['status' => 'verified', 'label' => 'OK'],
                'dkim' => [
                    'verified' => 3,
                    'total' => 3,
                    'missing' => 0,
                    'status' => 'verified',
                    'label' => '3/3 OK',
                ],
                'spf' => ['status' => 'verified', 'label' => 'OK'],
                'dmarc' => ['status' => 'verified', 'label' => 'OK'],
            ],
            'dns_records' => [
                [
                    'type' => 'TXT',
                    'name' => '_amazonses.demo.swiftcampaign.net',
                    'value' => 'demo-verification-token',
                    'purpose' => 'Domain ownership (required)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
                [
                    'type' => 'CNAME',
                    'name' => 'token1._domainkey.demo.swiftcampaign.net',
                    'value' => 'token1.dkim.amazonses.com',
                    'purpose' => 'DKIM signing (required)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
                [
                    'type' => 'CNAME',
                    'name' => 'token2._domainkey.demo.swiftcampaign.net',
                    'value' => 'token2.dkim.amazonses.com',
                    'purpose' => 'DKIM signing (required)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
                [
                    'type' => 'CNAME',
                    'name' => 'token3._domainkey.demo.swiftcampaign.net',
                    'value' => 'token3.dkim.amazonses.com',
                    'purpose' => 'DKIM signing (required)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
                [
                    'type' => 'TXT',
                    'name' => 'demo.swiftcampaign.net',
                    'value' => 'v=spf1 include:amazonses.com ~all',
                    'purpose' => 'SPF (recommended)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
                [
                    'type' => 'TXT',
                    'name' => '_dmarc.demo.swiftcampaign.net',
                    'value' => 'v=DMARC1; p=none; rua=mailto:dmarc-reports@demo.swiftcampaign.net',
                    'purpose' => 'DMARC (recommended)',
                    'check_status' => 'verified',
                    'check_message' => 'Found',
                ],
            ],
            'mxtoolbox' => [
                'enabled' => true,
                'checked_at' => '2026-07-09T12:00:00+00:00',
                'available' => true,
                'pending' => false,
                'dmarc' => [
                    'status' => 'ok',
                    'issues' => [
                        [
                            'level' => 'ok',
                            'name' => 'DMARC Record Published',
                            'info' => 'DMARC Record found',
                            'url' => '',
                        ],
                        [
                            'level' => 'warning',
                            'name' => 'DMARC Policy Not Enabled',
                            'info' => 'DMARC Quarantine/Reject policy not enabled',
                            'url' => '',
                        ],
                    ],
                ],
                'spf' => [
                    'status' => 'ok',
                    'issues' => [
                        [
                            'level' => 'ok',
                            'name' => 'SPF Record Published',
                            'info' => 'SPF Record found',
                            'url' => '',
                        ],
                    ],
                ],
                'dkim' => [
                    [
                        'selector' => 'token1',
                        'status' => 'ok',
                        'issues' => [
                            [
                                'level' => 'ok',
                                'name' => 'DKIM Record Published',
                                'info' => 'DKIM Record found',
                                'url' => '',
                            ],
                        ],
                    ],
                    [
                        'selector' => 'token2',
                        'status' => 'ok',
                        'issues' => [],
                    ],
                    [
                        'selector' => 'token3',
                        'status' => 'ok',
                        'issues' => [],
                    ],
                ],
            ],
        ];
    }
}
