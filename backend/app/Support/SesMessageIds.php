<?php

namespace App\Support;

use Illuminate\Mail\SentMessage as LaravelSentMessage;
use Symfony\Component\Mime\Message;

class SesMessageIds
{
    /**
     * SES event notifications use the API MessageId (e.g. 0100019e42e2e872-...).
     * Symfony's SentMessage::getMessageId() returns the RFC Message-ID header instead.
     */
    public static function fromSentMessage(?LaravelSentMessage $sentMessage): ?string
    {
        $symfony = $sentMessage?->getSymfonySentMessage();
        if (!$symfony) {
            return null;
        }

        $original = $symfony->getOriginalMessage();
        if ($original instanceof Message) {
            $headers = $original->getHeaders();
            foreach (['X-SES-Message-ID', 'X-Message-ID'] as $name) {
                if ($headers->has($name)) {
                    $id = trim($headers->get($name)->getBodyAsString());
                    if ($id !== '') {
                        return self::normalize($id);
                    }
                }
            }
        }

        $id = $symfony->getMessageId();

        return $id !== '' ? self::normalize($id) : null;
    }

    public static function normalize(?string $id): ?string
    {
        if ($id === null || $id === '') {
            return null;
        }

        $id = trim($id);

        if (str_starts_with($id, '<') && str_ends_with($id, '>')) {
            $id = substr($id, 1, -1);
        }

        return $id !== '' ? $id : null;
    }

    /** True when the id looks like an SES API MessageId from SNS webhooks. */
    public static function isSesApiId(?string $id): bool
    {
        $id = self::normalize($id);
        if (!$id) {
            return false;
        }

        return (bool) preg_match('/^010001[a-f0-9-]+$/i', $id);
    }
}
