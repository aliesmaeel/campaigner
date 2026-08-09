<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class PublicAssistantTest extends TestCase
{
    use RefreshDatabase;

    public function test_query_requires_question(): void
    {
        $this->postJson('/api/public/assistant/query', [])
            ->assertStatus(422);
    }

    public function test_query_returns_heuristic_answer_without_gemini(): void
    {
        config(['services.assistant.gemini.api_key' => '']);

        $this->postJson('/api/public/assistant/query', [
            'question' => 'How much does it cost?',
        ])
            ->assertOk()
            ->assertJsonStructure(['answer', 'links'])
            ->assertJsonPath('links.0.label', 'Sign up free');
    }

    public function test_query_uses_gemini_when_configured(): void
    {
        config([
            'services.assistant.gemini.api_key' => 'test-key',
            'services.assistant.gemini.base_url' => 'https://generativelanguage.example/v1beta',
            'services.assistant.gemini.model' => 'gemini-test',
        ]);

        Http::fake([
            'generativelanguage.example/*' => Http::response([
                'candidates' => [
                    [
                        'content' => [
                            'parts' => [
                                ['text' => 'SwiftCampaign has Free and paid plans. See Pricing for details.'],
                            ],
                        ],
                    ],
                ],
            ], 200),
        ]);

        $this->postJson('/api/public/assistant/query', [
            'question' => 'Tell me about pricing',
        ])
            ->assertOk()
            ->assertJsonPath('answer', 'SwiftCampaign has Free and paid plans. See Pricing for details.');
    }
}
