<?php

namespace Tests\Unit;

use App\Exceptions\AssistantTranslationException;
use App\Models\Workspace;
use App\Services\Assistant\HeuristicQueryTranslator;
use App\Support\AssistantIntents;
use App\Support\Permissions;
use PHPUnit\Framework\TestCase;

class AssistantHeuristicTest extends TestCase
{
    public function test_assistant_permission_defaults(): void
    {
        $this->assertContains(Permissions::ASSISTANT_USE, Permissions::all());
        $this->assertContains(Permissions::ASSISTANT_USE, Permissions::defaultsForRole('owner'));
        $this->assertContains(Permissions::ASSISTANT_USE, Permissions::defaultsForRole('admin'));
        $this->assertNotContains(Permissions::ASSISTANT_USE, Permissions::defaultsForRole('member'));
    }

    public function test_heuristic_maps_engagement_and_non_openers(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('How did my last campaign perform?', $ws);
        $this->assertSame(AssistantIntents::GET_CAMPAIGN_ENGAGEMENT, $a['intent']);
        $this->assertTrue($a['args']['use_latest']);

        $b = $t->translate("Who didn't open my last campaign?", $ws);
        $this->assertSame(AssistantIntents::GET_NON_OPENERS, $b['intent']);
    }

    public function test_heuristic_maps_campaign_recipient_export(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('export last campaign recipients as csv file', $ws);
        $this->assertSame(AssistantIntents::EXPORT_CAMPAIGN_RECIPIENTS, $a['intent']);
        $this->assertTrue($a['args']['use_latest']);
        $this->assertSame('all', $a['args']['audience']);
    }

    public function test_heuristic_maps_create_contact(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('Create a contact email jane@example.com first name Jane', $ws);
        $this->assertSame(AssistantIntents::CREATE_CONTACT, $a['intent']);
        $this->assertSame('jane@example.com', $a['args']['email']);

        $b = $t->translate('Create a contact email jane@example.com in workspace Marketing', $ws);
        $this->assertSame(AssistantIntents::CREATE_CONTACT, $b['intent']);
        $this->assertSame('Marketing', $b['args']['workspace_name'] ?? null);

        $c = $t->translate('Add a contact test@test.com in this workspace', $ws);
        $this->assertSame(AssistantIntents::CREATE_CONTACT, $c['intent']);
        $this->assertTrue($c['args']['use_current_workspace'] ?? false);
    }

    public function test_heuristic_maps_create_tag_and_attach(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('Create tag VIP customers', $ws);
        $this->assertSame(AssistantIntents::CREATE_TAG, $a['intent']);
        $this->assertSame('VIP customers', $a['args']['name']);

        $b = $t->translate('Tag jane@acme.com with VIP', $ws);
        $this->assertSame(AssistantIntents::ATTACH_CONTACT_TAG, $b['intent']);
        $this->assertSame('jane@acme.com', $b['args']['email']);
        $this->assertSame('VIP', $b['args']['tag_name']);
    }

    public function test_heuristic_maps_billing_howto_and_workspace(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('What is my current plan?', $ws);
        $this->assertSame(AssistantIntents::GET_BILLING_PLAN, $a['intent']);

        $b = $t->translate('When is my next payment?', $ws);
        $this->assertSame(AssistantIntents::GET_NEXT_PAYMENT, $b['intent']);

        $c = $t->translate('How much do I pay?', $ws);
        $this->assertSame(AssistantIntents::GET_NEXT_PAYMENT, $c['intent']);

        $d = $t->translate('How do I create a campaign?', $ws);
        $this->assertSame(AssistantIntents::GUIDE_HOWTO, $d['intent']);
        $this->assertSame('create_campaign', $d['args']['topic']);

        $e = $t->translate('How to import contacts from CSV?', $ws);
        $this->assertSame(AssistantIntents::GUIDE_HOWTO, $e['intent']);
        $this->assertSame('import_contacts', $e['args']['topic']);

        $f = $t->translate("but you didnt ask me which workspace", $ws);
        $this->assertSame(AssistantIntents::EXPLAIN_WORKSPACE, $f['intent']);

        $g = $t->translate('what are the workspaces i have', $ws);
        $this->assertSame(AssistantIntents::LIST_WORKSPACES, $g['intent']);

        $h = $t->translate('List my workspaces', $ws);
        $this->assertSame(AssistantIntents::LIST_WORKSPACES, $h['intent']);
    }

    public function test_heuristic_maps_top_openers(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('give me the email for the most person opened the emails campaigns', $ws);
        $this->assertSame(AssistantIntents::GET_TOP_OPENERS, $a['intent']);

        $b = $t->translate('Who opened the most campaigns?', $ws);
        $this->assertSame(AssistantIntents::GET_TOP_OPENERS, $b['intent']);
    }

    public function test_heuristic_maps_top_links(): void
    {
        $t = new HeuristicQueryTranslator;
        $ws = new Workspace;

        $a = $t->translate('give me the most clickable link in my campaigns', $ws);
        $this->assertSame(AssistantIntents::GET_TOP_LINKS, $a['intent']);

        $b = $t->translate('Which link got the most clicks?', $ws);
        $this->assertSame(AssistantIntents::GET_TOP_LINKS, $b['intent']);
    }

    public function test_heuristic_rejects_unrelated(): void
    {
        $this->expectException(AssistantTranslationException::class);
        (new HeuristicQueryTranslator)->translate('Delete all contacts please', new Workspace);
    }
}
