<?php

namespace App\Mail;

use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Address;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Mail\Mailables\Headers;
use Illuminate\Queue\SerializesModels;

class AsyncOutcomeMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public string $subjectLine,
        public string $greetingName,
        public string $bodyHtml,
        public ?string $actionLabel = null,
        public ?string $actionUrl = null,
        public ?string $fromEmail = null,
        public ?string $fromName = null,
        public ?string $configurationSet = null,
    ) {}

    public function envelope(): Envelope
    {
        $fromEmail = $this->fromEmail ?: (string) config('mail.from.address');
        $fromName = $this->fromName ?: (string) config('mail.from.name', 'SwiftCampaign');

        return new Envelope(
            from: new Address($fromEmail, $fromName),
            subject: $this->subjectLine,
        );
    }

    public function headers(): Headers
    {
        if (! $this->configurationSet) {
            return new Headers;
        }

        return new Headers(
            text: [
                'X-SES-CONFIGURATION-SET' => $this->configurationSet,
            ],
        );
    }

    public function content(): Content
    {
        return new Content(htmlString: $this->buildHtml());
    }

    private function buildHtml(): string
    {
        $name = e($this->greetingName ?: 'there');
        $body = $this->bodyHtml;
        $cta = '';
        if ($this->actionLabel && $this->actionUrl) {
            $label = e($this->actionLabel);
            $url = e($this->actionUrl);
            $cta = "<p><a href=\"{$url}\">{$label}</a></p>";
        }

        return <<<HTML
        <p>Hi {$name},</p>
        {$body}
        {$cta}
        HTML;
    }
}
