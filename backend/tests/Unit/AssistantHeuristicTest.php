<?php

namespace Tests\Unit;

use App\Models\Workspace;
use App\Services\Assistant\HeuristicQueryTranslator;
use App\Support\AssistantIntents;
use PHPUnit\Framework\TestCase;

class AssistantHeuristicTest extends TestCase
{
    private HeuristicQueryTranslator $translator;

    private Workspace $workspace;

    protected function setUp(): void
    {
        parent::setUp();
        $this->translator = new HeuristicQueryTranslator;
        $this->workspace = new Workspace;
        $this->workspace->id = 1;
        $this->workspace->name = 'Test';
    }

    public function test_create_segment_for_non_openers_last_campaign(): void
    {
        $result = $this->translator->translate(
            'create a segment for non openers for the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('non_openers', $result['args']['audience'] ?? null);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }

    public function test_create_segment_for_clickers_last_campaign(): void
    {
        $result = $this->translator->translate(
            'create a segment for the clickers links customers for the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('clickers', $result['args']['audience'] ?? null);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }

    public function test_create_segment_for_openers(): void
    {
        $result = $this->translator->translate(
            'create a segment of openers for the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('openers', $result['args']['audience'] ?? null);
    }

    public function test_create_segment_for_them_uses_last_context(): void
    {
        $result = $this->translator->translate(
            'create a segment for them',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertTrue($result['args']['use_last_audience'] ?? false);
    }

    public function test_create_me_a_segment_for_non_openers(): void
    {
        $result = $this->translator->translate(
            'create me a segment for non-openers for the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('non_openers', $result['args']['audience'] ?? null);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }

    public function test_create_segment_opened_campaign_last_3_days(): void
    {
        $result = $this->translator->translate(
            'i want to make segment for people who opened my campaign in the last 3 days',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('openers', $result['args']['audience'] ?? null);
        $this->assertSame(3, $result['args']['within_days'] ?? null);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }

    public function test_create_segment_opened_last_30_days(): void
    {
        $result = $this->translator->translate(
            'create a segment of contacts who opened in the last 30 days',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('engagement_window', $result['args']['condition_type'] ?? null);
        $this->assertSame('open', $result['args']['event'] ?? null);
        $this->assertSame('did', $result['args']['operator'] ?? null);
        $this->assertSame(30, $result['args']['within_days'] ?? null);
    }

    public function test_create_segment_did_not_receive_last_campaign(): void
    {
        $result = $this->translator->translate(
            'create a segment of contacts who did not receive the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('not_received', $result['args']['audience'] ?? null);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }

    public function test_create_segment_with_tag(): void
    {
        $result = $this->translator->translate(
            'create a segment for contacts with tag VIP',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT, $result['intent']);
        $this->assertSame('tag', $result['args']['condition_type'] ?? null);
        $this->assertSame('vip', mb_strtolower((string) ($result['args']['tag_name'] ?? '')));
    }

    public function test_non_openers_count_still_works(): void
    {
        $result = $this->translator->translate(
            'non openers for the last campaign',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::GET_NON_OPENERS, $result['intent']);
        $this->assertTrue($result['args']['use_latest'] ?? false);
    }
}
