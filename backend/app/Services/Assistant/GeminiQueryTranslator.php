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
                'The AI assistant isn’t configured right now.',
                'Try again later, or ask a clearer question like “What is my current plan?”.',
                503,
            );
        }

        $question = trim($question);
        if ($question === '') {
            return [
                'intent' => AssistantIntents::ASSISTANT_HELP,
                'args' => [],
            ];
        }

        $model = (string) config('services.assistant.gemini.model', 'gemini-flash-latest');
        $base = rtrim((string) config('services.assistant.gemini.base_url'), '/');
        $key = (string) config('services.assistant.gemini.api_key');
        $timeout = (int) config('services.assistant.gemini.timeout', 20);

        $url = "{$base}/models/{$model}:generateContent?key=".urlencode($key);

        $wsName = trim((string) ($workspace->name ?? ''));
        $tz = (string) config('app.timezone', 'UTC');
        $now = now()->timezone($tz);
        $context = 'Current workspace id: '.$workspace->id
            .($wsName !== '' ? "; name: {$wsName}" : '')
            .'. All create/report actions apply only to this workspace. '
            ."Server time now: {$now->toDayDateTimeString()} ({$tz}).";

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
                    // AUTO: tools for product actions; plain text when nothing fits
                    'mode' => 'AUTO',
                ],
            ],
            'generationConfig' => [
                'temperature' => 0.4,
                'maxOutputTokens' => 1024,
            ],
        ];

        try {
            $response = Http::timeout($timeout)
                ->acceptJson()
                ->asJson()
                ->post($url, $payload);
        } catch (\Throwable $e) {
            Log::warning('assistant.gemini.http_error', ['message' => $e->getMessage()]);

            return $this->fallbackHeuristic($question, $workspace, 'http_error');
        }

        if ($response->status() === 429 || ! $response->successful()) {
            Log::warning('assistant.gemini.bad_response', [
                'status' => $response->status(),
                'body' => mb_substr($response->body(), 0, 500),
            ]);

            return $this->fallbackHeuristic(
                $question,
                $workspace,
                $response->status() === 429 ? 'rate_limit' : 'bad_response',
            );
        }

        $parts = data_get($response->json(), 'candidates.0.content.parts', []);
        if (! is_array($parts)) {
            $parts = [];
        }

        // Prefer a tool/function call when present
        foreach ($parts as $part) {
            if (! is_array($part)) {
                continue;
            }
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

        // No tool → use Gemini's plain-text reply
        $text = $this->extractTextReply($parts);
        if ($text !== '') {
            return [
                'intent' => AssistantIntents::ASSISTANT_REPLY,
                'args' => ['message' => $text],
            ];
        }

        return $this->fallbackHeuristic($question, $workspace, 'empty_response');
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
        if ($combined === '') {
            return '';
        }

        // Keep replies bounded for the chat UI
        return mb_substr($combined, 0, 4000);
    }

    /**
     * @return array{intent: string, args: array<string, mixed>}
     */
    private function fallbackHeuristic(string $question, Workspace $workspace, ?string $reason = null): array
    {
        try {
            return $this->heuristic->translate($question, $workspace);
        } catch (AssistantTranslationException $e) {
            Log::info('assistant.gemini.fallback_help', [
                'reason' => $reason,
                'heuristic' => $e->getMessage(),
            ]);

            return [
                'intent' => AssistantIntents::ASSISTANT_HELP,
                'args' => [],
            ];
        }
    }
}
