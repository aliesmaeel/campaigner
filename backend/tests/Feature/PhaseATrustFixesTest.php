<?php

namespace Tests\Feature;

use App\Jobs\ProcessContactImport;
use App\Models\Contact;
use App\Models\ContactImport;
use App\Models\EmailSend;
use App\Models\EmailSuppression;
use App\Models\Plan;
use App\Models\User;
use App\Services\ContactNormalizationService;
use App\Services\ContactTaggingService;
use App\Services\PaygMeterService;
use App\Support\PlanLimits;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PhaseATrustFixesTest extends TestCase
{
    use RefreshDatabase;

    public function test_import_skips_suppressed_emails_and_respects_contact_limit(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $plan = Plan::create([
            'name' => 'Tiny',
            'slug' => 'tiny-'.uniqid(),
            'price_cents' => 1000,
            'currency' => 'usd',
            'interval' => 'month',
            'contacts_limit' => 1,
            'emails_per_month_limit' => 1000,
            'workspaces_limit' => 1,
            'is_active' => true,
        ]);
        $user->forceFill([
            'plan_id' => $plan->id,
            'subscription_status' => 'active',
        ])->save();

        EmailSuppression::suppress('bounce@example.com', 'hard_bounce');

        $this->makeContact($workspace, ['email' => 'existing@example.com']);

        $csv = "email,first_name\n"
            ."bounce@example.com,Bad\n"
            ."new1@example.com,One\n"
            ."new2@example.com,Two\n";
        $file = \Illuminate\Http\UploadedFile::fake()->createWithContent('contacts.csv', $csv);

        $response = $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
            ], [
                'Accept' => 'application/json',
            ])
            ->assertCreated();

        $import = ContactImport::findOrFail($response->json('import.id'));
        if ($import->status !== 'completed') {
            (new ProcessContactImport($import))->handle(
                app(ContactNormalizationService::class),
                app(ContactTaggingService::class),
            );
            $import->refresh();
        }

        $this->assertSame('completed', $import->status);
        $this->assertSame(0, $import->successful_imports);
        $this->assertSame(3, $import->failed_imports);

        $this->assertFalse(Contact::where('email', 'bounce@example.com')->exists());
        $this->assertFalse(Contact::where('email', 'new1@example.com')->exists());
        $this->assertSame(1, Contact::where('workspace_id', $workspace->id)->count());

        if ($import->file_path && Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }
    }

    public function test_plan_limits_treat_trialing_as_paid(): void
    {
        $plan = Plan::create([
            'name' => 'Growth',
            'slug' => 'growth-'.uniqid(),
            'price_cents' => 5000,
            'currency' => 'usd',
            'interval' => 'month',
            'contacts_limit' => 10000,
            'emails_per_month_limit' => 50000,
            'workspaces_limit' => 3,
            'is_active' => true,
        ]);

        $user = User::factory()->create([
            'plan_id' => $plan->id,
            'subscription_status' => 'trialing',
        ]);

        $limits = PlanLimits::for($user);
        $this->assertSame(10000, $limits['contacts_limit']);
        $this->assertSame(50000, $limits['emails_per_month_limit']);
    }

    public function test_plan_limits_treat_past_due_as_paid(): void
    {
        $plan = Plan::create([
            'name' => 'Scale',
            'slug' => 'scale-'.uniqid(),
            'price_cents' => 50000,
            'currency' => 'usd',
            'interval' => 'month',
            'contacts_limit' => 75000,
            'emails_per_month_limit' => 100000,
            'workspaces_limit' => 5,
            'is_active' => true,
        ]);

        $user = User::factory()->create([
            'plan_id' => $plan->id,
            'subscription_status' => 'past_due',
        ]);

        $limits = PlanLimits::for($user);
        $this->assertSame(75000, $limits['contacts_limit']);
        $this->assertSame(100000, $limits['emails_per_month_limit']);
    }

    public function test_workflow_email_sends_count_toward_plan_usage(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $contact = $this->makeContact($workspace);

        EmailSend::create([
            'sendable_type' => 'workflow',
            'sendable_id' => 1,
            'workspace_id' => $workspace->id,
            'contact_id' => $contact->id,
            'email' => $contact->email,
            'status' => 'sent',
            'sent_at' => now(),
        ]);

        $this->assertSame(1, PlanLimits::emailsUsedThisMonth($user));
        $this->assertSame(0, PlanLimits::campaignEmailsUsedThisMonth($user));
        $this->assertSame(1, PlanLimits::integrationEmailsUsedThisMonth($user));
    }

    public function test_payg_prepaid_estimate_does_not_fatal(): void
    {
        $plan = Plan::create([
            'name' => 'Starter',
            'slug' => 'starter-'.uniqid(),
            'price_cents' => 2900,
            'currency' => 'usd',
            'interval' => 'month',
            'contacts_limit' => 2500,
            'emails_per_month_limit' => 10000,
            'workspaces_limit' => 1,
            'is_active' => true,
        ]);

        $user = User::factory()->create([
            'plan_id' => $plan->id,
            'subscription_status' => 'active',
            'billing_interval' => 'month',
            'current_period_end' => now()->addDays(20),
            'canceled_at' => now(),
        ]);

        $cents = app(PaygMeterService::class)->estimateUnusedPrepaidCents($user);
        $this->assertIsInt($cents);
        $this->assertGreaterThan(0, $cents);
    }
}
