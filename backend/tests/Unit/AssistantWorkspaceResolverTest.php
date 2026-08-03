<?php

namespace Tests\Unit;

use App\Models\Workspace;
use App\Support\AssistantWorkspaceResolver;
use Illuminate\Support\Collection;
use PHPUnit\Framework\TestCase;

class AssistantWorkspaceResolverTest extends TestCase
{
    public function test_extract_from_text_current_and_named(): void
    {
        $a = AssistantWorkspaceResolver::extractFromText('Create contact in this workspace');
        $this->assertTrue($a['use_current_workspace'] ?? false);

        $b = AssistantWorkspaceResolver::extractFromText('Add contact jane@x.com in workspace Marketing');
        $this->assertSame('Marketing', $b['workspace_name'] ?? null);

        $c = AssistantWorkspaceResolver::extractFromText('create a contact for demo workspace');
        // no clear in/for workspace phrase without "in … workspace"
        $this->assertArrayNotHasKey('workspace_name', $c);

        $d = AssistantWorkspaceResolver::extractFromText('create contact in Sales workspace please');
        $this->assertSame('Sales', $d['workspace_name'] ?? null);
    }

    public function test_match_by_name_aliases_and_exact(): void
    {
        $current = new Workspace(['name' => 'Alpha', 'slug' => 'alpha']);
        $current->id = 1;
        $other = new Workspace(['name' => 'Beta', 'slug' => 'beta']);
        $other->id = 2;
        $memberships = new Collection([$current, $other]);
        $available = AssistantWorkspaceResolver::availableList($memberships, $current);

        $cur = AssistantWorkspaceResolver::matchByName('this', $memberships, $current, $available);
        $this->assertSame('resolved', $cur['status']);
        $this->assertSame(1, (int) $cur['workspace']->id);

        $named = AssistantWorkspaceResolver::matchByName('Beta', $memberships, $current, $available);
        $this->assertSame('resolved', $named['status']);
        $this->assertSame(2, (int) $named['workspace']->id);

        $missing = AssistantWorkspaceResolver::matchByName('Gamma', $memberships, $current, $available);
        $this->assertSame('not_found', $missing['status']);
    }

    public function test_plain_create_message_has_no_workspace_hint(): void
    {
        $hints = AssistantWorkspaceResolver::extractFromText(
            'i want to create contact with name test and email test@gmail.com'
        );
        $this->assertSame([], $hints);
    }
}
