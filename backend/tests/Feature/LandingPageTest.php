<?php

namespace Tests\Feature;

use App\Models\Contact;
use App\Models\LandingPage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class LandingPageTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_create_landing_page(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'join',
                'name' => 'Join us',
            ])
            ->assertCreated()
            ->assertJsonPath('name', 'Join us')
            ->assertJsonPath('status', 'draft');
    }

    public function test_publish_makes_page_live(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $create = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'waitlist',
            ])
            ->assertCreated();

        $pageId = $create->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $this->assertSame('published', LandingPage::find($pageId)->status);
    }

    public function test_unpublish_returns_page_to_draft(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/unpublish")
            ->assertOk()
            ->assertJsonPath('status', 'draft');
    }

    public function test_public_submit_creates_contact(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $workspace->update(['require_gdpr_consent' => false]);

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", [
                'starter' => 'join',
                'name' => 'Signup',
            ])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
            'first_name' => 'Lead',
            'gdpr_consent' => true,
        ])
            ->assertSuccessful()
            ->assertJsonPath('success', true);

        $this->assertTrue(
            Contact::where('workspace_id', $workspace->id)
                ->where('email', 'lead@example.com')
                ->exists()
        );
    }

    public function test_public_submit_rejects_unpublished_page(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
        ])
            ->assertNotFound();
    }

    public function test_public_submit_requires_gdpr_when_workspace_demands_it(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $workspace->update(['require_gdpr_consent' => true]);

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'join'])
            ->json('id');

        $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/publish")
            ->assertOk();

        $publicId = LandingPage::find($pageId)->public_id;

        $this->postJson("/api/public/pages/{$publicId}/submit", [
            'email' => 'lead@example.com',
            'gdpr_consent' => false,
        ])
            ->assertStatus(400)
            ->assertJsonFragment(['error' => 'GDPR consent is required']);
    }

    public function test_non_member_cannot_list_pages(): void
    {
        ['workspace' => $workspace] = $this->createUserWithWorkspace();
        $stranger = \App\Models\User::factory()->create();

        $this->actingAsUser($stranger)
            ->getJson("/api/workspaces/{$workspace->id}/landing-pages")
            ->assertForbidden();
    }

    public function test_update_accepts_builder_block_types_and_preview_html_renders_them(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->assertCreated()
            ->json('id');

        $blocks = [
            ['id' => 'hero-1', 'type' => 'hero', 'headline' => 'Spring sale', 'subheadline' => 'Early access', 'align' => 'center'],
            ['id' => 'feat-1', 'type' => 'features', 'heading' => 'Why join', 'columns' => 3, 'items' => [
                ['title' => 'Members-only pricing', 'text' => 'A day early.'],
                ['title' => 'No spam', 'text' => 'One email.'],
            ]],
            ['id' => 'vid-1', 'type' => 'video', 'url' => 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'caption' => 'Watch'],
            ['id' => 'quote-1', 'type' => 'testimonial', 'quote' => 'Loved it', 'author' => 'Sam', 'role' => 'Customer'],
            ['id' => 'div-1', 'type' => 'divider'],
            ['id' => 'sp-1', 'type' => 'spacer', 'height' => 48],
            ['id' => 'form-1', 'type' => 'form'],
        ];

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => $blocks])
            ->assertOk()
            ->assertJsonCount(7, 'blocks');

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->assertOk()
            ->assertHeader('Content-Type', 'text/html; charset=utf-8')
            ->getContent();

        $this->assertStringContainsString('Members-only pricing', $html);
        $this->assertStringContainsString('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', $html);
        $this->assertStringContainsString('Loved it', $html);
        $this->assertStringContainsString('lp-divider', $html);
        $this->assertStringContainsString('height: 48px', $html);
    }

    public function test_update_rejects_unknown_block_type(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", [
                'blocks' => [['id' => 'x', 'type' => 'script']],
            ])
            ->assertStatus(422);
    }

    public function test_video_embed_url_only_accepts_youtube_and_vimeo(): void
    {
        $this->assertSame('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', \App\Support\LandingPageBlocks::videoEmbedUrl('https://youtu.be/dQw4w9WgXcQ'));
        $this->assertSame('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ', \App\Support\LandingPageBlocks::videoEmbedUrl('https://www.youtube.com/shorts/dQw4w9WgXcQ'));
        $this->assertSame('https://player.vimeo.com/video/123456789', \App\Support\LandingPageBlocks::videoEmbedUrl('https://vimeo.com/123456789'));
        $this->assertNull(\App\Support\LandingPageBlocks::videoEmbedUrl('https://evil.example/embed/abc'));
        $this->assertNull(\App\Support\LandingPageBlocks::videoEmbedUrl('javascript:alert(1)'));
    }

    public function test_header_swiper_and_list_blocks_render_safely(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $blocks = [
            ['id' => 'hdr-1', 'type' => 'header', 'logo_text' => 'Acme', 'sticky' => true, 'links' => [
                ['label' => 'Pricing', 'url' => '#pricing'],
                ['label' => 'Bad', 'url' => 'javascript:alert(1)'],
            ], 'cta_label' => 'Sign up', 'cta_url' => 'https://example.com/join'],
            ['id' => 'sw-1', 'type' => 'swiper', 'autoplay' => true, 'interval' => 4, 'slide_height' => 360, 'slides' => [
                ['image' => 'https://cdn.example.com/a.jpg', 'title' => 'Slide one', 'text' => 'First', 'url' => 'https://example.com/one'],
                ['image' => 'https://cdn.example.com/b.jpg', 'title' => 'Slide two'],
            ]],
            ['id' => 'ls-1', 'type' => 'list', 'heading' => 'What you get', 'list_style' => 'check', 'entries' => ['Fast setup', '', 'No contract']],
            ['id' => 'form-1', 'type' => 'form'],
        ];

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => $blocks])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->assertOk()
            ->getContent();

        $this->assertStringContainsString('lp-block lp-block-header is-sticky', $html);
        $this->assertStringContainsString('href="#pricing"', $html);
        $this->assertStringNotContainsString('javascript:alert', $html);
        $this->assertStringContainsString('data-autoplay="4"', $html);
        $this->assertStringContainsString('--lp-slide-h: 360px', $html);
        $this->assertStringContainsString('Slide two', $html);
        $this->assertStringContainsString('style-check', $html);
        $this->assertStringContainsString('No contract', $html);
        $this->assertStringContainsString('lp-drawer pos-right', $html);
    }

    public function test_safe_url_rejects_dangerous_schemes(): void
    {
        $this->assertSame('https://a.b/c', \App\Support\LandingPageBlocks::safeUrl('https://a.b/c'));
        $this->assertSame('#top', \App\Support\LandingPageBlocks::safeUrl('#top'));
        $this->assertSame('mailto:hi@a.b', \App\Support\LandingPageBlocks::safeUrl('mailto:hi@a.b'));
        $this->assertNull(\App\Support\LandingPageBlocks::safeUrl('javascript:alert(1)'));
        $this->assertNull(\App\Support\LandingPageBlocks::safeUrl('data:text/html,hi'));
        $this->assertNull(\App\Support\LandingPageBlocks::safeUrl(''));
    }

    public function test_block_css_settings_render_as_sanitised_inline_style(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 't1', 'type' => 'text', 'body' => 'Hello', 'css' => [
                    'background' => '#fff7ed', 'color' => 'rgb(10, 20, 30)', 'text_align' => 'center', 'font_size' => 18,
                    'padding_top' => 24, 'padding_left' => 12, 'margin_bottom' => 32, 'border_radius' => 12,
                    'border_width' => 2, 'border_color' => '#f97316', 'max_width' => 480,
                    'custom' => 'letter-spacing: 0.02em; background-image: url(javascript:alert(1)) } </div><script>',
                ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertMatchesRegularExpression('/class="lp-block lp-block-text"\s+style="[^"]*background:#fff7ed;color:rgb\(10, 20, 30\);text-align:center;font-size:18px;padding-top:24px;padding-left:12px;margin-bottom:32px;border-radius:12px;border:2px solid #f97316;max-width:480px/', $html);
        $this->assertStringContainsString('letter-spacing: 0.02em', $html);
        $this->assertStringNotContainsString('javascript:', $html);
        $this->assertStringNotContainsString('<script>', substr($html, strpos($html, 'lp-block lp-block-text'), 400));
    }

    public function test_block_css_rejects_out_of_range_values(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 't1', 'type' => 'text', 'body' => 'x', 'css' => ['font_size' => 500]],
            ]])
            ->assertStatus(422);
    }

    public function test_mobile_css_overrides_render_in_a_media_query(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'hero-1', 'type' => 'hero', 'headline' => 'Hi',
                    'css' => ['padding_top' => 64, 'hidden' => false],
                    'css_mobile' => ['padding_top' => 16, 'font_size' => 14, 'text_align' => 'left', 'custom' => 'letter-spacing: 0']],
                ['id' => 'img-1', 'type' => 'image', 'url' => 'https://cdn.example.com/a.jpg', 'css_mobile' => ['hidden' => true]],
                ['id' => 'txt-1', 'type' => 'text', 'body' => 'desktop only', 'css' => ['hidden' => true]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('@media (max-width: 720px){#lp-b-hero-1{text-align:left !important;font-size:14px !important;padding-top:16px !important;letter-spacing: 0 !important}}', preg_replace('/\s+/', ' ', $html));
        $this->assertStringContainsString('id="lp-b-hero-1"', $html);
        $this->assertStringContainsString('lp-block lp-block-image lp-hide-mobile', $html);
        $this->assertStringContainsString('lp-block lp-block-text lp-hide-desktop', $html);
    }

    public function test_testimonials_render_as_cards_or_swiper_and_keep_legacy_shape(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'old-1', 'type' => 'testimonial', 'quote' => 'Legacy quote', 'author' => 'Old Author'],
                ['id' => 'new-1', 'type' => 'testimonial', 'layout' => 'swiper', 'autoplay' => true, 'testimonials' => [
                    ['quote' => 'Great product', 'author' => 'Sam Lee', 'role' => 'Founder', 'avatar' => 'https://cdn.example.com/sam.jpg'],
                    ['quote' => 'Would buy again', 'author' => 'Jo'],
                    ['quote' => '', 'author' => ''],
                ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('lp-testimonials-grid single', $html);
        $this->assertStringContainsString('Legacy quote', $html);
        $this->assertStringContainsString('lp-swiper lp-testimonials', $html);
        $this->assertStringContainsString('data-autoplay="6"', $html);
        $this->assertStringContainsString('src="https://cdn.example.com/sam.jpg"', $html);
        $this->assertStringContainsString('<strong>Sam Lee</strong>', $html);
        $this->assertStringContainsString('lp-tcard-initial', $html);
        $this->assertSame(3, substr_count($html, 'class="lp-tcard"'));

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'w-1', 'type' => 'testimonial', 'layout' => 'cards', 'card_width' => 300, 'card_padding' => 12, 'testimonials' => [
                    ['quote' => 'A', 'author' => 'A'], ['quote' => 'B', 'author' => 'B'], ['quote' => 'C', 'author' => 'C'],
                ]],
            ]])
            ->assertOk();
        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertStringContainsString('lp-testimonials-grid fixed"', $html);
        $this->assertStringContainsString('--lp-card-w: 300px', $html);
        $this->assertStringContainsString('--lp-card-p: 12px', $html);

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'r-1', 'type' => 'testimonial', 'layout' => 'cards', 'per_row' => 3, 'testimonials' => [
                    ['quote' => 'A', 'author' => 'A'], ['quote' => 'B', 'author' => 'B'], ['quote' => 'C', 'author' => 'C'],
                ]],
            ]])
            ->assertOk();
        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertStringContainsString('--lp-per-row: 3;--lp-per-row-m: 1', $html);
    }

    public function test_footer_and_copyright_blocks_render(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'f-1', 'type' => 'footer', 'logo_text' => 'Acme', 'description' => 'We make things.', 'theme' => 'dark',
                    'footer_columns' => [
                        ['heading' => 'Product', 'links' => [['label' => 'Pricing', 'url' => '#pricing'], ['label' => 'Bad', 'url' => 'javascript:x']]],
                        ['heading' => '', 'links' => []],
                    ],
                    'social' => [['label' => 'Instagram', 'url' => 'https://instagram.com/acme']]],
                ['id' => 'c-1', 'type' => 'copyright', 'text' => '© {year} Acme Ltd.'],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('lp-footer-block theme-dark', $html);
        $this->assertStringContainsString('--lp-fcols: 1', $html);
        $this->assertStringContainsString('<h4>Product</h4>', $html);
        $this->assertStringContainsString('href="#pricing"', $html);
        $this->assertStringNotContainsString('javascript:x', $html);
        $this->assertStringContainsString('href="https://instagram.com/acme"', $html);
        $this->assertStringContainsString('© '.date('Y').' Acme Ltd.', $html);
    }

    public function test_page_font_stack_is_emitted_as_a_valid_css_value(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertStringContainsString('--lp-font: Georgia, "Times New Roman", serif;', $html);

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", [
                'styles' => ['font' => "'Courier New', Courier, monospace; } </style><script>"],
            ])
            ->assertOk();
        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertStringContainsString("--lp-font: 'Courier New', Courier, monospace  stylescript;", $html);
        $this->assertStringNotContainsString('</style><script>', substr($html, 0, strpos($html, '</head>')));
    }

    public function test_wave_testimonial_cards_render_with_colours_and_social_icons(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'tw-1', 'type' => 'testimonial', 'card_style' => 'wave', 'card_bg' => '#ffffff', 'wave_color' => '#22c55e', 'quote_color' => '#16a34a', 'wave_text' => 'bad value; }',
                    'testimonials' => [
                        ['quote' => 'Loved it', 'author' => 'Lance Jarvis', 'color' => '#9333ea', 'links' => [
                            ['label' => 'Facebook', 'url' => 'https://facebook.com/lance'],
                            ['label' => 'LinkedIn', 'url' => 'javascript:alert(1)'],
                        ]],
                        ['quote' => 'Great', 'author' => 'Ericka Lynda'],
                    ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('--tc-bg: #ffffff;--tc-quote: #16a34a;--tc-wave: #22c55e', $html);
        $this->assertStringNotContainsString('bad value', $html);
        $this->assertSame(2, substr_count($html, 'lp-tcard lp-tcard--wave'));
        $this->assertStringContainsString('style="--tc-wave: #9333ea"', $html);
        $this->assertStringContainsString('href="https://facebook.com/lance"', $html);
        $this->assertStringNotContainsString('javascript:alert', $html);
        $this->assertSame(1, substr_count($html, 'class="lp-tcard-links"'));
        $this->assertStringContainsString('lp-tcard-curve', $html);
    }

    public function test_container_block_nests_children_one_level_deep(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'ct-1', 'type' => 'container', 'container_width' => 900, 'css' => ['background' => '#fff'], 'children' => [
                    ['id' => 'tx-1', 'type' => 'text', 'body' => 'Inside the box', 'css_mobile' => ['font_size' => 12]],
                    ['id' => 'fm-1', 'type' => 'form'],
                ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertMatchesRegularExpression('/class="lp-container"\s+style="max-width: 900px"/', $html);
        $this->assertStringContainsString('Inside the box', $html);
        $this->assertStringContainsString('data-lp-form', $html);
        $this->assertStringContainsString('#lp-b-tx-1{font-size:12px !important}', $html);

        // a page may carry several forms, e.g. one inline and one in a popup
        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'fm-0', 'type' => 'form'],
                ['id' => 'ct-1', 'type' => 'container', 'children' => [['id' => 'fm-1', 'type' => 'form']]],
            ]])
            ->assertOk();
        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();
        $this->assertSame(2, substr_count($html, 'data-lp-form novalidate'));
        $this->assertStringContainsString('id="lp-b-fm-0-form"', $html);
        $this->assertStringContainsString('id="lp-b-fm-1-form"', $html);

        // containers cannot nest containers
        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'ct-1', 'type' => 'container', 'children' => [['id' => 'ct-2', 'type' => 'container']]],
            ]])
            ->assertStatus(422);
    }

    public function test_html_block_keeps_the_design_and_drops_anything_that_runs(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $markup = '<style>body{background:#111} .card{padding:20px} @media (max-width:600px){.card{padding:8px}}</style>'
            .'<link rel="stylesheet" href="https://cdn.example/x.css">'
            .'<section class="card" onclick="alert(1)" style="color:red">'
            .'<h2>Imported heading</h2>'
            .'<a href="javascript:alert(1)">bad</a><a href="/ok" target="_blank">ok</a>'
            .'<svg viewBox="0 0 24 24"><path d="M0 0h4"/></svg>'
            .'<script>alert(2)</script>'
            .'</section>';

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'html-1', 'type' => 'html', 'html' => $markup, 'full_width' => true],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        // the design survives
        $this->assertStringContainsString('Imported heading', $html);
        $this->assertStringContainsString('class="card"', $html);
        $this->assertStringContainsString('style="color:red"', $html);
        $this->assertStringContainsString('viewBox="0 0 24 24"', $html);
        $this->assertStringContainsString('lp-html-html-1', $html);
        $this->assertStringContainsString('lp-html-bleed', $html);

        // its stylesheet is scoped to the block, so `body` cannot repaint the page
        $this->assertStringContainsString('.lp-html-html-1{background:#111}', $html);
        $this->assertStringContainsString('.lp-html-html-1 .card{padding:20px}', $html);
        $this->assertStringContainsString('@media (max-width:600px){.lp-html-html-1 .card{padding:8px}}', $html);

        // nothing that runs survives
        $this->assertStringNotContainsString('alert(1)', $html);
        $this->assertStringNotContainsString('alert(2)', $html);
        $this->assertStringNotContainsString('onclick', $html);
        $this->assertStringNotContainsString('cdn.example', $html);
        $this->assertStringContainsString('href="/ok"', $html);
    }

    public function test_html_block_accepts_a_whole_document_and_keeps_only_its_body_and_styles(): void
    {
        $out = \App\Support\LandingPageHtml::sanitize(
            '<!doctype html><html><head><title>t</title><style>.a{color:red}</style></head><body><p class="a">Hi</p></body></html>',
            '.lp-html-x'
        );

        $this->assertStringContainsString('<style>.lp-html-x .a{color:red}</style>', $out);
        $this->assertStringContainsString('<p class="a">Hi</p>', $out);
        $this->assertStringNotContainsString('<title>', $out);
    }

    public function test_html_block_css_drops_rules_that_could_run_code(): void
    {
        $scoped = \App\Support\LandingPageHtml::scopeCss(
            '@import url(evil.css); .a{width:10px} .b{background:url(javascript:alert(1))} .c{behavior:url(x.htc)}',
            '.s'
        );

        $this->assertSame('.s .a{width:10px}', $scoped);
    }

    public function test_preview_link_is_signed_and_renders_the_draft(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $url = $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-link")
            ->assertOk()
            ->json('url');

        $this->assertStringContainsString("/preview/pages/{$pageId}?", $url);
        $this->assertStringContainsString('signature=', $url);

        $this->get($url)->assertOk()->assertSee('Join the waitlist');
        $this->get("/preview/pages/{$pageId}")->assertStatus(403);
    }

    public function test_page_summary_list_and_duplicate(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();

        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", [
                'name' => 'Home', 'blocks' => [['id' => 'h1', 'type' => 'hero', 'headline' => 'Hi']],
            ])->assertOk();

        // summary list is compact: identity only, no blocks
        $summary = $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/landing-pages?summary=1")
            ->assertOk()
            ->json('data');
        $this->assertCount(1, $summary);
        $this->assertSame(['id', 'name', 'slug', 'status', 'updated_at'], array_keys($summary[0]));

        $copy = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/duplicate")
            ->assertCreated()
            ->json();

        $this->assertNotSame($pageId, $copy['id']);
        $this->assertSame('Home (copy)', $copy['name']);
        $this->assertNotSame('', $copy['slug']);
        $this->assertSame('draft', $copy['status']);
        $this->assertSame('Hi', $copy['blocks'][0]['headline']);

        $this->assertCount(2, $this->actingAsUser($user)
            ->getJson("/api/workspaces/{$workspace->id}/landing-pages?summary=1")->json('data'));
    }

    public function test_new_layout_blocks_render_and_rich_text_is_sanitised(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'ct-1', 'type' => 'container', 'columns' => 3, 'gap' => 24, 'children' => [
                    ['id' => 'tx-1', 'type' => 'text', 'format' => 'rich',
                        'body' => 'Read <b>this</b> <a href="/about">page</a><script>alert(1)</script><div onclick="x">plain</div>'],
                    ['id' => 'st-1', 'type' => 'stats', 'columns' => 2, 'stats' => [
                        ['value' => '10k+', 'label' => 'Subscribers'], ['value' => '99%', 'label' => 'Uptime'],
                    ]],
                ]],
                ['id' => 'ac-1', 'type' => 'accordion', 'heading' => 'FAQ', 'open_first' => true, 'faqs' => [
                    ['q' => 'Is it free?', 'a' => 'Yes.'], ['q' => '', 'a' => 'dropped'],
                ]],
                ['id' => 'lg-1', 'type' => 'logos', 'grayscale' => true, 'logo_height' => 72, 'gap' => 48, 'logos' => [
                    ['image' => 'https://cdn.example.com/a.png', 'alt' => 'Acme', 'url' => 'https://acme.test'],
                ]],
                ['id' => 'pr-1', 'type' => 'pricing', 'heading' => 'Plans', 'columns' => 2, 'plans' => [
                    ['name' => 'Free', 'price' => '$0', 'period' => '/mo', 'features' => ['One page', ''], 'cta_label' => 'Start', 'cta_url' => '/join'],
                    ['name' => 'Pro', 'price' => '$19', 'featured' => true, 'cta_label' => 'Buy', 'cta_url' => 'javascript:bad'],
                ]],
                ['id' => 'cta-1', 'type' => 'cta', 'heading' => 'Ready?', 'subheadline' => 'Join today', 'cta_label' => 'Sign up', 'cta_url' => '/join', 'secondary_label' => 'Learn more', 'secondary_url' => '/about'],
                ['id' => 'gl-1', 'type' => 'gallery', 'columns' => 4, 'gap' => 8, 'images' => [
                    ['image' => 'https://cdn.example.com/1.jpg', 'alt' => 'One'],
                ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        // container columns
        $this->assertStringContainsString('lp-container has-cols', $html);
        $this->assertStringContainsString('--lp-cols: 3;--lp-gap: 24px', $html);
        // rich text kept safe tags, unwrapped the rest, dropped the script
        $this->assertStringContainsString('Read <b>this</b> <a href="/about">page</a>', $html);
        $this->assertStringContainsString('plain', $html);
        $this->assertStringNotContainsString('alert(1)', $html);
        $this->assertStringNotContainsString('onclick', $html);
        // the rest
        $this->assertStringContainsString('lp-stat-value">10k+', $html);
        $this->assertSame(1, substr_count($html, '<details class="lp-faq"'));
        $this->assertStringContainsString('lp-logos is-gray', $html);
        $this->assertStringContainsString('--lp-logo-h: 72px;--lp-gap: 48px', $html);
        $this->assertStringContainsString('Most popular', $html);
        $this->assertStringContainsString('One page', $html);
        $this->assertStringNotContainsString('javascript:bad', $html);
        $this->assertStringContainsString('lp-cta align-center', $html);
        $this->assertStringContainsString('lp-cta-secondary', $html);
        $this->assertStringContainsString('lp-gallery', $html);
    }

    public function test_hover_effects_render_as_scoped_css(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'c1', 'type' => 'container', 'children' => [], 'css' => ['hover' => [
                    'background' => '#111827', 'color' => '#ffffff', 'scale' => 105, 'lift' => 6,
                    'shadow' => 'md', 'speed' => 300, 'border_color' => 'bad;}body{x',
                ]]],
                ['id' => 'c2', 'type' => 'divider'],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('@media (hover: hover)', $html);
        $this->assertStringContainsString('#lp-b-c1:hover,#lp-b-c1:focus-within{', $html);
        $this->assertStringContainsString('transform: translateY(-6px) scale(1.05)', $html);
        $this->assertStringContainsString('transition: background 300ms ease', $html);
        $this->assertStringNotContainsString('body{x', $html);
        $this->assertStringNotContainsString('#lp-b-c2:hover', $html);
    }

    public function test_popup_block_renders_with_children_and_trigger(): void
    {
        ['user' => $user, 'workspace' => $workspace] = $this->createUserWithWorkspace();
        $pageId = $this->actingAsUser($user)
            ->postJson("/api/workspaces/{$workspace->id}/landing-pages", ['starter' => 'waitlist'])
            ->json('id');

        $this->actingAsUser($user)
            ->putJson("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}", ['blocks' => [
                ['id' => 'pop1', 'type' => 'popup', 'trigger' => 'load', 'delay' => 5, 'once' => true,
                    'title' => 'Get 10% off', 'container_width' => 480, 'children' => [
                        ['id' => 'ptx', 'type' => 'text', 'body' => 'Join the list', 'css_mobile' => ['font_size' => 13]],
                        ['id' => 'pform', 'type' => 'form'],
                    ]],
            ]])
            ->assertOk();

        $html = $this->actingAsUser($user)
            ->get("/api/workspaces/{$workspace->id}/landing-pages/{$pageId}/preview-html")
            ->getContent();

        $this->assertStringContainsString('data-lp-popup="pop1"', $html);
        $this->assertStringContainsString('data-trigger="load"', $html);
        $this->assertStringContainsString('data-delay="5"', $html);
        $this->assertStringContainsString('data-once="1"', $html);
        $this->assertStringContainsString('Get 10% off', $html);
        $this->assertStringContainsString('Join the list', $html);
        $this->assertStringContainsString('id="lp-b-pform-form"', $html);
        // nested children still take part in the mobile stylesheet
        $this->assertStringContainsString('#lp-b-ptx{font-size:13px !important}', $html);
        // a load-triggered popup shows no inline trigger button
        $this->assertStringNotContainsString('data-lp-popup-open="pop1"><', $html);
    }
}
