<?php

namespace App\Services\Assistant;

use App\Contracts\QueryTranslationService;
use App\Exceptions\AssistantTranslationException;
use App\Models\Workspace;
use App\Support\AssistantIntents;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class GeminiQueryTranslator implements QueryTranslationService
{
    public function __construct(
        private HeuristicQueryTranslator $heuristic,
    ) {}

    public function isAvailable(): bool
    {
        return (string) config('services.assistant.gemini.api_key') !== '';
    }

    public function translate(string $question, Workspace $workspace): array
    {
        if (! $this->isAvailable()) {
            throw new AssistantTranslationException(
                'The statistics assistant is not configured (missing Gemini API key).',
                'Set GEMINI_API_KEY, or set ASSISTANT_DRIVER=heuristic for keyword matching.',
                503,
            );
        }

        $question = trim($question);
        if ($question === '') {
            throw new AssistantTranslationException(
                'Ask a question about campaign engagement, non-openers, comparisons, or segment exports.',
            );
        }

        $model = (string) config('services.assistant.gemini.model', 'gemini-flash-latest');
        $base = rtrim((string) config('services.assistant.gemini.base_url'), '/');
        $key = (string) config('services.assistant.gemini.api_key');
        $timeout = (int) config('services.assistant.gemini.timeout', 20);

        $url = "{$base}/models/{$model}:generateContent?key=".urlencode($key);

        $wsName = trim((string) ($workspace->name ?? ''));
        $context = 'Current workspace id: '.$workspace->id
            .($wsName !== '' ? "; name: {$wsName}" : '')
            .'. All create/report actions apply only to this workspace.';

        $payload = [
            'systemInstruction' => [
                'parts' => [['text' => AssistantIntents::systemPrompt()."\n".$context]],
            ],
            'contents' => [
                [
                    'role' => 'user',
                    'parts' => [['text' => $question]],
                ],
            ],
            'tools' => [
                ['functionDeclarations' => AssistantIntents::functionDeclarations()],
            ],
            'toolConfig' => [
                'functionCallingConfig' => [
                    // AUTO: do not force a random intent for follow-ups like “which workspace?”
                    'mode' => 'AUTO',
                ],
            ],
            'generationConfig' => [
                'temperature' => 0.1,
                'maxOutputTokens' => 512,
            ],
        ];

        try {
            $response = Http::timeout($timeout)
                ->acceptJson()
                ->asJson()
                ->post($url, $payload);
        } catch (\Throwable $e) {
            Log::warning('assistant.gemini.http_error', ['message' => $e->getMessage()]);

            return $this->fallbackHeuristic(
                $question,
                $workspace,
                'The AI translator timed out or could not be reached.',
            );
        }

        if ($response->status() === 429 || ! $response->successful()) {
            Log::warning('assistant.gemini.bad_response', [
                'status' => $response->status(),
                'body' => mb_substr($response->body(), 0, 500),
            ]);

            return $this->fallbackHeuristic(
                $question,
                $workspace,
                $response->status() === 429
                    ? 'Gemini quota or rate limit hit.'
                    : 'Gemini returned an error.',
            );
        }

        $parts = data_get($response->json(), 'candidates.0.content.parts', []);
        foreach ($parts as $part) {
            $fc = $part['functionCall'] ?? $part['function_call'] ?? null;
            if (! is_array($fc) || empty($fc['name'])) {
                continue;
            }

            $intent = (string) $fc['name'];
            if (! AssistantIntents::isValid($intent)) {
                continue;
            }

            $args = $fc['args'] ?? $fc['arguments'] ?? [];
            if (is_string($args)) {
                $decoded = json_decode($args, true);
                $args = is_array($decoded) ? $decoded : [];
            }
            if (! is_array($args)) {
                $args = [];
            }

            return ['intent' => $intent, 'args' => $args];
        }

        return $this->fallbackHeuristic(
            $question,
            $workspace,
            'Gemini did not return a supported function call.',
        );
    }

    /**
     * @return array{intent: string, args: array<string, mixed>}
     */
    private function fallbackHeuristic(string $question, Workspace $workspace, string $reason): array
    {
        try {
            return $this->heuristic->translate($question, $workspace);
        } catch (AssistantTranslationException $e) {
            throw new AssistantTranslationException(
                $reason.' Try a clearer report question, or set ASSISTANT_DRIVER=heuristic.',
                $e->suggestion,
                503,
            );
        }
    }
}
