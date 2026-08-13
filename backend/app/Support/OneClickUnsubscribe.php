<?php

namespace App\Support;

use App\Contracts\Sendable;
use App\Models\Campaign;
use App\Models\Contact;
use Illuminate\Mail\Message;
use Illuminate\Support\Facades\URL;

/**
 * RFC 8058 one-click unsubscribe: List-Unsubscribe + List-Unsubscribe-Post.
 * Gmail/Yahoo POST to the same signed HTTPS URL used in the body link.
 */
class OneClickUnsubscribe
{
    public const POST_HEADER = 'List-Unsubscribe=One-Click';

    public static function urlForSendable(Sendable $blast, Contact $contact): string
    {
        $id = $blast->getKey();

        if (
            ($blast instanceof Campaign && $blast->is_test)
            || CampaignAudience::isEmailAudience($blast)
        ) {
            return self::signed('unsubscribe.test', [
                'campaign' => $id,
                'campaignId' => $id,
            ], [
                'email' => $contact->email,
            ]);
        }

        if ($blast->getMorphClass() === 'newsletter_run') {
            return self::signed('unsubscribe.run', [
                'contact' => $contact->id,
                'run' => $id,
                'runId' => $id,
            ]);
        }

        return self::signed('unsubscribe.show', [
            'contact' => $contact->id,
            'campaign' => $id,
            'campaignId' => $id,
        ]);
    }

    public static function urlForContact(Contact $contact): string
    {
        return self::signed('unsubscribe.contact', [
            'contact' => $contact->id,
        ]);
    }

    /**
     * Same shape Codecademy / Ideabrowser-style ESPs send:
     * List-Unsubscribe: <mailto:...>, <https://...>
     * List-Unsubscribe-Post: List-Unsubscribe=One-Click
     *
     * @return array<string, string>
     */
    public static function headerMap(string $url, ?string $fromEmail = null): array
    {
        $https = '<'.$url.'>';
        $mailto = self::mailtoHeader($fromEmail);
        $listUnsubscribe = $mailto !== null ? $mailto.', '.$https : $https;

        return [
            'List-Unsubscribe' => $listUnsubscribe,
            'List-Unsubscribe-Post' => self::POST_HEADER,
        ];
    }

    public static function applyToMessage(Message $message, string $url, ?string $fromEmail = null): void
    {
        $headers = $message->getHeaders();
        foreach (self::headerMap($url, $fromEmail) as $name => $value) {
            $headers->addTextHeader($name, $value);
            $headers->get($name)?->setMaxLineLength(998);
        }

        $listDomain = self::listDomain($fromEmail);
        if ($listDomain !== null) {
            $headers->addTextHeader('List-Id', '<campaigns.'.$listDomain.'>');
            $headers->get('List-Id')?->setMaxLineLength(998);
        }

        $headers->addTextHeader('Precedence', 'list');
    }

    private static function mailtoHeader(?string $fromEmail): ?string
    {
        $domain = self::listDomain($fromEmail);
        if ($domain === null) {
            return null;
        }

        return '<mailto:unsubscribe@'.$domain.'?subject=unsubscribe>';
    }

    private static function listDomain(?string $fromEmail): ?string
    {
        $email = strtolower(trim((string) $fromEmail));
        if ($email === '' || ! str_contains($email, '@')) {
            return null;
        }

        $domain = substr($email, strrpos($email, '@') + 1);

        return $domain !== '' ? $domain : null;
    }

    /**
     * Fill whatever parameter names the loaded route table uses.
     * Horizon workers can hold an older route definition than the files on disk.
     *
     * @param  array<string, mixed>  $candidates
     * @param  array<string, mixed>  $query
     */
    private static function signed(string $name, array $candidates, array $query = []): string
    {
        self::forcePublicRoot();

        $route = app('router')->getRoutes()->getByName($name);
        $params = $query;

        if ($route) {
            foreach ($route->parameterNames() as $param) {
                if (array_key_exists($param, $candidates)) {
                    $params[$param] = $candidates[$param];
                }
            }
        } else {
            $params = $candidates + $query;
        }

        return URL::signedRoute($name, $params, absolute: true);
    }

    private static function forcePublicRoot(): void
    {
        $base = rtrim((string) (config('services.campaigner.unsubscribe_url') ?: config('app.url')), '/');
        URL::forceRootUrl($base);
        $scheme = parse_url($base, PHP_URL_SCHEME);
        if (is_string($scheme) && $scheme !== '') {
            URL::forceScheme($scheme);
        }
    }
}
