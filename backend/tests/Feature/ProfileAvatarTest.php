<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class ProfileAvatarTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_upload_and_replace_an_avatar(): void
    {
        Storage::fake('public');
        ['user' => $user] = $this->createUserWithWorkspace();

        $first = $this->actingAsUser($user)
            ->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->image('me.png', 200, 200)])
            ->assertOk()
            ->json('avatar_url');

        $this->assertStringContainsString("/storage/avatars/{$user->id}/", $first);
        $firstPath = 'avatars/'.substr($first, strpos($first, '/avatars/') + 9);
        Storage::disk('public')->assertExists($firstPath);

        // Replacing removes the previous file so uploads don't accumulate.
        $second = $this->actingAsUser($user)
            ->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->image('new.jpg')])
            ->assertOk()
            ->json('avatar_url');

        $this->assertNotSame($first, $second);
        Storage::disk('public')->assertMissing($firstPath);
        $this->assertSame($second, $user->fresh()->avatar_url);
    }

    public function test_remove_clears_the_url_and_deletes_our_file(): void
    {
        Storage::fake('public');
        ['user' => $user] = $this->createUserWithWorkspace();

        $url = $this->actingAsUser($user)
            ->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->image('me.png')])
            ->json('avatar_url');
        $path = 'avatars/'.substr($url, strpos($url, '/avatars/') + 9);

        $this->actingAsUser($user)->deleteJson('/api/auth/avatar')->assertOk()->assertJsonPath('avatar_url', null);
        Storage::disk('public')->assertMissing($path);
    }

    public function test_remove_leaves_a_google_hosted_avatar_alone_on_disk(): void
    {
        Storage::fake('public');
        ['user' => $user] = $this->createUserWithWorkspace();
        $user->forceFill(['avatar_url' => 'https://lh3.googleusercontent.com/a/photo'])->save();

        $this->actingAsUser($user)->deleteJson('/api/auth/avatar')->assertOk()->assertJsonPath('avatar_url', null);
    }

    public function test_rejects_non_images_and_oversized_files(): void
    {
        Storage::fake('public');
        ['user' => $user] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->create('doc.pdf', 100, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertStatus(422);

        $this->actingAsUser($user)
            ->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->image('huge.png')->size(3000)], ['Accept' => 'application/json'])
            ->assertStatus(422);
    }

    public function test_guests_cannot_upload(): void
    {
        $this->post('/api/auth/avatar', ['avatar' => UploadedFile::fake()->image('me.png')], ['Accept' => 'application/json'])
            ->assertUnauthorized();
    }
}
