<?php

use App\Http\Controllers\AdminProTemplateController;
use App\Http\Controllers\AdminContactTransferController;
use App\Http\Controllers\AdminController;
use App\Http\Controllers\AdminDeliverabilityController;
use App\Http\Controllers\AdminFinanceController;
use App\Http\Controllers\AdminHorizonController;
use App\Http\Controllers\AdminPulseController;
use App\Http\Controllers\AdminQueueTuningController;
use App\Http\Controllers\AdminSimulatorContactsController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\AssistantController;
use App\Http\Controllers\PublicAssistantController;
use App\Http\Controllers\CampaignController;
use App\Http\Controllers\TestEmailController;
use App\Http\Controllers\NewsletterController;
use App\Http\Controllers\ContactController;
use App\Http\Controllers\EmailTemplateController;
use App\Http\Controllers\EmailAssetController;
use App\Http\Controllers\ContactDivideController;
use App\Http\Controllers\ContactImportController;
use App\Http\Controllers\ContactTagController;
use App\Http\Controllers\SegmentController;
use App\Http\Controllers\FormSubmissionController;
use App\Http\Controllers\ApiContactController;
use App\Http\Controllers\PurchaseEventController;
use App\Http\Controllers\SiteContactMessageController;
use App\Http\Controllers\AdminSiteContactMessageController;
use App\Http\Controllers\SiteSeoController;
use App\Http\Controllers\AdminSiteSeoController;
use App\Http\Controllers\AdminSalesController;
use App\Http\Controllers\SalesController;
use App\Http\Controllers\GdprController;
use App\Http\Controllers\AdminFormIntegrationController;
use App\Http\Controllers\WorkspaceGdprController;
use App\Http\Controllers\WorkspaceRateLimitController;
use App\Http\Controllers\PresenceController;
use App\Http\Controllers\PublicUnsubscribeController;
use App\Http\Controllers\SendingDomainController;
use App\Http\Controllers\LandingPageController;
use App\Http\Controllers\PagesCustomDomainController;
use App\Http\Controllers\PublicLandingPageController;
use App\Http\Controllers\WorkspaceApiKeyController;
use App\Http\Controllers\WorkflowController;
use App\Http\Controllers\WorkspaceController;
use App\Http\Controllers\WorkspaceListHygieneController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/user', function (Request $request) {
    return $request->user();
})->middleware('auth:sanctum');

Route::post('/auth/signup', [AuthController::class, 'signup']);
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword']);
Route::post('/auth/email/resend', [AuthController::class, 'resendVerification']);
Route::get('/auth/email/verify/{id}/{hash}', [AuthController::class, 'verifyEmail'])
    ->middleware('signed')
    ->name('verification.verify');
Route::get('/auth/google/redirect', [AuthController::class, 'redirectToGoogle']);
Route::get('/auth/google/callback', [AuthController::class, 'googleCallback']);

// Mint a one-time web-session URL so the SPA can reach Passport's consent page.
Route::post('/auth/web-session', [AuthController::class, 'webSessionToken'])->middleware('auth:sanctum');

// Stripe webhook (no auth, signed by Stripe)
Route::post('/stripe/webhook', [\App\Http\Controllers\SubscriptionController::class, 'webhook']);

// SES → SNS webhook (no auth, signature verified inside controller)
Route::post('/webhooks/ses', [\App\Http\Controllers\SesWebhookController::class, 'handle']);

// Public plans listing
Route::get('/plans', [\App\Http\Controllers\PlanController::class, 'publicIndex']);

// Public site SEO settings
Route::get('/site/seo', [SiteSeoController::class, 'show']);

// Public unsubscribe (GET = confirmation page, POST = RFC 8058 one-click).
// Specific paths first so they are not swallowed by {contact}/{campaign}.
Route::match(['get', 'post'], '/unsubscribe/run/{contact}/{run}', [PublicUnsubscribeController::class, 'run'])
    ->middleware('signed')
    ->name('unsubscribe.run');
Route::match(['get', 'post'], '/unsubscribe/contact/{contact}', [PublicUnsubscribeController::class, 'showContact'])
    ->middleware('signed')
    ->name('unsubscribe.contact');
Route::match(['get', 'post'], '/unsubscribe/test/{campaign}', [PublicUnsubscribeController::class, 'test'])
    ->middleware('signed')
    ->name('unsubscribe.test');
Route::match(['get', 'post'], '/unsubscribe/{contact}/{campaign}', [PublicUnsubscribeController::class, 'show'])
    ->middleware('signed')
    ->name('unsubscribe.show');

