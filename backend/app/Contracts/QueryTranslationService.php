<?php

namespace App\Contracts;

use App\Models\Workspace;

interface QueryTranslationService
{
    /**
     * Map a natural-language question to a fixed intent + args.
     *
     * @return array{intent: string, args: array<string, mixed>}
     *
     * @throws \App\Exceptions\AssistantTranslationException
     */
    public function translate(string $question, Workspace $workspace): array;

    public function isAvailable(): bool;
}
