<?php

namespace Tests\Feature;

use App\Services\CampaignDesignPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CampaignDesignPdfTest extends TestCase
{
    use RefreshDatabase;

    public function test_design_pdf_downloads_saved_design(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, [
            'name' => 'Spring Launch',
            'content_html' => '<table><tr><td><h1>Hello</h1></td></tr></table>',
        ]);

        $response = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/design/pdf");

        $response->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')
            ->assertHeader('Content-Disposition', 'attachment; filename="spring-launch-design.pdf"');

        $this->assertStringStartsWith('%PDF', $response->getContent());
    }

    public function test_design_pdf_rejects_campaign_without_content(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['content_html' => null]);

        $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/design/pdf")
            ->assertStatus(422);
    }

    public function test_design_pdf_renders_posted_html_from_editor(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $campaign = $this->makeCampaign($workspace, $user, ['name' => 'Draft', 'content_html' => null]);

        $response = $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/campaigns/{$campaign->id}/design/pdf", [
                'html' => '<h1>Unsaved draft</h1>',
            ]);

        $response->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $this->assertStringStartsWith('%PDF', $response->getContent());
    }

    public function test_remote_asset_rule_blocks_private_hosts(): void
    {
        $service = new CampaignDesignPdfService();

        $this->assertFalse($service->isPublicUrl('http://127.0.0.1/x.png')[0]);
        $this->assertFalse($service->isPublicUrl('http://169.254.169.254/latest/meta-data')[0]);
        $this->assertFalse($service->isPublicUrl('http://10.0.0.5/x.png')[0]);
        $this->assertFalse($service->isPublicUrl('http://localhost/x.png')[0]);
        $this->assertFalse($service->isPublicUrl('http://[::1]/x.png')[0]);
        $this->assertTrue($service->isPublicUrl('https://8.8.8.8/x.png')[0]);
    }
}
