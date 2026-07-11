<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_seo_globals', function (Blueprint $table) {
            $table->id();
            $table->text('default_description')->nullable();
            $table->text('default_keywords')->nullable();
            $table->string('default_og_image_path')->nullable();
            $table->string('default_robots', 64)->default('index, follow');
            $table->timestamps();
        });

        Schema::create('site_seo_pages', function (Blueprint $table) {
            $table->id();
            $table->string('path')->unique();
            $table->string('title')->nullable();
            $table->text('description')->nullable();
            $table->text('keywords')->nullable();
            $table->string('og_image_path')->nullable();
            $table->boolean('noindex')->default(false);
            $table->timestamps();
        });

        $now = now();

        DB::table('site_seo_globals')->insert([
            'id' => 1,
            'default_description' => 'SwiftCampaign helps small businesses and marketing teams send beautiful email campaigns with AWS SES delivery, a drag-and-drop editor, contact management, and real-time engagement analytics.',
            'default_keywords' => 'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing, newsletter software, drag and drop email editor, AWS SES, contact management, engagement analytics, small business email marketing',
            'default_og_image_path' => null,
            'default_robots' => 'index, follow',
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        $pages = [
            [
                'path' => '/',
                'title' => 'SwiftCampaign — Email marketing platform for growing teams',
                'description' => 'Create and send email campaigns your audience actually opens. Drag-and-drop editor, AWS SES delivery, contact management, and engagement analytics — with a free trial.',
                'keywords' => 'swiftcampaign, swift campaign, email campaign, email campaigns, email marketing platform, newsletter software, AWS SES',
                'noindex' => false,
            ],
            [
                'path' => '/email-campaigns',
                'title' => 'Email Campaign Software — Create, Send & Track Campaigns',
                'description' => 'Create and send email campaigns with SwiftCampaign. Drag-and-drop editor, AWS SES delivery, open and click tracking, contact lists, and campaign reports — with a free trial.',
                'keywords' => 'email campaign, email campaigns, email campaign software, create email campaign, send email campaign, email campaign tool, email campaign analytics, newsletter campaigns, AWS SES',
                'noindex' => false,
            ],
            [
                'path' => '/demo',
                'title' => 'Live demo',
                'description' => 'Explore a live SwiftCampaign demo — create email campaigns, use the drag-and-drop editor, manage contacts, and view engagement analytics. No signup required.',
                'keywords' => 'email campaign demo, email marketing demo, campaign editor demo, email analytics preview, SwiftCampaign demo',
                'noindex' => false,
            ],
            [
                'path' => '/about',
                'title' => 'About',
                'description' => 'Learn about SwiftCampaign: a UK-based email marketing platform for small businesses, with Amazon SES delivery, unsubscribe handling, and team workspaces.',
                'keywords' => 'SwiftCampaign, email marketing platform, Amazon SES, UK email SaaS, small business marketing',
                'noindex' => false,
            ],
            [
                'path' => '/signup',
                'title' => 'Start free trial',
                'description' => 'Create your SwiftCampaign account and start a free 14-day trial. No credit card required — visual editor, AWS SES delivery, and analytics included.',
                'keywords' => 'email marketing free trial, sign up email marketing, newsletter software trial, SwiftCampaign signup',
                'noindex' => false,
            ],
            [
                'path' => '/privacy-policy',
                'title' => 'Privacy Policy',
                'description' => 'Privacy policy for SwiftCampaign: how we collect, use, and protect personal data when you use our email marketing platform.',
                'keywords' => 'SwiftCampaign privacy, email marketing privacy policy, data protection',
                'noindex' => false,
            ],
            [
                'path' => '/refund-policy',
                'title' => 'Refund Policy',
                'description' => 'SwiftCampaign refund policy: full refund within 24 hours of your first paid subscription, plus how we handle billing errors.',
                'keywords' => 'SwiftCampaign refund, subscription refund policy',
                'noindex' => false,
            ],
            [
                'path' => '/login',
                'title' => 'Sign in',
                'description' => 'Sign in to your SwiftCampaign workspace.',
                'keywords' => 'SwiftCampaign login',
                'noindex' => true,
            ],
        ];

        foreach ($pages as $page) {
            DB::table('site_seo_pages')->insert([
                ...$page,
                'og_image_path' => null,
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('site_seo_pages');
        Schema::dropIfExists('site_seo_globals');
    }
};
