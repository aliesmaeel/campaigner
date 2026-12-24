<?php

namespace Tests\Feature;

use App\Jobs\ProcessContactImport;
use App\Models\Contact;
use App\Models\ContactImport;
use App\Models\ContactTag;
use App\Models\EmailSuppression;
use App\Services\ContactNormalizationService;
use App\Services\ContactTaggingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ContactImportTest extends TestCase
{
    use RefreshDatabase;

    public function test_import_requires_file(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/imports")
            ->assertStatus(422);
    }

    public function test_import_creates_contacts(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $csv = "email,first_name,last_name\nimport1@example.com,Imp,One\nimport2@example.com,Imp,Two\n";
        $file = UploadedFile::fake()->createWithContent('contacts.csv', $csv);

        $response = $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
            ], [
                'Accept' => 'application/json',
            ]);

        $response->assertCreated();
        $importId = $response->json('import.id');
        $this->assertNotNull($importId);

        $import = ContactImport::findOrFail($importId);
        if ($import->status !== 'completed') {
            (new ProcessContactImport($import))->handle(
                app(ContactNormalizationService::class),
                app(ContactTaggingService::class),
            );
            $import->refresh();
        }

        $this->assertSame('completed', $import->status);
        $this->assertTrue(Contact::where('workspace_id', $workspace->id)->where('email', 'import1@example.com')->exists());
        $this->assertTrue(Contact::where('workspace_id', $workspace->id)->where('email', 'import2@example.com')->exists());

        if ($import->file_path && Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }
    }

    public function test_member_without_import_write_is_forbidden(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        ['user' => $member] = $this->addWorkspaceMember($workspace, 'member');

        $file = UploadedFile::fake()->createWithContent('contacts.csv', "email\na@b.com\n");

        $this->actingAsUser($member)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
            ], [
                'Accept' => 'application/json',
            ])
            ->assertForbidden();
    }

    public function test_import_does_not_create_suppressed_contact(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        EmailSuppression::suppress('hard@bounce.com', 'hard_bounce');

        $csv = "email,first_name\nhard@bounce.com,Hard\nok@example.com,Ok\n";
        $file = UploadedFile::fake()->createWithContent('contacts.csv', $csv);

        $response = $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
            ], [
                'Accept' => 'application/json',
            ]);

        $response->assertCreated();
        $import = ContactImport::findOrFail($response->json('import.id'));
        if ($import->status !== 'completed') {
            (new ProcessContactImport($import))->handle(
                app(ContactNormalizationService::class),
                app(ContactTaggingService::class),
            );
            $import->refresh();
        }

        $this->assertSame('completed', $import->status);
        $this->assertFalse(Contact::where('email', 'hard@bounce.com')->exists());
        $this->assertTrue(Contact::where('email', 'ok@example.com')->exists());

        if ($import->file_path && Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }
    }

    public function test_import_index_isolated_by_workspace(): void
    {
        Bus::fake([ProcessContactImport::class]);

        ['user' => $userA, 'workspace' => $wsA] = $this->createUserWithWorkspace();
        ['user' => $userB, 'workspace' => $wsB] = $this->createUserWithWorkspace();

        $file = UploadedFile::fake()->createWithContent('contacts.csv', "email\na@b.com\n");
        $response = $this->actingAsUser($userA)
            ->post("/api/workspaces/{$wsA->id}/imports", ['file' => $file], ['Accept' => 'application/json'])
            ->assertCreated();

        $path = $response->json('import.file_path');
        if ($path && Storage::disk('public')->exists($path)) {
            Storage::disk('public')->delete($path);
        }

        $this->actingAsUser($userB)
            ->getJson("/api/workspaces/{$wsB->id}/imports")
            ->assertOk()
            ->assertJsonPath('total', 0);
    }

    public function test_import_applies_selected_tags_when_file_has_no_tags_column(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $vip = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'VIP',
            'color' => '#111827',
        ]);
        $newsletter = ContactTag::create([
            'workspace_id' => $workspace->id,
            'name' => 'Newsletter',
            'color' => '#2563eb',
        ]);

        $csv = "email,first_name\ntagged@example.com,Tagged\n";
        $file = UploadedFile::fake()->createWithContent('contacts.csv', $csv);

        $response = $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
                'tag_ids' => [$vip->id, $newsletter->id],
            ], [
                'Accept' => 'application/json',
            ]);

        $response->assertCreated();
        $import = ContactImport::findOrFail($response->json('import.id'));
        $this->assertEqualsCanonicalizing([$vip->id, $newsletter->id], $import->default_tag_ids);

        if ($import->status !== 'completed') {
            (new ProcessContactImport($import))->handle(
                app(ContactNormalizationService::class),
                app(ContactTaggingService::class),
            );
            $import->refresh();
        }

        $this->assertSame('completed', $import->status);
        $contact = Contact::where('workspace_id', $workspace->id)->where('email', 'tagged@example.com')->first();
        $this->assertNotNull($contact);
        $this->assertEqualsCanonicalizing(
            ['VIP', 'Newsletter'],
            $contact->tags()->pluck('contact_tags.name')->all()
        );

        if ($import->file_path && Storage::disk('public')->exists($import->file_path)) {
            Storage::disk('public')->delete($import->file_path);
        }
    }

    public function test_import_rejects_tags_from_another_workspace(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        ['workspace' => $otherWorkspace] = $this->createUserWithWorkspace();
        $foreignTag = ContactTag::create([
            'workspace_id' => $otherWorkspace->id,
            'name' => 'Foreign',
            'color' => '#000000',
        ]);

        $file = UploadedFile::fake()->createWithContent('contacts.csv', "email\na@example.com\n");

        $this->actingAsUser($user)
            ->post("/api/workspaces/{$workspace->id}/imports", [
                'file' => $file,
                'tag_ids' => [$foreignTag->id],
            ], [
                'Accept' => 'application/json',
            ])
            ->assertStatus(422)
            ->assertJsonPath('errors.tag_ids.0', 'One or more tags were not found in this workspace.');
    }
}
