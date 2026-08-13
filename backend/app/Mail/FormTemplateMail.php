<?php

namespace App\Mail;

use App\Models\Contact;
use App\Models\Workspace;
use App\Support\EmailHtml;
use App\Support\OneClickUnsubscribe;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Mail\Mailables\Headers;
use Illuminate\Support\HtmlString;

class FormTemplateMail extends Mailable
{
    use Queueable;

    public function __construct(
        public Workspace $workspace,
        public Contact $contact,
        public string $subjectLine,
        public string $htmlContent,
        public string $fromEmail,
        public string $fromName,
        public ?string $replyToEmail = null,
    ) {}

    public static function renderHtml(
        Workspace $workspace,
        Contact $contact,
        string $htmlContent,
    ): string {
        return (new self(
            $workspace,
            $contact,
            '',
            $htmlContent,
            '',
            '',
        ))->renderBodyHtml();
    }

    public static function personalizedSubject(string $subject, Contact $contact): string
    {
        return strtr($subject, CampaignMail::mergeTags($contact));
    }

    public function envelope(): Envelope
    {
        $envelope = new Envelope(
            from: new Address($this->fromEmail, $this->fromName),
            subject: self::personalizedSubject($this->subjectLine, $this->contact),
        );

        if (! empty($this->replyToEmail)) {
            $envelope->replyTo = [new Address($this->replyToEmail)];
        }

        return $envelope;
    }

    public function headers(): Headers
    {
        return new Headers(
            text: OneClickUnsubscribe::headerMap($this->unsubscribeUrl(), $this->fromEmail),
        );
    }

    protected function buildView(): array
    {
        return [
            'html' => new HtmlString($this->renderBodyHtml()),
        ];
    }

    public function renderBodyHtml(): string
    {
        $template = $this->htmlContent ?? '';

        if (! str_contains($template, '<') && $template !== '') {
            $template = '<p>' . htmlspecialchars($template, ENT_QUOTES, 'UTF-8') . '</p>';
        }

        $template = self::normalizeMergeTagPlaceholders($template);

        $unsubscribeUrl = $this->unsubscribeUrl();
        $href = htmlspecialchars($unsubscribeUrl, ENT_QUOTES, 'UTF-8');

        $template = str_replace('{{unsubscribe_url}}', $unsubscribeUrl, $template);
        $template = strtr($template, CampaignMail::mergeTagsForHtml($this->contact));

        $footer = EmailHtml::hasUnsubscribeLink($template)
            ? null
            : $this->defaultUnsubscribeFooter($href);

        $html = EmailHtml::prepareForSend($template, $footer, $this->workspace->id);

        return EmailHtml::prepareForSend(
            $this->ensureUnsubscribeAnchors($html, $href),
            null,
            $this->workspace->id,
        );
    }

    private function unsubscribeUrl(): string
    {
        return OneClickUnsubscribe::urlForContact($this->contact);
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

    private static function normalizeMergeTagPlaceholders(string $html): string
    {
        $html = preg_replace(
            '/<span[^>]*class="[^"]*em-merge-tag[^"]*"[^>]*data-merge="(\{\{[^}]+\}\})"[^>]*>\s*\1\s*<\/span>/i',
            '$1',
            $html,
        ) ?? $html;

        return preg_replace_callback(
            '/\{\{\s*(name|email|first_name|last_name)\s*\}\}/i',
            static fn (array $m): string => '{{' . strtolower($m[1]) . '}}',
            $html,
        ) ?? $html;
    }
}
