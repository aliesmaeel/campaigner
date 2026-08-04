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

        $this->assertSame(AssistantIntents::CREATE_SEGMENT_NON_OPENERS, $result['intent']);
        $this->assertTrue($result['args']['use_latest'] ?? false);
        $this->assertArrayNotHasKey('use_last_non_openers', $result['args']);
    }

    public function test_create_segment_for_them_uses_last_context(): void
    {
        $result = $this->translator->translate(
            'create a segment for them',
            $this->workspace,
        );

        $this->assertSame(AssistantIntents::CREATE_SEGMENT_NON_OPENERS, $result['intent']);
        $this->assertTrue($result['args']['use_last_non_openers'] ?? false);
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
