<?php

namespace Tests\Feature;

use App\Models\EmailSuppression;
use App\Models\User;
use App\Services\SesSuppressionSyncService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class AdminSuppressionsListTest extends TestCase
{
    use RefreshDatabase;

    private function seedSuppressions(): void
    {
        EmailSuppression::suppress('bounced@example.com', EmailSuppression::REASON_HARD_BOUNCE, 'General');
        EmailSuppression::suppress('imported@example.com', EmailSuppression::REASON_HARD_BOUNCE, SesSuppressionSyncService::SUB_TYPE);
        EmailSuppression::suppress('angry@other.test', EmailSuppression::REASON_COMPLAINT);
    }

    public function test_non_admin_cannot_list_suppressions(): void
    {
        $user = User::factory()->create(['is_super_admin' => false]);

        $this->actingAsUser($user)
            ->getJson('/api/admin/deliverability/suppressions')
            ->assertForbidden();
    }

    public function test_super_admin_lists_suppressions_with_summary(): void
    {
        $this->seedSuppressions();
        $admin = User::factory()->create(['is_super_admin' => true]);

        $this->actingAsUser($admin)
            ->getJson('/api/admin/deliverability/suppressions')
            ->assertOk()
            ->assertJsonPath('total', 3)
            ->assertJsonPath('summary.total', 3)
            ->assertJsonPath('summary.from_ses', 1)
            ->assertJsonPath('summary.by_reason.hard_bounce', 2)
            ->assertJsonPath('summary.by_reason.complaint', 1);
    }

    public function test_filters_by_search_reason_and_source(): void
    {
        $this->seedSuppressions();
        $admin = User::factory()->create(['is_super_admin' => true]);

        $emails = fn (string $query) => collect(
            $this->actingAsUser($admin)->getJson("/api/admin/deliverability/suppressions?{$query}")->json('data')
        )->pluck('email')->sort()->values()->all();

        $this->assertSame(['angry@other.test'], $emails('search=OTHER.test'));
        $this->assertSame(['angry@other.test'], $emails('reason=complaint'));
        $this->assertSame(['imported@example.com'], $emails('source=ses'));
        $this->assertSame(['angry@other.test', 'bounced@example.com'], $emails('source=app'));
    }
}
