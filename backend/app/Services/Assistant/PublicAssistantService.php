<?php

namespace App\Services\Assistant;

use App\Exceptions\AssistantTranslationException;
use App\Support\PublicAssistantKnowledge;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class PublicAssistantService
{
    public function isAvailable(): bool
    {
        return (string) config('services.assistant.gemini.api_key') !== '';
    }

    /**
     * @return array{answer: string, links?: list<array{label: string, path: string}>}
     */
    public function answer(string $question): array
    {
        $question = trim($question);
        if ($question === '') {
            throw new AssistantTranslationException(
                'Please ask a question.',
                'Try “What does SwiftCampaign do?” or “How much does it cost?”.',
                422,
            );
        }

        if (! $this->isAvailable()) {
            return $this->withSuggestedLinks(PublicAssistantKnowledge::heuristicAnswer($question));
        }

        $model = (string) config('services.assistant.gemini.model', 'gemini-flash-latest');
        $base = rtrim((string) config('services.assistant.gemini.base_url'), '/');
        $key = (string) config('services.assistant.gemini.api_key');
        $timeout = (int) config('services.assistant.gemini.timeout', 20);

        $url = "{$base}/models/{$model}:generateContent?key=".urlencode($key);

        $system = PublicAssistantKnowledge::systemPrompt()
            ."\n\n".PublicAssistantKnowledge::planSummary();

        $payload = [
            'systemInstruction' => [
                'parts' => [['text' => $system]],
            ],
            'contents' => [
                [
                    'role' => 'user',
                    'parts' => [['text' => $question]],
                ],
            ],
            'generationConfig' => [
                'temperature' => 0.35,
                'maxOutputTokens' => 768,
            ],
        ];

        try {
            $response = Http::timeout($timeout)
                ->acceptJson()
                ->asJson()
                ->post($url, $payload);
        } catch (\Throwable $e) {
            Log::warning('public_assistant.gemini.http_error', ['message' => $e->getMessage()]);

            return $this->withSuggestedLinks(PublicAssistantKnowledge::heuristicAnswer($question));
        }

        if (! $response->successful()) {
            Log::warning('public_assistant.gemini.bad_response', [
                'status' => $response->status(),
                'body' => mb_substr($response->body(), 0, 500),
            ]);

            return $this->withSuggestedLinks(PublicAssistantKnowledge::heuristicAnswer($question));
        }

        $parts = data_get($response->json(), 'candidates.0.content.parts', []);
        if (! is_array($parts)) {
            $parts = [];
        }

        $text = $this->extractTextReply($parts);
        if ($text === '') {
            return $this->withSuggestedLinks(PublicAssistantKnowledge::heuristicAnswer($question));
        }

        return $this->withSuggestedLinks($text);
    }

    /**
     * @param  list<mixed>  $parts
     */
    private function extractTextReply(array $parts): string
    {
        $chunks = [];
        foreach ($parts as $part) {
            if (! is_array($part)) {
                continue;
            }
            $text = $part['text'] ?? null;
            if (is_string($text) && trim($text) !== '') {
                $chunks[] = trim($text);
            }
        }

        $combined = trim(implode("\n\n", $chunks));

        return $combined === '' ? '' : mb_substr($combined, 0, 4000);
    }

    /**
     * @return array{answer: string, links: list<array{label: string, path: string}>}
     */
    private function withSuggestedLinks(string $answer): array
    {
        $frontend = rtrim((string) config('services.frontend.url', 'https://swiftcampaign.net'), '/');

        return [
            'answer' => $answer,
            'links' => [
                ['label' => 'Sign up free', 'path' => "{$frontend}/signup"],
                ['label' => 'Live demo', 'path' => "{$frontend}/demo"],
                ['label' => 'Pricing', 'path' => "{$frontend}/#pricing"],
                ['label' => 'Features', 'path' => "{$frontend}/#features"],
            ],
        ];
    }
}
