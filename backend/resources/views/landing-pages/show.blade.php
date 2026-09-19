<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $seo['title'] ?? $page->name }}</title>
    @if(!empty($seo['description']))
        <meta name="description" content="{{ $seo['description'] }}">
    @endif
    <style>
        :root {
            --lp-bg: {{ $styles['background'] ?? '#f7f4ef' }};
            --lp-text: {{ $styles['text_color'] ?? '#1a1a1a' }};
            --lp-accent: {{ $styles['accent'] ?? '#0f6b5c' }};
            --lp-form-btn: {{ $formSettings['button_color'] ?? ($styles['accent'] ?? '#0f6b5c') }};
            --lp-font: {!! preg_replace('/[^A-Za-z0-9 ,\'"\-]/', '', (string) ($styles['font'] ?? '')) ?: 'Georgia, "Times New Roman", serif' !!};
            --lp-max: {{ (int) ($styles['max_width'] ?? 640) }}px;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            min-height: 100vh;
            overflow-x: clip;
            background: var(--lp-bg);
            color: var(--lp-text);
            font-family: var(--lp-font);
            line-height: 1.55;
        }
        .lp-wrap {
            max-width: var(--lp-max);
            margin: 0 auto;
            padding: 48px 20px 24px;
        }
        /* A footer or copyright that ends the page sits flush with the bottom edge. */
        #lp-content > .lp-block-footer:last-child, #lp-content > .lp-block-copyright:last-child { margin-bottom: -24px; }
        .lp-hero { margin-bottom: 28px; }
        .lp-hero.align-center { text-align: center; }
        .lp-hero.align-left { text-align: left; }
        .lp-hero h1 {
            font-size: clamp(1.75em, 4vw, 2.5em);
            line-height: 1.15;
            margin: 0 0 12px;
            font-weight: 700;
        }
        .lp-hero p {
            margin: 0;
            opacity: 0.85;
            font-size: 1.05em;
        }
        .lp-hero-bg {
            border-radius: 12px;
            overflow: hidden;
            margin-bottom: 20px;
        }
        .lp-hero-bg img { display: block; width: 100%; height: auto; }
        .lp-text {
            white-space: pre-wrap;
            margin: 0 0 24px;
            font-size: 1.05em;
        }
        /* Imported markup. Its own <style> rules are scoped to .lp-html-<block id>. */
        .lp-html { margin: 0 0 24px; }
        .lp-html img, .lp-html video, .lp-html iframe, .lp-html svg { max-width: 100%; }
        .lp-html-bleed { margin-left: calc(50% - 50vw); margin-right: calc(50% - 50vw); }
        .lp-image { margin: 0 0 24px; text-align: center; }
        .lp-image img { width: 100%; max-width: 100%; height: auto; border-radius: 8px; }
        .lp-btn, .lp-form button {
            display: inline-block;
            background: var(--lp-accent);
            color: #fff;
            border: none;
            border-radius: 8px;
            padding: 12px 22px;
            font-size: 1em;
            font-family: inherit;
            cursor: pointer;
            text-decoration: none;
        }
        .lp-form button {
            background: var(--lp-form-btn, var(--lp-accent));
            width: 100%;
        }
        .lp-btn:hover, .lp-form button:hover { filter: brightness(1.05); }
        .lp-btn-wrap { margin: 0 0 24px; text-align: center; }
        .lp-form {
            background: rgba(255,255,255,0.55);
            border: 1px solid rgba(0,0,0,0.08);
            border-radius: 12px;
            padding: 20px;
            margin: 0 0 24px;
        }
        .lp-form label {
            display: block;
            font-size: 0.9em;
            margin-bottom: 6px;
        }
        .lp-form input[type="email"],
        .lp-form input[type="text"],
        .lp-form input[type="tel"],
        .lp-form textarea {
            width: 100%;
            padding: 11px 12px;
            border-radius: 8px;
            border: 1px solid rgba(0,0,0,0.18);
            font-size: 1em;
            font-family: inherit;
            margin-bottom: 14px;
            background: #fff;
        }
        .lp-form textarea { resize: vertical; min-height: 72px; }
        .lp-consent {
            display: flex;
            gap: 10px;
            align-items: flex-start;
            margin-bottom: 14px;
            font-size: 0.9em;
        }
        .lp-consent input { margin-top: 3px; width: auto; flex-shrink: 0; }
        .lp-video { margin: 0 0 24px; }
        .lp-video-frame {
            position: relative;
            padding-top: 56.25%;
            border-radius: 12px;
            overflow: hidden;
            background: rgba(0,0,0,0.08);
        }
        .lp-video-frame iframe {
            position: absolute; inset: 0; width: 100%; height: 100%; border: 0;
        }
        .lp-video-caption { margin-top: 8px; text-align: center; font-size: 0.9em; opacity: 0.75; }
        .lp-features { margin: 0 0 28px; }
        .lp-features h2 { font-size: 1.4em; margin: 0 0 16px; text-align: center; }
        .lp-features-grid { display: grid; gap: 20px; grid-template-columns: repeat(var(--lp-cols, 2), minmax(0, 1fr)); }
        .lp-feature h3 { font-size: 1.05em; margin: 0 0 6px; }
        .lp-feature p { margin: 0; font-size: 0.95em; opacity: 0.85; }
        .lp-feature-mark {
            width: 32px; height: 32px; border-radius: 8px; margin-bottom: 10px;
            background: color-mix(in srgb, var(--lp-accent) 15%, transparent);
            display: flex; align-items: center; justify-content: center; color: var(--lp-accent);
        }
        .lp-testimonials { margin: 0 0 28px; }
        .lp-testimonials-grid { display: grid; gap: 16px; grid-template-columns: repeat(var(--lp-per-row, 2), minmax(0, 1fr)); grid-auto-rows: 1fr; align-items: stretch; }
        .lp-testimonials-grid.single { grid-template-columns: 1fr; }
        .lp-testimonials-grid.fixed { grid-template-columns: repeat(auto-fit, min(var(--lp-card-w, 320px), 100%)); justify-content: center; }
        .lp-tcard {
            margin: 0; display: flex; flex-direction: column; gap: 14px; height: 100%;
            padding: var(--lp-card-p, 22px); border-radius: 14px;
            background: rgba(255,255,255,0.7); border: 1px solid rgba(0,0,0,0.08);
            box-shadow: 0 6px 20px rgba(0,0,0,0.05);
        }
        .lp-tcard blockquote { margin: 0; font-size: 1.02em; line-height: 1.55; flex: 1; }
        .lp-tcard-person { display: flex; align-items: center; gap: 12px; }
        .lp-tcard-person img, .lp-tcard-person .lp-tcard-initial { width: 48px; height: 48px; border-radius: 50%; object-fit: cover; flex-shrink: 0; }
        .lp-tcard-initial { display: flex; align-items: center; justify-content: center; background: var(--lp-accent); color: #fff; font-weight: 700; }
        .lp-tcard-person strong { display: block; font-size: 0.98em; }
        .lp-tcard-person small { display: block; opacity: 0.7; font-size: 0.85em; }
        .lp-tcard-stars { color: #f59e0b; letter-spacing: 2px; font-size: 0.9em; }
        .lp-tcard { background: var(--tc-bg, rgba(255,255,255,0.7)); color: var(--tc-text, inherit); }
        /* Wave style */
        .lp-tcard--wave { padding: 0; gap: 0; overflow: hidden; background: var(--tc-bg, #fff); text-align: center; }
        .lp-tcard--wave .lp-tcard-top { padding: var(--lp-card-p, 22px); padding-bottom: 8px; flex: 1; display: flex; flex-direction: column; }
        .lp-tcard-mark { display: block; font-size: 3.2em; line-height: 0.6; height: 0.5em; margin-bottom: 14px; text-align: left; color: var(--tc-quote, var(--tc-wave, var(--lp-accent))); font-family: Georgia, serif; }
        .lp-tcard--wave blockquote { margin: 0; font-size: 0.98em; line-height: 1.6; text-align: left; flex: 1; }
        .lp-tcard-bottom { position: relative; margin-top: 40px; color: var(--tc-wave-text, #fff); }
        .lp-tcard-curve { display: block; width: 100%; height: 60px; position: absolute; left: 0; top: -59px; }
        .lp-tcard-curve path { fill: var(--tc-wave, var(--lp-accent)); }
        .lp-tcard-person-wave { background: var(--tc-wave, var(--lp-accent)); padding: 0 16px 18px; display: flex; flex-direction: column; align-items: center; gap: 4px; }
        .lp-tcard-person-wave img, .lp-tcard-person-wave .lp-tcard-initial { width: 64px; height: 64px; border-radius: 50%; object-fit: cover; margin-top: -42px; border: 4px solid var(--tc-bg, #fff); box-shadow: 0 4px 12px rgba(0,0,0,0.15); position: relative; z-index: 1; background: var(--tc-wave, var(--lp-accent)); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 1.3em; }
        .lp-tcard-person-wave strong { display: block; margin-top: 6px; font-size: 1em; }
        .lp-tcard-person-wave small { display: block; opacity: 0.85; font-size: 0.85em; }
        .lp-tcard-links { display: flex; gap: 6px; margin-top: 8px; }
        .lp-tcard-links a { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; color: inherit; background: rgba(255,255,255,0.18); }
        .lp-tcard-links a:hover { background: rgba(255,255,255,0.3); }
        .lp-swiper .lp-tcard { margin: 4px 4px 8px; }
        .lp-swiper .lp-slide.is-card { min-height: 0; background: none; align-items: stretch; display: flex; }
        .lp-swiper .lp-slide.is-card .lp-tcard { flex: 1; }
        @media (max-width: 600px) { .lp-testimonials-grid { grid-template-columns: repeat(var(--lp-per-row-m, 1), minmax(0, 1fr)); } .lp-testimonials-grid.fixed { grid-template-columns: 1fr; } }
        .lp-divider { border: 0; border-top: 1px solid rgba(0,0,0,0.12); margin: 8px 0 28px; }
        .lp-spacer { display: block; }
        @media (max-width: 600px) {
            .lp-features-grid { grid-template-columns: repeat(var(--lp-cols-m, 1), minmax(0, 1fr)); }
        }
        /* Header */
        .lp-header {
            background: rgba(255,255,255,0.7); border-bottom: 1px solid rgba(0,0,0,0.08);
            -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);
        }
        /* Full-bleed blocks: the wrapper spans the viewport so Design background/padding do too. */
        .lp-block-header, .lp-block-footer, .lp-block-copyright { margin-left: calc(50% - 50vw); margin-right: calc(50% - 50vw); }
        .lp-block-header { margin-bottom: 32px; }
        .lp-block-header:first-child { margin-top: -48px; }
        .lp-block-header.is-sticky { position: sticky; top: 0; z-index: 50; }
        .lp-header-inner { max-width: var(--lp-max); margin: 0 auto; padding: 12px 20px; display: flex; align-items: center; gap: 16px; }
        .lp-header-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.05em; color: inherit; text-decoration: none; margin-right: auto; }
        .lp-header-brand img { height: 32px; width: auto; display: block; }
        .lp-header-nav { display: flex; align-items: center; gap: 22px; }
        .lp-header-nav a { color: inherit; text-decoration: none; font-size: 0.95em; opacity: 0.85; }
        .lp-header-nav a:hover { opacity: 1; }
        .lp-header-cta { background: var(--lp-accent); color: #fff; padding: 9px 16px; border-radius: 8px; text-decoration: none; font-size: 0.95em; }
        .lp-burger { display: none; width: 44px; height: 44px; border: 0; background: none; color: inherit; cursor: pointer; align-items: center; justify-content: center; }
        @media (max-width: 720px) {
            .lp-header-nav, .lp-header .lp-header-cta { display: none; }
            .lp-burger { display: flex; }
        }
        /* Drawer for the header's mobile menu */
        .lp-drawer-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.45); opacity: 0; pointer-events: none; transition: opacity 0.2s; z-index: 90; }
        .lp-drawer { position: fixed; top: 0; bottom: 0; width: min(320px, 86vw); background: var(--lp-bg); color: var(--lp-text); z-index: 100; padding: 20px; display: flex; flex-direction: column; gap: 6px; transition: transform 0.25s; box-shadow: 0 0 40px rgba(0,0,0,0.25); overflow-y: auto; }
        .lp-drawer.pos-left { left: 0; transform: translateX(-100%); }
        .lp-drawer.pos-right { right: 0; transform: translateX(100%); }
        .lp-drawer.is-open { transform: none; }
        .lp-drawer-overlay.is-open { opacity: 1; pointer-events: auto; }
        .lp-drawer-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; font-weight: 700; font-size: 1.05em; }
        .lp-drawer-close { width: 40px; height: 40px; border: 0; background: none; color: inherit; cursor: pointer; font-size: 22px; }
        .lp-drawer a { color: inherit; text-decoration: none; padding: 12px 8px; border-radius: 8px; font-size: 1.05em; }
        .lp-drawer a:hover { background: rgba(0,0,0,0.06); }
        .lp-drawer .lp-header-cta { margin-top: 12px; text-align: center; }
        /* Swiper */
        .lp-swiper { position: relative; margin: 0 0 24px; }
        .lp-swiper-track { display: flex; overflow-x: auto; scroll-snap-type: x mandatory; scroll-behavior: smooth; border-radius: 12px; scrollbar-width: none; }
        .lp-swiper-track::-webkit-scrollbar { display: none; }
        .lp-slide { flex: 0 0 100%; scroll-snap-align: start; position: relative; min-height: var(--lp-slide-h, 220px); background: rgba(0,0,0,0.06); display: flex; align-items: flex-end; text-decoration: none; color: inherit; }
        .lp-slide img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
        .lp-slide-body { position: relative; padding: 20px; width: 100%; background: linear-gradient(to top, rgba(0,0,0,0.65), rgba(0,0,0,0)); color: #fff; }
        .lp-slide:not(.has-image) .lp-slide-body { background: none; color: inherit; }
        .lp-slide-body h3 { margin: 0 0 4px; font-size: 1.2em; }
        .lp-slide-body p { margin: 0; font-size: 0.95em; opacity: 0.9; }
        .lp-swiper-btn { position: absolute; top: 50%; transform: translateY(-50%); width: 44px; height: 44px; border-radius: 50%; border: 0; background: rgba(255,255,255,0.9); color: #111; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 2px 8px rgba(0,0,0,0.2); }
        .lp-swiper-btn.prev { left: 10px; } .lp-swiper-btn.next { right: 10px; }
        .lp-swiper-dots { display: flex; justify-content: center; gap: 6px; margin-top: 10px; }
        .lp-swiper-dots button { width: 8px; height: 8px; border-radius: 50%; border: 0; padding: 0; background: rgba(0,0,0,0.25); cursor: pointer; }
        .lp-swiper-dots button.is-on { background: var(--lp-accent); }
        /* List */
        .lp-list { margin: 0 0 24px; }
        .lp-list h2 { font-size: 1.3em; margin: 0 0 10px; }
        .lp-list ul, .lp-list ol { margin: 0; padding-left: 1.4em; font-size: 1.02em; }
        .lp-list li { margin: 0 0 8px; }
        .lp-list ul.style-check { list-style: none; padding-left: 0; }
        .lp-list ul.style-check li { display: flex; gap: 10px; align-items: flex-start; }
        .lp-list ul.style-check li svg { flex-shrink: 0; margin-top: 4px; color: var(--lp-accent); }
        /* Footer */
        .lp-footer-block { padding: 40px 0 28px; border-top: 1px solid rgba(0,0,0,0.08); background: rgba(0,0,0,0.035); }
        .lp-footer-block.theme-dark { background: #0f172a; color: #e2e8f0; border-top-color: transparent; }
        .lp-footer-inner { max-width: var(--lp-max); margin: 0 auto; padding: 0 20px; display: grid; gap: 28px; grid-template-columns: minmax(0, 1.4fr) repeat(var(--lp-fcols, 0), minmax(0, 1fr)); }
        .lp-footer-brand { display: flex; align-items: center; gap: 10px; font-weight: 700; font-size: 1.05em; margin-bottom: 10px; }
        .lp-footer-brand img { height: 32px; width: auto; display: block; }
        .lp-footer-desc { margin: 0; font-size: 0.95em; opacity: 0.8; max-width: 36em; }
        .lp-footer-col h4 { margin: 0 0 10px; font-size: 0.9em; text-transform: uppercase; letter-spacing: 0.06em; opacity: 0.7; }
        .lp-footer-col a { display: block; color: inherit; text-decoration: none; padding: 4px 0; font-size: 0.95em; opacity: 0.9; }
        .lp-footer-col a:hover { opacity: 1; text-decoration: underline; }
        .lp-footer-social { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
        .lp-footer-social a { display: inline-flex; align-items: center; min-height: 36px; padding: 0 12px; border-radius: 999px; border: 1px solid currentColor; color: inherit; text-decoration: none; font-size: 0.85em; opacity: 0.85; }
        .lp-footer-social a:hover { opacity: 1; }
        .lp-copyright { text-align: center; font-size: 0.85em; opacity: 0.7; padding: 12px 20px; margin: 0 auto; max-width: var(--lp-max); }
        @media (max-width: 720px) { .lp-footer-inner { grid-template-columns: 1fr; } }
        /* Accordion */
        .lp-accordion { margin: 0 0 24px; }
        .lp-accordion h2 { font-size: 1.4em; margin: 0 0 16px; text-align: center; }
        .lp-faq { border: 1px solid rgba(0,0,0,0.1); border-radius: 10px; margin-bottom: 10px; background: rgba(255,255,255,0.5); overflow: hidden; }
        .lp-faq > summary { cursor: pointer; padding: 16px 44px 16px 18px; font-weight: 600; list-style: none; position: relative; min-height: 44px; display: flex; align-items: center; }
        .lp-faq > summary::-webkit-details-marker { display: none; }
        .lp-faq > summary::after { content: ''; position: absolute; right: 18px; top: 50%; width: 9px; height: 9px; border-right: 2px solid currentColor; border-bottom: 2px solid currentColor; transform: translateY(-70%) rotate(45deg); opacity: 0.55; transition: transform 0.2s; }
        .lp-faq[open] > summary::after { transform: translateY(-30%) rotate(-135deg); }
        .lp-faq-body { padding: 0 18px 16px; opacity: 0.85; }
        /* Stats */
        .lp-stats { margin: 0 0 28px; display: grid; gap: 20px; grid-template-columns: repeat(var(--lp-cols, 3), minmax(0, 1fr)); text-align: center; }
        .lp-stat-value { font-size: 2.2em; font-weight: 700; line-height: 1.1; color: var(--lp-accent); }
        .lp-stat-label { font-size: 0.92em; opacity: 0.75; margin-top: 4px; }
        /* Logos */
        .lp-logos { margin: 0 0 28px; text-align: center; }
        .lp-logos h2 { font-size: 0.9em; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.6; margin: 0 0 16px; font-weight: 600; }
        .lp-logos-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--lp-gap, 32px); }
        .lp-logos-row img { max-height: var(--lp-logo-h, 40px); max-width: none; width: auto; height: auto; display: block; opacity: 0.85; }
        .lp-logos.is-gray img { filter: grayscale(1); opacity: 0.6; transition: filter 0.2s, opacity 0.2s; }
        .lp-logos.is-gray a:hover img, .lp-logos.is-gray img:hover { filter: none; opacity: 1; }
        /* Pricing */
        .lp-pricing { margin: 0 0 28px; }
        .lp-pricing h2 { font-size: 1.4em; margin: 0 0 20px; text-align: center; }
        .lp-plans { display: grid; gap: 18px; grid-template-columns: repeat(var(--lp-cols, 3), minmax(0, 1fr)); align-items: stretch; }
        .lp-plan { display: flex; flex-direction: column; gap: 12px; padding: 26px 22px; border-radius: 14px; border: 1px solid rgba(0,0,0,0.1); background: rgba(255,255,255,0.7); }
        .lp-plan.is-featured { border-color: var(--lp-accent); border-width: 2px; box-shadow: 0 10px 30px rgba(0,0,0,0.08); position: relative; }
        .lp-plan-badge { position: absolute; top: -11px; left: 50%; transform: translateX(-50%); background: var(--lp-accent); color: #fff; font-size: 0.72em; letter-spacing: 0.06em; text-transform: uppercase; padding: 3px 12px; border-radius: 999px; white-space: nowrap; }
        .lp-plan-name { font-weight: 700; font-size: 1.05em; }
        .lp-plan-price { font-size: 2.1em; font-weight: 700; line-height: 1; }
        .lp-plan-price span { font-size: 0.42em; font-weight: 400; opacity: 0.7; margin-left: 4px; }
        .lp-plan-desc { font-size: 0.92em; opacity: 0.8; margin: 0; }
        .lp-plan ul { list-style: none; padding: 0; margin: 4px 0 0; font-size: 0.95em; flex: 1; }
        .lp-plan li { display: flex; gap: 9px; align-items: flex-start; margin-bottom: 9px; }
        .lp-plan li svg { flex-shrink: 0; margin-top: 4px; color: var(--lp-accent); }
        .lp-plan .lp-btn { text-align: center; width: 100%; }
        /* CTA band */
        .lp-cta { margin: 0 0 28px; padding: 40px 28px; border-radius: 16px; background: var(--lp-accent); color: #fff; text-align: center; }
        .lp-cta.align-left { text-align: left; }
        .lp-cta h2 { margin: 0 0 10px; font-size: 1.7em; line-height: 1.2; }
        .lp-cta p { margin: 0 0 20px; opacity: 0.9; font-size: 1.02em; }
        .lp-cta-actions { display: flex; gap: 12px; flex-wrap: wrap; justify-content: center; }
        .lp-cta.align-left .lp-cta-actions { justify-content: flex-start; }
        .lp-cta-actions a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 22px; border-radius: 8px; text-decoration: none; font-size: 1em; }
        .lp-cta-primary { background: #fff; color: var(--lp-accent); }
        .lp-cta-secondary { border: 1px solid currentColor; color: inherit; }
        /* Gallery */
        .lp-gallery { margin: 0 0 28px; display: grid; grid-template-columns: repeat(var(--lp-cols, 3), minmax(0, 1fr)); gap: var(--lp-gap, 12px); }
        .lp-gallery img { width: 100%; height: 100%; aspect-ratio: 1 / 1; object-fit: cover; border-radius: 10px; display: block; }
        @media (max-width: 600px) {
            .lp-stats, .lp-plans { grid-template-columns: 1fr; }
            .lp-gallery { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        /* Container columns */
        .lp-container.has-cols { display: grid; grid-template-columns: repeat(var(--lp-cols, 2), minmax(0, 1fr)); gap: var(--lp-gap, 20px); align-items: start; }
        .lp-container.has-cols > .lp-block > *:last-child { margin-bottom: 0; }
        @media (max-width: 720px) { .lp-container.has-cols { grid-template-columns: 1fr; } }
        /* Popup */
        .lp-popup-trigger { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 22px; border-radius: 8px; border: 0; background: var(--lp-accent); color: #fff; font: inherit; cursor: pointer; }
        .lp-popup-overlay { position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: none; align-items: center; justify-content: center; padding: 20px; z-index: 200; }
        .lp-popup-overlay.is-open { display: flex; }
        .lp-popup { position: relative; width: 100%; max-width: var(--lp-pop-w, 520px); max-height: calc(100vh - 40px); overflow-y: auto; background: var(--lp-bg); color: var(--lp-text); border-radius: 14px; padding: 28px; box-shadow: 0 24px 64px rgba(0,0,0,0.3); }
        .lp-popup-close { position: absolute; top: 8px; right: 8px; width: 40px; height: 40px; border: 0; background: none; color: inherit; font-size: 24px; line-height: 1; cursor: pointer; opacity: 0.6; }
        .lp-popup-close:hover { opacity: 1; }
        .lp-popup h2 { margin: 0 0 16px; font-size: 1.4em; }
        .lp-popup > .lp-block:last-child > *:last-child { margin-bottom: 0; }
        @media (prefers-reduced-motion: no-preference) { .lp-popup-overlay.is-open .lp-popup { animation: lpPopIn 0.18s ease-out; } }
        @keyframes lpPopIn { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: none; } }
        .lp-error {
            color: #b91c1c;
            font-size: 0.9em;
            margin-bottom: 12px;
            display: none;
        }
        .lp-thanks {
            display: none;
            text-align: center;
            padding: 32px 12px;
            font-size: 1.15em;
        }
        .lp-footer {
            margin-top: 24px;
            text-align: center;
            font-size: 0.8em;
            opacity: 0.55;
        }
        .lp-footer a { color: inherit; }
        .lp-block { min-width: 0; }
        .lp-container { margin: 0 auto; }
        .lp-container > .lp-block:last-child > * { margin-bottom: 0; }
        @media (min-width: 721px) { .lp-hide-desktop { display: none !important; } }
        @media (max-width: 720px) { .lp-hide-mobile { display: none !important; } }
    </style>
    @php
        $hoverCss = \App\Support\LandingPageBlocks::hoverStylesheet($blocks);
        $mobileCss = \App\Support\LandingPageBlocks::mobileStylesheet($blocks);
    @endphp
    @if($hoverCss !== '')
        <style>@media (hover: hover) { {!! $hoverCss !!} }</style>
    @endif
    @if($mobileCss !== '')
        <style>{!! $mobileCss !!}</style>
    @endif
</head>
<body>
    <main class="lp-wrap" id="lp-main">
        <div id="lp-content">
            @foreach($blocks as $block)
                @include('landing-pages.partials.block', ['block' => $block, 'nested' => false])
            @endforeach
        </div>
        <div class="lp-thanks" id="lp-thanks"></div>
        <footer class="lp-footer">
            Powered by <a href="https://swiftcampaign.net" target="_blank" rel="noopener">SwiftCampaign</a>
        </footer>
    </main>
    <script>
    (function () {
        // Drawers (header mobile menu, side menu block)
        function setDrawer(id, open) {
            var el = document.getElementById(id);
            var ov = document.querySelector('[data-lp-drawer-overlay="' + id + '"]');
            if (!el) return;
            el.classList.toggle('is-open', open);
            el.setAttribute('aria-hidden', open ? 'false' : 'true');
            if (ov) ov.classList.toggle('is-open', open);
        }
        document.addEventListener('click', function (e) {
            var t = e.target.closest('[data-lp-drawer-open]');
            if (t) { setDrawer(t.getAttribute('data-lp-drawer-open'), true); return; }
            var c = e.target.closest('[data-lp-drawer-close]');
            if (c) { setDrawer(c.getAttribute('data-lp-drawer-close'), false); return; }
            var o = e.target.closest('[data-lp-drawer-overlay]');
            if (o) { setDrawer(o.getAttribute('data-lp-drawer-overlay'), false); return; }
            var link = e.target.closest('.lp-drawer a');
            if (link) setDrawer(link.closest('.lp-drawer').id, false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            document.querySelectorAll('.lp-drawer.is-open').forEach(function (d) { setDrawer(d.id, false); });
        });

        // Popups
        document.querySelectorAll('[data-lp-popup]').forEach(function (overlay) {
            var id = overlay.getAttribute('data-lp-popup');
            var key = 'lp-popup-' + id;
            var once = overlay.getAttribute('data-once') === '1';
            function open() {
                if (once) { try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch (e) { /* private mode */ } }
                overlay.classList.add('is-open');
                var f = overlay.querySelector('input, button, a');
                if (f) f.focus();
            }
            function close() { overlay.classList.remove('is-open'); }
            document.querySelectorAll('[data-lp-popup-open="' + id + '"]').forEach(function (b) {
                b.addEventListener('click', function (e) { e.preventDefault(); overlay.classList.add('is-open'); });
            });
            overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });
            var closeBtn = overlay.querySelector('.lp-popup-close');
            if (closeBtn) closeBtn.addEventListener('click', close);
            document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });

            var trigger = overlay.getAttribute('data-trigger');
            var delay = parseInt(overlay.getAttribute('data-delay') || '0', 10);
            if (trigger === 'load') {
                setTimeout(open, delay * 1000);
            } else if (trigger === 'exit') {
                document.addEventListener('mouseout', function onOut(e) {
                    if (e.clientY <= 0 && !e.relatedTarget) { open(); document.removeEventListener('mouseout', onOut); }
                });
            } else if (trigger === 'scroll') {
                window.addEventListener('scroll', function onScroll() {
                    var h = document.body.scrollHeight - window.innerHeight;
                    if (h > 0 && window.scrollY / h > 0.5) { open(); window.removeEventListener('scroll', onScroll); }
                }, { passive: true });
            }
        });

        // Swipers
        document.querySelectorAll('[data-lp-swiper]').forEach(function (root) {
            var track = root.querySelector('.lp-swiper-track');
            var slides = track.children;
            var dots = root.querySelectorAll('.lp-swiper-dots button');
            var index = 0, timer = null;
            function go(i) {
                index = (i + slides.length) % slides.length;
                track.scrollTo({ left: slides[index].offsetLeft, behavior: 'smooth' });
                dots.forEach(function (d, j) { d.classList.toggle('is-on', j === index); });
            }
            var prev = root.querySelector('.prev'), next = root.querySelector('.next');
            if (prev) prev.addEventListener('click', function () { go(index - 1); restart(); });
            if (next) next.addEventListener('click', function () { go(index + 1); restart(); });
            dots.forEach(function (d, j) { d.addEventListener('click', function () { go(j); restart(); }); });
            var scrollTimer;
            track.addEventListener('scroll', function () {
                clearTimeout(scrollTimer);
                scrollTimer = setTimeout(function () {
                    var i = Math.round(track.scrollLeft / track.clientWidth);
                    if (i !== index) { index = i; dots.forEach(function (d, j) { d.classList.toggle('is-on', j === index); }); }
                }, 80);
            });
            var secs = parseInt(root.getAttribute('data-autoplay') || '0', 10);
            function restart() {
                if (!secs || slides.length < 2) return;
                clearInterval(timer);
                timer = setInterval(function () { go(index + 1); }, secs * 1000);
            }
            restart();
            root.addEventListener('mouseenter', function () { clearInterval(timer); });
            root.addEventListener('mouseleave', restart);
        });
    })();
    </script>
    <script>
    (function () {
        var submitUrl = @json($submitUrl);
        var requireGdpr = @json($requireGdpr);
        var gdprText = @json($gdprText);
        var buttonLabel = @json($formSettings['button_label'] ?? 'Subscribe');
        var thanksEl = document.getElementById('lp-thanks');
        var contentEl = document.getElementById('lp-content');

        // A page can carry several forms, for example one in the page and one in a popup.
        document.querySelectorAll('[data-lp-form]').forEach(function (form) {
            var errorEl = form.querySelector('.lp-error');
            var popup = form.closest('.lp-popup');

            function fail(msg) {
                if (!errorEl) return;
                errorEl.textContent = msg;
                errorEl.style.display = 'block';
            }

            form.addEventListener('submit', function (e) {
                e.preventDefault();
                if (errorEl) { errorEl.style.display = 'none'; errorEl.textContent = ''; }

                var email = (form.email && form.email.value || '').trim();
                if (!email) { fail('Please enter your email.'); return; }

                var payload = { email: email, subscribe: true };
                if (form.first_name) payload.first_name = form.first_name.value.trim();
                if (form.last_name) payload.last_name = form.last_name.value.trim();
                if (form.phone) payload.phone = form.phone.value.trim();
                if (form.company) payload.company = form.company.value.trim();
                if (form.business_type) payload.business_type = form.business_type.value.trim();
                if (form.notes) payload.notes = form.notes.value.trim();

                if (requireGdpr) {
                    if (!(form.gdpr_consent && form.gdpr_consent.checked)) {
                        fail('Please accept the privacy terms to continue.');
                        return;
                    }
                    payload.gdpr_consent = true;
                    payload.gdpr_consent_text = gdprText;
                    payload.gdpr_consent_version = '1.0';
                } else {
                    payload.gdpr_consent = true;
                }

                var btn = form.querySelector('button[type="submit"]');
                if (btn) { btn.disabled = true; btn.textContent = 'Submitting…'; }

                fetch(submitUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                    body: JSON.stringify(payload)
                }).then(function (res) {
                    return res.json().then(function (body) { return { ok: res.ok, body: body }; });
                }).then(function (result) {
                    if (!result.ok) {
                        var msg = (result.body && (result.body.error || result.body.message)) || 'Something went wrong.';
                        if (result.body && result.body.errors) {
                            var first = Object.values(result.body.errors)[0];
                            if (first && first[0]) msg = first[0];
                        }
                        fail(msg);
                        if (btn) { btn.disabled = false; btn.textContent = buttonLabel; }
                        return;
                    }

                    var ty = (result.body && result.body.thank_you) || {};
                    if (ty.mode === 'redirect' && ty.redirect_url) {
                        window.location.href = ty.redirect_url;
                        return;
                    }

                    var message = ty.message || 'Thank you!';
                    if (popup) {
                        // Keep the visitor where they are: thank them inside the popup.
                        popup.innerHTML = '';
                        var close = document.createElement('button');
                        close.type = 'button';
                        close.className = 'lp-popup-close';
                        close.setAttribute('aria-label', 'Close');
                        close.innerHTML = '&times;';
                        close.addEventListener('click', function () {
                            var overlay = popup.closest('.lp-popup-overlay');
                            if (overlay) overlay.classList.remove('is-open');
                        });
                        var note = document.createElement('div');
                        note.className = 'lp-thanks';
                        note.style.display = 'block';
                        note.textContent = message;
                        popup.appendChild(close);
                        popup.appendChild(note);
                        return;
                    }

                    if (contentEl) contentEl.style.display = 'none';
                    if (thanksEl) {
                        thanksEl.textContent = message;
                        thanksEl.style.display = 'block';
                    }
                }).catch(function () {
                    fail('Network error. Please try again.');
                    if (btn) { btn.disabled = false; btn.textContent = buttonLabel; }
                });
            });
        });
    </script>
</body>
</html>
