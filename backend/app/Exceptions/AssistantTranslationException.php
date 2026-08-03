<?php

namespace App\Exceptions;

use Exception;

class AssistantTranslationException extends Exception
{
    public function __construct(
        string $message,
        public readonly ?string $suggestion = null,
        int $code = 422,
    ) {
        parent::__construct($message, $code);
    }
}
