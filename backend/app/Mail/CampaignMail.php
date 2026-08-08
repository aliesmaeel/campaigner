<?php

namespace App\Mail;

use App\Contracts\Sendable;
use App\Models\Contact;
use App\Support\EmailHtml;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\HtmlString;

class CampaignMail extends Mailable
{
    use Queueable;

    public function __construct(
        public Sendable $blast,
        public Contact $contact,
    ) {}

    /** @return array<string, string> */
    public static function mergeTags(Contact $contact): array
    {
        $name = trim(($contact->first_name ?? '') . ' ' . ($contact->last_name ?? ''));
        if ($name === '') {
            $name = $contact->email ?? '';
        }

        return [
            '{{name}}'       => $name,
            '{{email}}'      => $contact->email ?? '',
            '{{first_name}}' => $contact->first_name ?? '',
            '{{last_name}}'  => $contact->last_name ?? '',
        ];
    }

    /** HTML-safe merge tag values for email body. */
    public static function mergeTagsForHtml(Contact $contact): array
    {
        return array_map(
            static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES, 'UTF-8'),
            self::mergeTags($contact),
        );
    }

    /**
     * Normalize merge-tag placeholders once per chunk (contact-specific merge still runs per recipient).
     */
    public static function prepareTemplate(string $html): string
    {
        if (! str_contains($html, '<') && $html !== '') {
            $html = '<p>'.htmlspecialchars($html, ENT_QUOTES, 'UTF-8').'</p>';
        }

        return self::normalizeMergeTagPlaceholders($html);
    }

    /** HTML exactly as sent to a recipient (for preview / debug). */
    public static function renderForContact(Sendable $blast, Contact $contact, ?string $preparedTemplate = null): string
    {
        return (new self($blast, $contact))->renderBodyHtml($preparedTemplate);
    }

    public static function personalizedSubject(Sendable $blast, Contact $contact, ?string $abVariant = null): string
    {
        $subject = $blast->subject ?? '';
        if ($abVariant === 'b'
            && $blast instanceof \App\Models\Campaign
            && $blast->isSubjectAb()
        ) {
            $subject = $blast->subject_b;
        }

        return strtr($subject, self::mergeTags($contact));
    }

    public function envelope(): Envelope
    {
        $envelope = new Envelope(
            from: new Address($this->blast->from_email, $this->blast->from_name),
            subject: self::personalizedSubject($this->blast, $this->contact),
        );

        if (!empty($this->blast->reply_to)) {
            $envelope->replyTo = [new Address($this->blast->reply_to)];
        }

        return $envelope;
    }

    /**
     * Return pre-rendered HTML only (never a Blade view name).
     */
    protected function buildView(): array
    {
        return [
            'html' => new HtmlString($this->renderBodyHtml()),
        ];
    }

    public function renderBodyHtml(?string $preparedTemplate = null): string
    {
        $template = $preparedTemplate ?? self::prepareTemplate($this->blast->content_html ?? '');

        return $this->renderPersonalization($template);
    }

    private function renderPersonalization(string $template): string
    {
        $unsubscribeUrl = $this->unsubscribeUrl();
        $href           = htmlspecialchars($unsubscribeUrl, ENT_QUOTES, 'UTF-8');

        $template = str_replace('{{unsubscribe_url}}', $unsubscribeUrl, $template);
        $template = strtr($template, self::mergeTagsForHtml($this->contact));

        $footer = EmailHtml::hasUnsubscribeLink($template)
            ? null
            : $this->defaultUnsubscribeFooter($href);

        $html = EmailHtml::prepareForSend($template, $footer, $this->blast->workspace_id);

        return EmailHtml::prepareForSend(
            $this->ensureUnsubscribeAnchors($html, $href),
            null,
            $this->blast->workspace_id,
        );
    }

    private function unsubscribeUrl(): string
    {
        $base = config('services.campaigner.unsubscribe_url') ?: config('app.url');
        URL::forceRootUrl(rtrim($base, '/'));

        // Test emails may target addresses that are not workspace contacts.
        if (
            ($this->blast instanceof \App\Models\Campaign && $this->blast->is_test)
            || \App\Support\CampaignAudience::isEmailAudience($this->blast)
        ) {
            return URL::signedRoute('unsubscribe.test', [
                'campaign' => $this->blast->getKey(),
                'email'    => $this->contact->email,
            ], absolute: true);
        }

        if ($this->blast->getMorphClass() === 'newsletter_run') {
            return URL::signedRoute('unsubscribe.run', [
                'contact' => $this->contact->id,
                'run'     => $this->blast->getKey(),
            ], absolute: true);
        }

        return URL::signedRoute('unsubscribe.show', [
            'contact'  => $this->contact->id,
            'campaign' => $this->blast->getKey(),
        ], absolute: true);
    }

    private function defaultUnsubscribeFooter(string $href): string
    {
        return '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:24px auto 0;font-family:Arial,sans-serif;">'
            . '<tr><td style="padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;background:white;">'
            . '<p style="margin:0;font-size:12px;color:#9ca3af;">You are receiving this email because you subscribed to our list.<br>'
            . '<a href="' . $href . '" target="_blank" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>'
            . '</td></tr></table>';
    }

    private function ensureUnsubscribeAnchors(string $html, string $href): string
    {
        $anchor = '<a href="' . $href . '" target="_blank" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>';

        return preg_replace(
            '/<a\b[^>]*>\s*Unsubscribe\s*<\/a>/iu',
            $anchor,
            $html,
        ) ?? $html;
    }

    /** Strip editor wrappers and fix split placeholders before replacement. */
    private static function normalizeMergeTagPlaceholders(string $html): string
    {
        $html = preg_replace(
            '/<span[^>]*class="[^"]*em-merge-tag[^"]*"[^>]*data-merge="(\{\{[^}]+\}\})"[^>]*>\s*\1\s*<\/span>/i',
            '$1',
            $html,
        ) ?? $html;

        return preg_replace_callback(
            '/\{\{\s*(name|email|first_name|last_name)\s*\}\}/i',
            static fn(array $m): string => '{{' . strtolower($m[1]) . '}}',
            $html,
        ) ?? $html;
    }
}