// Public form submission (API key auth inside controller)
Route::post('/form-submissions', [FormSubmissionController::class, 'store'])
    ->middleware('rate.limit.forms');

// Public hosted landing page submit (no API key)
Route::post('/public/pages/{publicId}/submit', [PublicLandingPageController::class, 'submit'])
    ->middleware('rate.limit.forms');

// Public Zapier / webhook contact upsert (API key auth inside controller)
Route::post('/contacts', [ApiContactController::class, 'store'])
    ->middleware('rate.limit.forms');

// Public Zapier / webhook purchase ingest (API key auth inside controller)
Route::post('/purchases', [PurchaseEventController::class, 'store'])
    ->middleware('rate.limit.forms');

// Public website contact form (footer)
Route::post('/contact-messages', [SiteContactMessageController::class, 'store'])
    ->middleware('rate.limit.contact');

// Public marketing-site chatbot (general product questions, no auth)
Route::post('/public/assistant/query', [PublicAssistantController::class, 'query'])
    ->middleware('rate.limit.public.assistant');

// Public demo bootstrap (rate-limited, no auth)
Route::post('/demo/bootstrap', [\App\Http\Controllers\DemoController::class, 'bootstrap'])
    ->middleware('throttle:10,1');

// Professional templates retired from the shared catalog (safe to expose — IDs only)
Route::get('/pro-templates/retired', [AdminProTemplateController::class, 'retired']);

// Public GDPR self-service
Route::prefix('gdpr')->group(function () {
    Route::post('/access-request', [GdprController::class, 'initiateAccess']);
    Route::post('/delete-request', [GdprController::class, 'initiateDeletion']);
    Route::post('/verify/{token}', [GdprController::class, 'verify']);
    Route::get('/verify/{token}/status', [GdprController::class, 'verificationStatus']);
});



