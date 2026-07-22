<?php

namespace App\Support;

class LandingPageStarters
{
    /**
     * @return array<string, array{name: string, slug: string, blocks: list<array<string, mixed>>, styles: array<string, mixed>, thank_you: array<string, mixed>, form_settings: array<string, mixed>, seo: array<string, mixed>}>
     */
    public static function all(): array
    {
        return [
            'join' => self::join(),
            'waitlist' => self::waitlist(),
        ];
    }

    /**
     * @return array{name: string, slug: string, blocks: list<array<string, mixed>>, styles: array<string, mixed>, thank_you: array<string, mixed>, form_settings: array<string, mixed>, seo: array<string, mixed>}
     */
    public static function join(): array
    {
        return [
            'name' => 'Join the list',
            'slug' => 'join',
            'blocks' => [
                [
                    'id' => 'hero-1',
                    'type' => 'hero',
                    'headline' => 'Join our newsletter',
                    'subheadline' => 'Get practical tips and updates in your inbox. No spam — unsubscribe anytime.',
                    'background_image' => null,
                    'align' => 'center',
                ],
                [
                    'id' => 'form-1',
                    'type' => 'form',
                ],
            ],
            'styles' => self::defaultStyles(),
            'thank_you' => self::defaultThankYou('Thanks for joining! Check your inbox soon.'),
            'form_settings' => self::defaultFormSettings(),
            'seo' => [
                'title' => 'Join our newsletter',
                'description' => 'Subscribe for updates delivered to your inbox.',
            ],
        ];
    }

    /**
     * @return array{name: string, slug: string, blocks: list<array<string, mixed>>, styles: array<string, mixed>, thank_you: array<string, mixed>, form_settings: array<string, mixed>, seo: array<string, mixed>}
     */
    public static function waitlist(): array
    {
        return [
            'name' => 'Lead magnet / waitlist',
            'slug' => 'waitlist',
            'blocks' => [
                [
                    'id' => 'hero-1',
                    'type' => 'hero',
                    'headline' => 'Get early access',
                    'subheadline' => 'Join the waitlist and be the first to know when we launch.',
                    'background_image' => null,
                    'align' => 'center',
                ],
                [
                    'id' => 'text-1',
                    'type' => 'text',
                    'body' => "What you'll get:\n• Early access invites\n• Product updates\n• Exclusive launch offers",
                ],
                [
                    'id' => 'form-1',
                    'type' => 'form',
                ],
            ],
            'styles' => self::defaultStyles(),
            'thank_you' => self::defaultThankYou("You're on the list — we'll be in touch."),
            'form_settings' => array_merge(self::defaultFormSettings(), [
                'button_label' => 'Join the waitlist',
                'collect_first_name' => true,
            ]),
            'seo' => [
                'title' => 'Join the waitlist',
                'description' => 'Get early access when we launch.',
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultStyles(): array
    {
        return [
            'background' => '#f7f4ef',
            'text_color' => '#1a1a1a',
            'accent' => '#0f6b5c',
            'font' => 'Georgia, "Times New Roman", serif',
            'max_width' => 640,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultThankYou(string $message = 'Thank you! Your submission was received.'): array
    {
        return [
            'mode' => 'message',
            'message' => $message,
            'redirect_url' => null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultFormSettings(): array
    {
        return [
            'button_label' => 'Subscribe',
            'button_color' => null,
            'collect_first_name' => false,
            'collect_last_name' => false,
            'collect_phone' => false,
            'collect_company' => false,
            'collect_business_type' => false,
            'collect_notes' => false,
            'tag_ids' => [],
            'gdpr_consent_text' => null,
            'privacy_policy_url' => null,
        ];
    }
}
