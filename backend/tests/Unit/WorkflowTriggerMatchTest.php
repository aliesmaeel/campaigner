<?php

namespace Tests\Unit;

use App\Models\Workflow;
use App\Services\WorkflowTriggerService;
use PHPUnit\Framework\TestCase;

class WorkflowTriggerMatchTest extends TestCase
{
    private function service(): WorkflowTriggerService
    {
        return new WorkflowTriggerService;
    }

    private function workflow(string $type, array $config): Workflow
    {
        $wf = new Workflow;
        $wf->trigger_type = $type;
        $wf->trigger_config = $config;

        return $wf;
    }

    public function test_tag_added_matches_tag_id(): void
    {
        $wf = $this->workflow(Workflow::TRIGGER_TAG_ADDED, ['tag_id' => 5]);
        $this->assertTrue($this->service()->matchesTrigger($wf, ['tag_id' => 5]));
        $this->assertFalse($this->service()->matchesTrigger($wf, ['tag_id' => 9]));
    }

    public function test_campaign_engagement_matches_campaign_and_event(): void
    {
        $wf = $this->workflow(Workflow::TRIGGER_CAMPAIGN_ENGAGEMENT, [
            'campaign_id' => 12,
            'event' => 'click',
        ]);
        $this->assertTrue($this->service()->matchesTrigger($wf, [
            'campaign_id' => 12,
            'event' => 'click',
        ]));
        $this->assertFalse($this->service()->matchesTrigger($wf, [
            'campaign_id' => 12,
            'event' => 'open',
        ]));
    }

    public function test_form_submission_null_matches_any(): void
    {
        $wf = $this->workflow(Workflow::TRIGGER_FORM_SUBMISSION, ['form_type' => null]);
        $this->assertTrue($this->service()->matchesTrigger($wf, ['form_type' => 'zapier']));
        $this->assertTrue($this->service()->matchesTrigger($wf, ['form_type' => 'landing_page']));
    }

    public function test_form_submission_filters_type(): void
    {
        $wf = $this->workflow(Workflow::TRIGGER_FORM_SUBMISSION, ['form_type' => 'zapier']);
        $this->assertTrue($this->service()->matchesTrigger($wf, ['form_type' => 'zapier']));
        $this->assertFalse($this->service()->matchesTrigger($wf, ['form_type' => 'landing_page']));
    }
}