Route::middleware(['auth:sanctum', 'set.demo.context', 'demo.readonly'])->group(function () {
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::get('/auth/me', [AuthController::class, 'me']);
    Route::put('/auth/profile', [AuthController::class, 'updateProfile']);
    Route::post('/auth/avatar', [AuthController::class, 'updateAvatar']);
    Route::delete('/auth/avatar', [AuthController::class, 'removeAvatar']);
    Route::get('/onboarding/first-send', [\App\Http\Controllers\FirstSendChecklistController::class, 'show']);
    Route::post('/onboarding/first-send/dismiss', [\App\Http\Controllers\FirstSendChecklistController::class, 'dismiss']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);

    // Permissions catalog (any authenticated user can read)
    Route::get('/permissions/catalog', [AdminController::class, 'permissionsCatalog']);

    // Presence heartbeat (any authenticated user; powers super-admin online status)
    Route::post('/presence/ping', [PresenceController::class, 'ping']);
    Route::post('/presence/offline', [PresenceController::class, 'offline']);

    // Sales person dashboard
    Route::middleware('sales')->prefix('sales')->group(function () {
        Route::get('/dashboard', [SalesController::class, 'dashboard']);
        Route::get('/commissions', [SalesController::class, 'commissions']);
    });

    // Super admin platform routes
    Route::middleware('super.admin')->prefix('admin')->group(function () {
        Route::get('/workspaces', [AdminController::class, 'workspaces']);
        Route::get('/workspaces/{workspace}', [AdminController::class, 'showWorkspace']);
        Route::get('/users', [AdminController::class, 'users']);
        Route::get('/presence', [AdminController::class, 'presence']);
        Route::put('/users/{user}', [AdminController::class, 'updateUser']);
        Route::delete('/users/{user}', [AdminController::class, 'destroyUser']);
        Route::put('/users/{user}/password', [AdminController::class, 'updateUserPassword']);
        Route::post('/users/{user}/promote', [AdminController::class, 'promote']);
        Route::post('/users/{user}/demote', [AdminController::class, 'demote']);

        // Sales commission management
        Route::get('/sales-people', [AdminSalesController::class, 'salesPeople']);
        Route::post('/sales-people', [AdminSalesController::class, 'store']);
        Route::post('/sales-people/promote', [AdminSalesController::class, 'promote']);
        Route::get('/sales-people/{user}/customers', [AdminSalesController::class, 'customers']);
        Route::delete('/sales-people/{user}/customers/{customer}', [AdminSalesController::class, 'removeCustomer']);
        Route::put('/sales-people/{user}', [AdminSalesController::class, 'update']);
        Route::delete('/sales-people/{user}', [AdminSalesController::class, 'destroy']);
        Route::post('/users/{user}/sales', [AdminSalesController::class, 'promoteSales']);
        Route::delete('/users/{user}/sales', [AdminSalesController::class, 'demoteSales']);
        Route::put('/users/{user}/referral-code', [AdminSalesController::class, 'updateReferralCode']);
        Route::put('/users/{user}/sales-person', [AdminSalesController::class, 'assignSalesPerson']);
        Route::get('/commissions', [AdminSalesController::class, 'commissions']);
        Route::post('/commissions/mark-paid-bulk', [AdminSalesController::class, 'markPaidBulk']);
        Route::post('/commissions/mark-pending-bulk', [AdminSalesController::class, 'markPendingBulk']);
        Route::post('/commissions/{commission}/mark-paid', [AdminSalesController::class, 'markPaid']);
        Route::post('/commissions/{commission}/mark-pending', [AdminSalesController::class, 'markPending']);
        Route::post('/commissions/{commission}/void', [AdminSalesController::class, 'voidCommission']);

        // Plan management (super admin)
        Route::get('/plans', [\App\Http\Controllers\PlanController::class, 'index']);
        Route::post('/plans', [\App\Http\Controllers\PlanController::class, 'store']);
        Route::put('/plans/{plan}', [\App\Http\Controllers\PlanController::class, 'update']);
        Route::delete('/plans/{plan}', [\App\Http\Controllers\PlanController::class, 'destroy']);
        Route::post('/plans/{plan}/sync', [\App\Http\Controllers\PlanController::class, 'syncToStripe']);

        // PAYG overage prices + review
        Route::get('/overage-prices', [\App\Http\Controllers\AdminOverageController::class, 'prices']);
        Route::post('/overage-prices', [\App\Http\Controllers\AdminOverageController::class, 'upsertPrice']);
        Route::post('/overage-prices/{overagePrice}/sync', [\App\Http\Controllers\AdminOverageController::class, 'syncPrice']);
        Route::get('/overage-review', [\App\Http\Controllers\AdminOverageController::class, 'review']);

        // Subscription cancellation on behalf of a customer (support flow)
        Route::post('/users/{user}/cancel-subscription', [\App\Http\Controllers\SubscriptionController::class, 'adminCancelSubscription']);
        Route::get('/users/{user}/invoices', [\App\Http\Controllers\SubscriptionController::class, 'adminUserInvoices']);
        Route::post('/users/{user}/invoices', [\App\Http\Controllers\SubscriptionController::class, 'adminCreateInvoice']);

        Route::get('/deliverability/campaigns', [AdminDeliverabilityController::class, 'campaigns']);
        Route::get('/deliverability/metrics', [AdminDeliverabilityController::class, 'index']);
        Route::get('/deliverability/bounce-breakdown', [AdminDeliverabilityController::class, 'bounceBreakdown']);
        Route::get('/deliverability/soft-bounce-settings', [AdminDeliverabilityController::class, 'softBounceSettings']);
        Route::put('/deliverability/soft-bounce-settings', [AdminDeliverabilityController::class, 'updateSoftBounceSettings']);
        Route::post('/deliverability/suppress-email', [AdminDeliverabilityController::class, 'suppressEmail']);
        Route::get('/deliverability/suppressions', [AdminDeliverabilityController::class, 'suppressions']);
        Route::post('/deliverability/sync-ses-suppressions', [AdminDeliverabilityController::class, 'syncSesSuppressions']);

        // SES daily (rolling 24h) sending usage
        Route::get('/email-usage', [\App\Http\Controllers\AdminEmailUsageController::class, 'index']);

        // Billing & finance dashboard (active subs, revenue, projections)
        Route::get('/finance', [AdminFinanceController::class, 'index']);

        // AWS spend (Cost Explorer unblended cost) per billing month
        Route::get('/aws-cost', [\App\Http\Controllers\AdminAwsCostController::class, 'index']);

        Route::post('/simulator-contacts', [AdminSimulatorContactsController::class, 'store']);

        Route::get('/contact-transfers', [AdminContactTransferController::class, 'index']);
        Route::post('/contact-transfers/preview', [AdminContactTransferController::class, 'preview']);
        Route::post('/contact-transfers', [AdminContactTransferController::class, 'store']);
        Route::get('/contact-transfers/{transfer}', [AdminContactTransferController::class, 'show']);

        Route::post('/pro-templates/move', [AdminProTemplateController::class, 'move']);

        // Queue monitor (Horizon data for super admin dashboard)
        Route::prefix('queue')->group(function () {
            Route::get('/stats', [AdminHorizonController::class, 'stats']);
            Route::get('/jobs/recent', [AdminHorizonController::class, 'recentJobs']);
            Route::get('/jobs/pending', [AdminHorizonController::class, 'pendingJobs']);
            Route::get('/jobs/failed', [AdminHorizonController::class, 'failedJobs']);
            Route::post('/jobs/{id}/retry', [AdminHorizonController::class, 'retry']);
            Route::post('/horizon-launch', [AdminHorizonController::class, 'horizonLaunchToken']);

            // Supervisor sizing: measured host metrics, what-if projections, overrides.
            Route::get('/tuning', [AdminQueueTuningController::class, 'show']);
            Route::post('/tuning/project', [AdminQueueTuningController::class, 'project']);
            Route::put('/tuning', [AdminQueueTuningController::class, 'update']);
            Route::post('/tuning/apply', [AdminQueueTuningController::class, 'apply']);
            Route::delete('/tuning', [AdminQueueTuningController::class, 'reset']);
        });

        Route::post('/pulse-launch', [AdminPulseController::class, 'pulseLaunchToken']);

        Route::get('/form-integration/rate-limits', [AdminFormIntegrationController::class, 'rateLimitDashboard']);

        // Contact resubscribe activity across all workspaces (reputation-risk visibility)
        Route::get('/resubscribes', [\App\Http\Controllers\AdminContactActivityController::class, 'resubscribes']);
        Route::delete('/resubscribes/{log}', [\App\Http\Controllers\AdminContactActivityController::class, 'destroyResubscribe']);

        // Public website contact form submissions
        Route::get('/contact-messages', [AdminSiteContactMessageController::class, 'index']);
        Route::post('/contact-messages/{siteContactMessage}/read', [AdminSiteContactMessageController::class, 'markRead']);
        Route::post('/contact-messages/{siteContactMessage}/toggle-read', [AdminSiteContactMessageController::class, 'toggleRead']);
        Route::delete('/contact-messages/{siteContactMessage}', [AdminSiteContactMessageController::class, 'destroy']);

        Route::match(['get', 'post'], '/proposal/preview', [\App\Http\Controllers\AdminProposalController::class, 'preview']);

        // Site SEO management
        Route::get('/seo', [AdminSiteSeoController::class, 'index']);
        Route::put('/seo/global', [AdminSiteSeoController::class, 'updateGlobal']);
        Route::put('/seo/pages', [AdminSiteSeoController::class, 'upsertPage']);
        Route::post('/seo/og-image', [AdminSiteSeoController::class, 'uploadOgImage']);
        Route::delete('/seo/og-image', [AdminSiteSeoController::class, 'deleteOgImage']);
    });

    // Subscription / checkout (user-scoped — one subscription per account)
    Route::get('/billing/status', [\App\Http\Controllers\SubscriptionController::class, 'billingStatus']);
    Route::post('/billing/checkout', [\App\Http\Controllers\SubscriptionController::class, 'createCheckoutSession']);
    Route::post('/billing/confirm', [\App\Http\Controllers\SubscriptionController::class, 'confirmCheckout']);
    Route::post('/billing/cancel-at-period-end', [\App\Http\Controllers\SubscriptionController::class, 'cancelAtPeriodEnd']);
    Route::post('/billing/reactivate', [\App\Http\Controllers\SubscriptionController::class, 'reactivate']);
    Route::post('/billing/cancel-scheduled-change', [\App\Http\Controllers\SubscriptionController::class, 'cancelScheduledChange']);
    Route::get('/billing/invoices', [\App\Http\Controllers\SubscriptionController::class, 'invoices']);
    Route::get('/billing/payg/preview', [\App\Http\Controllers\SubscriptionController::class, 'previewPayg']);
    Route::patch('/billing/payg', [\App\Http\Controllers\SubscriptionController::class, 'updatePayg']);

    Route::apiResource('workspaces', WorkspaceController::class);
    Route::get('workspaces/{workspace}/members', [WorkspaceController::class, 'members'])
        ->middleware('workspace.permission:members.read');
    Route::post('workspaces/{workspace}/members/invite', [WorkspaceController::class, 'invite'])
        ->middleware('workspace.permission:members.write');
    Route::get('workspaces/{workspace}/members/invitations', [WorkspaceController::class, 'pendingInvitations'])
        ->middleware('workspace.permission:members.read');
    Route::delete('workspaces/{workspace}/members/invitations/{invitation}', [WorkspaceController::class, 'revokeInvitation'])
        ->middleware('workspace.permission:members.delete');
    Route::put('workspaces/{workspace}/members/{workspaceUser}', [WorkspaceController::class, 'changeRole'])
        ->middleware('workspace.permission:members.write');
    Route::delete('workspaces/{workspace}/members/{workspaceUser}', [WorkspaceController::class, 'removeMember'])
        ->middleware('workspace.permission:members.delete');
    Route::put('workspaces/{workspace}/members/{workspaceUser}/permissions', [WorkspaceController::class, 'updateMemberPermissions'])
        ->middleware('workspace.permission:members.write');
    Route::post('workspaces/invitations/accept', [WorkspaceController::class, 'acceptInvite']);

    // Sending domain (SES) — one per account, not per workspace
    Route::get('sending-domain', [SendingDomainController::class, 'show']);
    Route::get('sending-domain/deliverability', [SendingDomainController::class, 'deliverability']);
    Route::post('sending-domain', [SendingDomainController::class, 'store']);
    Route::put('sending-domain/sender', [SendingDomainController::class, 'updateSender']);

    // Contact Management Routes
    Route::delete('workspaces/{workspace}/contacts/bulk-delete', [ContactController::class, 'bulkDelete'])
        ->middleware('workspace.permission:contacts.delete');
    Route::post('workspaces/{workspace}/contacts/bulk-tag',    [ContactController::class, 'bulkTag']);
    Route::post('workspaces/{workspace}/contacts/bulk-status', [ContactController::class, 'bulkStatus']);
    Route::post('workspaces/{workspace}/contacts/bulk-move',   [ContactController::class, 'bulkMove']);
    Route::get('workspaces/{workspace}/contacts/divide/preview', [ContactDivideController::class, 'preview']);
    Route::post('workspaces/{workspace}/contacts/divide', [ContactDivideController::class, 'store']);
    Route::get('workspaces/{workspace}/contacts/divide/{divide}', [ContactDivideController::class, 'show']);
    Route::apiResource('workspaces.contacts', ContactController::class)->parameters([
        'contacts' => 'contact'
    ]);
    Route::get('workspaces/{workspace}/list-hygiene', [WorkspaceListHygieneController::class, 'show']);
    Route::post('workspaces/{workspace}/contacts/{contact}/unsubscribe', [ContactController::class, 'unsubscribe']);

    // Contact Import Routes
    Route::get('workspaces/{workspace}/imports', [ContactImportController::class, 'index']);
    Route::post('workspaces/{workspace}/imports', [ContactImportController::class, 'store'])
        ->middleware('workspace.permission:imports.write');
    Route::get('workspaces/{workspace}/imports/{import}', [ContactImportController::class, 'show']);
    Route::post('workspaces/{workspace}/imports/{import}/cancel', [ContactImportController::class, 'cancel'])
        ->middleware('workspace.permission:imports.delete');
    Route::delete('workspaces/{workspace}/imports/{import}', [ContactImportController::class, 'destroy']);

    // Campaign Routes
    // Campaign Routes
    Route::get('workspaces/{workspace}/campaigns', [CampaignController::class, 'index']);
    Route::post('workspaces/{workspace}/campaigns', [CampaignController::class, 'store']);
    Route::post('workspaces/{workspace}/campaigns/engagement/merge', [CampaignController::class, 'engagementMerge']);
    Route::post('workspaces/{workspace}/campaigns/engagement/merge/pdf', [CampaignController::class, 'engagementMergePdf']);
    Route::get('workspaces/{workspace}/campaigns/engagement/period', [CampaignController::class, 'engagementPeriod']);
    Route::get('workspaces/{workspace}/campaigns/engagement/period/pdf', [CampaignController::class, 'engagementPeriodPdf']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}', [CampaignController::class, 'show']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/engagement', [CampaignController::class, 'engagement']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/engagement/export', [CampaignController::class, 'engagementExport']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/engagement/delivery-problems', [CampaignController::class, 'engagementDeliveryProblems']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/engagement/recipients', [CampaignController::class, 'engagementRecipients']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/engagement/pdf', [CampaignController::class, 'engagementPdf']);
    Route::put('workspaces/{workspace}/campaigns/{campaign}', [CampaignController::class, 'update']);
    Route::delete('workspaces/{workspace}/campaigns/bulk-delete', [CampaignController::class, 'bulkDestroy']);
    Route::delete('workspaces/{workspace}/campaigns/{campaign}', [CampaignController::class, 'destroy']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/audience-count', [CampaignController::class, 'audienceCount']);
    Route::match(['get', 'post'], 'workspaces/{workspace}/campaigns/{campaign}/design/pdf', [CampaignController::class, 'designPdf']);
    Route::get('workspaces/{workspace}/campaigns/{campaign}/preview-html', [CampaignController::class, 'previewHtml'])
        ->middleware('workspace.permission:campaigns.send');
    Route::post('workspaces/{workspace}/campaigns/{campaign}/send', [CampaignController::class, 'send'])
        ->middleware('workspace.permission:campaigns.send');
    Route::post('workspaces/{workspace}/campaigns/{campaign}/schedule', [CampaignController::class, 'schedule'])
        ->middleware('workspace.permission:campaigns.send');
    Route::post('workspaces/{workspace}/campaigns/{campaign}/duplicate', [CampaignController::class, 'duplicate']);
    Route::post('workspaces/{workspace}/campaigns/{campaign}/relaunch', [CampaignController::class, 'relaunch'])
        ->middleware('workspace.permission:campaigns.send');
    Route::get('workspaces/{workspace}/campaigns/{campaign}/non-openers-count', [CampaignController::class, 'nonOpenersCount']);

    // Statistics assistant (NL → structured report queries)
    Route::post('workspaces/{workspace}/assistant/query', [AssistantController::class, 'query'])
        ->middleware(['workspace.permission:assistant.use', 'rate.limit.assistant']);
    Route::delete('workspaces/{workspace}/assistant/pending', [AssistantController::class, 'clearPending'])
        ->middleware('workspace.permission:assistant.use');
    Route::get('workspaces/{workspace}/assistant/exports/{export}', [AssistantController::class, 'showExport'])
        ->middleware('workspace.permission:assistant.use');
    Route::get('workspaces/{workspace}/assistant/exports/{export}/download', [AssistantController::class, 'downloadExport'])
        ->middleware('workspace.permission:assistant.use');

    // Test email routes (campaigns with is_test=true; excluded from Reports)
    Route::get('workspaces/{workspace}/test-emails', [TestEmailController::class, 'index']);
    Route::post('workspaces/{workspace}/test-emails', [TestEmailController::class, 'store'])
        ->middleware('workspace.permission:test_emails.write');
    Route::get('workspaces/{workspace}/test-emails/engagement/period', [TestEmailController::class, 'engagementPeriod']);
    Route::get('workspaces/{workspace}/test-emails/engagement/period/pdf', [TestEmailController::class, 'engagementPeriodPdf']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}', [TestEmailController::class, 'show']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}/engagement', [TestEmailController::class, 'engagement']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}/engagement/export', [TestEmailController::class, 'engagementExport']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}/engagement/delivery-problems', [TestEmailController::class, 'engagementDeliveryProblems']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}/engagement/recipients', [TestEmailController::class, 'engagementRecipients']);
    Route::put('workspaces/{workspace}/test-emails/{campaign}', [TestEmailController::class, 'update'])
        ->middleware('workspace.permission:test_emails.write');
    Route::delete('workspaces/{workspace}/test-emails/bulk-delete', [TestEmailController::class, 'bulkDestroy'])
        ->middleware('workspace.permission:test_emails.delete');
    Route::delete('workspaces/{workspace}/test-emails/{campaign}', [TestEmailController::class, 'destroy'])
        ->middleware('workspace.permission:test_emails.delete');
    Route::get('workspaces/{workspace}/test-emails/{campaign}/audience-count', [TestEmailController::class, 'audienceCount']);
    Route::match(['get', 'post'], 'workspaces/{workspace}/test-emails/{campaign}/design/pdf', [TestEmailController::class, 'designPdf']);
    Route::get('workspaces/{workspace}/test-emails/{campaign}/preview-html', [TestEmailController::class, 'previewHtml'])
        ->middleware('workspace.permission:test_emails.send');
    Route::post('workspaces/{workspace}/test-emails/{campaign}/send', [TestEmailController::class, 'send'])
        ->middleware('workspace.permission:test_emails.send');
    Route::post('workspaces/{workspace}/test-emails/{campaign}/duplicate', [TestEmailController::class, 'duplicate']);

    // Newsletter Routes (recurring campaigns)
    Route::get('workspaces/{workspace}/newsletters', [NewsletterController::class, 'index']);
    Route::post('workspaces/{workspace}/newsletters', [NewsletterController::class, 'store'])
        ->middleware('workspace.permission:newsletters.write');
    Route::get('workspaces/{workspace}/newsletters/{newsletter}', [NewsletterController::class, 'show']);
    Route::get('workspaces/{workspace}/newsletters/{newsletter}/engagement', [NewsletterController::class, 'engagement']);
    Route::get('workspaces/{workspace}/newsletters/{newsletter}/runs/{run}/engagement', [NewsletterController::class, 'runEngagement']);
    Route::get('workspaces/{workspace}/newsletters/{newsletter}/runs/{run}/engagement/export', [NewsletterController::class, 'runEngagementExport']);
    Route::get('workspaces/{workspace}/newsletters/{newsletter}/runs/{run}/engagement/recipients', [NewsletterController::class, 'runEngagementRecipients']);
    Route::put('workspaces/{workspace}/newsletters/{newsletter}', [NewsletterController::class, 'update'])
        ->middleware('workspace.permission:newsletters.write');
    Route::delete('workspaces/{workspace}/newsletters/{newsletter}', [NewsletterController::class, 'destroy'])
        ->middleware('workspace.permission:newsletters.delete');
    Route::get('workspaces/{workspace}/newsletters/{newsletter}/preview-html', [NewsletterController::class, 'previewHtml'])
        ->middleware('workspace.permission:newsletters.send');
    Route::post('workspaces/{workspace}/newsletters/{newsletter}/test-feed', [NewsletterController::class, 'testFeed'])
        ->middleware('workspace.permission:newsletters.write');
    Route::post('workspaces/{workspace}/newsletters/{newsletter}/send-now', [NewsletterController::class, 'sendNow'])
        ->middleware('workspace.permission:newsletters.send');
    Route::post('workspaces/{workspace}/newsletters/{newsletter}/pause', [NewsletterController::class, 'pause'])
        ->middleware('workspace.permission:newsletters.write');
    Route::post('workspaces/{workspace}/newsletters/{newsletter}/resume', [NewsletterController::class, 'resume'])
        ->middleware('workspace.permission:newsletters.write');

    // Email Template Routes
    Route::get('workspaces/{workspace}/email-templates', [EmailTemplateController::class, 'index']);
    Route::post('workspaces/{workspace}/email-templates', [EmailTemplateController::class, 'store']);
    Route::get('workspaces/{workspace}/email-templates/{emailTemplate}', [EmailTemplateController::class, 'show']);
    Route::put('workspaces/{workspace}/email-templates/{emailTemplate}', [EmailTemplateController::class, 'update']);
    Route::post('workspaces/{workspace}/email-templates/{emailTemplate}/move', [EmailTemplateController::class, 'move']);
    Route::delete('workspaces/{workspace}/email-templates/{emailTemplate}', [EmailTemplateController::class, 'destroy']);

    Route::get('workspaces/{workspace}/email-assets', [EmailAssetController::class, 'index']);
    Route::post('workspaces/{workspace}/email-assets', [EmailAssetController::class, 'store']);
    Route::delete('workspaces/{workspace}/email-assets/{assetId}', [EmailAssetController::class, 'destroy']);

    // Contact Tag Routes
    Route::apiResource('workspaces.tags', ContactTagController::class)->parameters([
        'tags' => 'tag'
    ]);
    Route::get('workspaces/{workspace}/tags/{tag}/contacts', [ContactTagController::class, 'contacts']);

    // Behavioral segments
    Route::post('workspaces/{workspace}/segments/preview-count', [SegmentController::class, 'previewCountDraft']);
    Route::get('workspaces/{workspace}/segments/{segment}/preview-count', [SegmentController::class, 'previewCount']);
    Route::apiResource('workspaces.segments', SegmentController::class);

    // Workspace API keys & field mapping (form integrations)
    Route::get('workspaces/{workspace}/api-keys', [WorkspaceApiKeyController::class, 'index']);
    Route::post('workspaces/{workspace}/api-keys', [WorkspaceApiKeyController::class, 'store'])
        ->middleware('workspace.permission:integrations.write');
    Route::put('workspaces/{workspace}/api-keys/{apiKey}', [WorkspaceApiKeyController::class, 'update'])
        ->middleware('workspace.permission:integrations.write');
    Route::delete('workspaces/{workspace}/api-keys/{apiKey}', [WorkspaceApiKeyController::class, 'destroy'])
        ->middleware('workspace.permission:integrations.delete');
    Route::post('workspaces/{workspace}/field-mapping/suggest', [WorkspaceApiKeyController::class, 'suggestMapping'])
        ->middleware('workspace.permission:integrations.read');
    Route::get('workspaces/{workspace}/form-submissions/recent', [WorkspaceApiKeyController::class, 'recentSubmissions']);
    Route::get('workspaces/{workspace}/integrations/public-endpoint', [WorkspaceApiKeyController::class, 'publicEndpoint']);

    // Workspace workflows (behavior automation)
    Route::get('workspaces/{workspace}/workflows', [WorkflowController::class, 'index']);
    Route::post('workspaces/{workspace}/workflows', [WorkflowController::class, 'store'])
        ->middleware('workspace.permission:integrations.write');
    Route::get('workspaces/{workspace}/workflows/{workflow}', [WorkflowController::class, 'show']);
    Route::put('workspaces/{workspace}/workflows/{workflow}', [WorkflowController::class, 'update'])
        ->middleware('workspace.permission:integrations.write');
    Route::delete('workspaces/{workspace}/workflows/{workflow}', [WorkflowController::class, 'destroy'])
        ->middleware('workspace.permission:integrations.write');
    Route::post('workspaces/{workspace}/workflows/{workflow}/activate', [WorkflowController::class, 'activate'])
        ->middleware('workspace.permission:integrations.write');
    Route::post('workspaces/{workspace}/workflows/{workflow}/pause', [WorkflowController::class, 'pause'])
        ->middleware('workspace.permission:integrations.write');
    Route::get('workspaces/{workspace}/workflows/{workflow}/enrollments', [WorkflowController::class, 'enrollments']);

    // Landing pages
    Route::get('workspaces/{workspace}/landing-pages', [LandingPageController::class, 'index']);
    Route::post('workspaces/{workspace}/landing-pages', [LandingPageController::class, 'store']);
    Route::get('workspaces/{workspace}/landing-pages/{landingPage}', [LandingPageController::class, 'show']);
    Route::put('workspaces/{workspace}/landing-pages/{landingPage}', [LandingPageController::class, 'update']);
    Route::get('workspaces/{workspace}/landing-pages/{landingPage}/preview-html', [LandingPageController::class, 'previewHtml']);
    Route::get('workspaces/{workspace}/landing-pages/{landingPage}/preview-link', [LandingPageController::class, 'previewLink']);
    Route::delete('workspaces/{workspace}/landing-pages/{landingPage}', [LandingPageController::class, 'destroy']);
    Route::post('workspaces/{workspace}/landing-pages/{landingPage}/duplicate', [LandingPageController::class, 'duplicate']);
    Route::post('workspaces/{workspace}/landing-pages/{landingPage}/publish', [LandingPageController::class, 'publish']);
    Route::post('workspaces/{workspace}/landing-pages/{landingPage}/unpublish', [LandingPageController::class, 'unpublish']);
    Route::put('workspaces/{workspace}/pages-subdomain', [LandingPageController::class, 'updateSubdomain']);
    Route::get('workspaces/{workspace}/pages-domain', [PagesCustomDomainController::class, 'show']);
    Route::post('workspaces/{workspace}/pages-domain', [PagesCustomDomainController::class, 'store']);
    Route::post('workspaces/{workspace}/pages-domain/check', [PagesCustomDomainController::class, 'check']);
    Route::delete('workspaces/{workspace}/pages-domain', [PagesCustomDomainController::class, 'destroy']);

    Route::prefix('workspaces/{workspace}/rate-limiting')->group(function () {
        Route::get('/stats', [WorkspaceRateLimitController::class, 'stats']);
        Route::get('/blocks', [WorkspaceRateLimitController::class, 'recentBlocks']);
    });

    Route::prefix('workspaces/{workspace}/gdpr')->group(function () {
        Route::get('/settings', [WorkspaceGdprController::class, 'settings']);
        Route::put('/settings', [WorkspaceGdprController::class, 'updateSettings']);
        Route::get('/requests', [WorkspaceGdprController::class, 'listRequests']);
        Route::post('/requests/{contactDataRequest}/deny', [WorkspaceGdprController::class, 'denyRequest']);
        Route::get('/audit-log', [WorkspaceGdprController::class, 'auditLog']);
        Route::get('/retention-policies', [WorkspaceGdprController::class, 'listRetentionPolicies']);
        Route::post('/retention-policies', [WorkspaceGdprController::class, 'createRetentionPolicy']);
        Route::delete('/retention-policies/{policy}', [WorkspaceGdprController::class, 'deleteRetentionPolicy']);
        Route::get('/privacy-policies', [WorkspaceGdprController::class, 'listPrivacyPolicies']);
        Route::post('/privacy-policies', [WorkspaceGdprController::class, 'publishPrivacyPolicy']);
        Route::get('/compliance', [WorkspaceGdprController::class, 'complianceChecklist']);
    });
});
