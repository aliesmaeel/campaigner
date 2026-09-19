{{-- One landing page block with its wrapper. Containers include this partial for their children. --}}
    @php $type = $block['type'] ?? ''; $blockStyle = \App\Support\LandingPageBlocks::inlineStyle($block['css'] ?? null); @endphp
    @php
        $blockClass = 'lp-block lp-block-'.$type
            .($type === 'header' && !empty($block['sticky']) ? ' is-sticky' : '')
            .(!empty($block['css']['hidden']) ? ' lp-hide-desktop' : '')
            .(!empty($block['css_mobile']['hidden']) ? ' lp-hide-mobile' : '');
    @endphp
    <div id="{{ \App\Support\LandingPageBlocks::domId($block) }}" class="{{ $blockClass }}" @if($blockStyle !== '') style="{{ $blockStyle }}" @endif>
    @if($type === 'hero')
        <section class="lp-hero align-{{ $block['align'] ?? 'center' }}">
            @if(!empty($block['background_image']))
                <div class="lp-hero-bg">
                    <img src="{{ $block['background_image'] }}" alt="">
                </div>
            @endif
            @if(!empty($block['headline']))
                <h1>{{ $block['headline'] }}</h1>
            @endif
            @if(!empty($block['subheadline']))
                <p>{{ $block['subheadline'] }}</p>
            @endif
        </section>
    @elseif($type === 'text')
        @if(($block['format'] ?? 'plain') === 'rich')
            <div class="lp-text lp-rich">{!! \App\Support\LandingPageBlocks::richText($block['body'] ?? '') !!}</div>
        @else
            <div class="lp-text">{{ $block['body'] ?? '' }}</div>
        @endif
    @elseif($type === 'html')
        @php
            $scope = \App\Support\LandingPageHtml::scopeClass($block);
            $htmlBody = \App\Support\LandingPageHtml::sanitize($block['html'] ?? '', $scope);
        @endphp
        @if($htmlBody !== '')
            <div class="lp-html {{ ltrim($scope, '.') }}{{ !empty($block['full_width']) ? ' lp-html-bleed' : '' }}">{!! $htmlBody !!}</div>
        @endif
    @elseif($type === 'image')
        @if(!empty($block['url']))
            <div class="lp-image">
                <img
                    src="{{ $block['url'] }}"
                    alt="{{ $block['alt'] ?? '' }}"
                    @if(!empty($block['width'])) style="max-width: {{ (int) $block['width'] }}px" @endif
                >
            </div>
        @endif
    @elseif($type === 'button')
        @if(!empty($block['label']) && !empty($block['url']))
            <div class="lp-btn-wrap">
                <a class="lp-btn" href="{{ \App\Support\LandingPageBlocks::safeUrl($block['url']) ?? '#' }}" @if(($block['style'] ?? '') === 'secondary') style="background:transparent;color:var(--lp-accent);border:2px solid var(--lp-accent)" @endif>
                    {{ $block['label'] }}
                </a>
            </div>
        @endif
    @elseif($type === 'video')
        @php $embed = \App\Support\LandingPageBlocks::videoEmbedUrl($block['url'] ?? null); @endphp
        @if($embed)
            <div class="lp-video">
                <div class="lp-video-frame">
                    <iframe src="{{ $embed }}" title="{{ $block['caption'] ?? 'Video' }}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>
                </div>
                @if(!empty($block['caption']))
                    <div class="lp-video-caption">{{ $block['caption'] }}</div>
                @endif
            </div>
        @endif
    @elseif($type === 'features')
        @php $items = array_values(array_filter($block['items'] ?? [], fn ($i) => !empty($i['title']) || !empty($i['text']))); @endphp
        @if($items)
            <section class="lp-features" style="--lp-cols: {{ max(1, min(4, (int) ($block['columns'] ?? 2))) }}; --lp-cols-m: {{ (int) ($block['columns_mobile'] ?? 1) === 2 ? 2 : 1 }}">
                @if(!empty($block['heading']))
                    <h2>{{ $block['heading'] }}</h2>
                @endif
                <div class="lp-features-grid">
                    @foreach($items as $item)
                        <div class="lp-feature">
                            <div class="lp-feature-mark" aria-hidden="true">
                                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg>
                            </div>
                            @if(!empty($item['title']))<h3>{{ $item['title'] }}</h3>@endif
                            @if(!empty($item['text']))<p>{{ $item['text'] }}</p>@endif
                        </div>
                    @endforeach
                </div>
            </section>
        @endif
    @elseif($type === 'testimonial')
        @php
            $tItems = \App\Support\LandingPageBlocks::testimonialItems($block);
            $tLayout = ($block['layout'] ?? 'cards') === 'swiper' && count($tItems) > 1 ? 'swiper' : 'cards';
            $cardStyle = ($block['card_style'] ?? 'classic') === 'wave' ? 'wave' : 'classic';
            $cardVars = implode(';', array_filter([
                isset($block['card_padding']) && $block['card_padding'] !== null && $block['card_padding'] !== '' ? '--lp-card-p: '.max(0, min(80, (int) $block['card_padding'])).'px' : '',
                \App\Support\LandingPageBlocks::testimonialColorVars($block),
            ]));
            $cardP = $cardVars !== '' ? 'style="'.$cardVars.'"' : '';
        @endphp
        @if($tItems)
            @if($tLayout === 'swiper')
                <div class="lp-swiper lp-testimonials" {!! $cardP !!} data-lp-swiper @if(!empty($block['autoplay'])) data-autoplay="{{ max(2, min(15, (int) ($block['interval'] ?? 6))) }}" @endif>
                    <div class="lp-swiper-track">
                        @foreach($tItems as $t)
                            <div class="lp-slide is-card">
                                @include('landing-pages.partials.testimonial-card', ['t' => $t, 'style' => $cardStyle])
                            </div>
                        @endforeach
                    </div>
                    <button type="button" class="lp-swiper-btn prev" aria-label="Previous"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"></path></svg></button>
                    <button type="button" class="lp-swiper-btn next" aria-label="Next"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg></button>
                    <div class="lp-swiper-dots">
                        @foreach($tItems as $i => $t)<button type="button" class="{{ $i === 0 ? 'is-on' : '' }}" aria-label="Testimonial {{ $i + 1 }}"></button>@endforeach
                    </div>
                </div>
            @else
                <div class="lp-testimonials" {!! $cardP !!}>
                    @php
                        $cardW = !empty($block['card_width']) ? max(200, min(800, (int) $block['card_width'])) : null;
                        $perRow = !empty($block['per_row']) ? max(1, min(4, (int) $block['per_row'])) : null;
                        $perRowM = (int) ($block['per_row_mobile'] ?? 1) === 2 ? 2 : 1;
                        $gridVars = ($cardW ? '--lp-card-w: '.$cardW.'px;' : ($perRow ? '--lp-per-row: '.$perRow.';' : '')).'--lp-per-row-m: '.$perRowM;
                    @endphp
                    <div class="lp-testimonials-grid{{ $cardW ? ' fixed' : (count($tItems) === 1 && !$perRow ? ' single' : '') }}" @if($gridVars !== '') style="{{ $gridVars }}" @endif>
                        @foreach($tItems as $t)
                            @include('landing-pages.partials.testimonial-card', ['t' => $t, 'style' => $cardStyle])
                        @endforeach
                    </div>
                </div>
            @endif
        @endif
    @elseif($type === 'divider')
        <hr class="lp-divider">
    @elseif($type === 'spacer')
        <div class="lp-spacer" style="height: {{ max(8, min(240, (int) ($block['height'] ?? 40))) }}px" aria-hidden="true"></div>
    @elseif($type === 'header')
        @php
            $hLinks = array_values(array_filter($block['links'] ?? [], fn ($l) => !empty($l['label'])));
            $hDrawer = 'lp-drawer-'.preg_replace('/[^a-z0-9_-]/i', '', $block['id']);
            $hCta = !empty($block['cta_label']) ? \App\Support\LandingPageBlocks::safeUrl($block['cta_url'] ?? null) : null;
        @endphp
        <header class="lp-header">
            <div class="lp-header-inner">
                <a class="lp-header-brand" href="#">
                    @if(!empty($block['logo_image']))<img src="{{ $block['logo_image'] }}" alt="{{ $block['logo_text'] ?? '' }}">@endif
                    @if(!empty($block['logo_text']))<span>{{ $block['logo_text'] }}</span>@endif
                </a>
                <nav class="lp-header-nav">
                    @foreach($hLinks as $l)
                        <a href="{{ \App\Support\LandingPageBlocks::safeUrl($l['url'] ?? null) ?? '#' }}">{{ $l['label'] }}</a>
                    @endforeach
                </nav>
                @if($hCta)<a class="lp-header-cta" href="{{ $hCta }}">{{ $block['cta_label'] }}</a>@endif
                @if($hLinks || $hCta)
                    <button type="button" class="lp-burger" data-lp-drawer-open="{{ $hDrawer }}" aria-label="Open menu">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"></path></svg>
                    </button>
                @endif
            </div>
        </header>
        @if($hLinks || $hCta)
            <div class="lp-drawer-overlay" data-lp-drawer-overlay="{{ $hDrawer }}"></div>
            <aside class="lp-drawer pos-right" id="{{ $hDrawer }}" aria-hidden="true">
                <div class="lp-drawer-head"><span>{{ $block['logo_text'] ?? 'Menu' }}</span><button type="button" class="lp-drawer-close" data-lp-drawer-close="{{ $hDrawer }}" aria-label="Close menu">×</button></div>
                @foreach($hLinks as $l)
                    <a href="{{ \App\Support\LandingPageBlocks::safeUrl($l['url'] ?? null) ?? '#' }}">{{ $l['label'] }}</a>
                @endforeach
                @if($hCta)<a class="lp-header-cta" href="{{ $hCta }}">{{ $block['cta_label'] }}</a>@endif
            </aside>
        @endif
    @elseif($type === 'swiper')
        @php $slides = array_values(array_filter($block['slides'] ?? [], fn ($sl) => !empty($sl['image']) || !empty($sl['title']) || !empty($sl['text']))); @endphp
        @if($slides)
            <div class="lp-swiper" data-lp-swiper @if(!empty($block['slide_height'])) style="--lp-slide-h: {{ max(120, min(900, (int) $block['slide_height'])) }}px" @endif @if(!empty($block['autoplay'])) data-autoplay="{{ max(2, min(15, (int) ($block['interval'] ?? 5))) }}" @endif>
                <div class="lp-swiper-track">
                    @foreach($slides as $sl)
                        @php $slUrl = \App\Support\LandingPageBlocks::safeUrl($sl['url'] ?? null); @endphp
                        <{{ $slUrl ? 'a' : 'div' }} class="lp-slide{{ !empty($sl['image']) ? ' has-image' : '' }}" @if($slUrl) href="{{ $slUrl }}" @endif>
                            @if(!empty($sl['image']))<img src="{{ $sl['image'] }}" alt="{{ $sl['title'] ?? '' }}" loading="lazy">@endif
                            @if(!empty($sl['title']) || !empty($sl['text']))
                                <div class="lp-slide-body">
                                    @if(!empty($sl['title']))<h3>{{ $sl['title'] }}</h3>@endif
                                    @if(!empty($sl['text']))<p>{{ $sl['text'] }}</p>@endif
                                </div>
                            @endif
                        </{{ $slUrl ? 'a' : 'div' }}>
                    @endforeach
                </div>
                @if(count($slides) > 1)
                    <button type="button" class="lp-swiper-btn prev" aria-label="Previous"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"></path></svg></button>
                    <button type="button" class="lp-swiper-btn next" aria-label="Next"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"></path></svg></button>
                    <div class="lp-swiper-dots">
                        @foreach($slides as $i => $sl)<button type="button" class="{{ $i === 0 ? 'is-on' : '' }}" aria-label="Slide {{ $i + 1 }}"></button>@endforeach
                    </div>
                @endif
            </div>
        @endif
    @elseif($type === 'list')
        @php $entries = array_values(array_filter(array_map('trim', $block['entries'] ?? []), fn ($e) => $e !== '')); $lStyle = $block['list_style'] ?? 'bullet'; @endphp
        @if($entries)
            <div class="lp-list">
                @if(!empty($block['heading']))<h2>{{ $block['heading'] }}</h2>@endif
                @if($lStyle === 'number')
                    <ol>@foreach($entries as $e)<li>{{ $e }}</li>@endforeach</ol>
                @elseif($lStyle === 'check')
                    <ul class="style-check">
                        @foreach($entries as $e)
                            <li><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg><span>{{ $e }}</span></li>
                        @endforeach
                    </ul>
                @else
                    <ul>@foreach($entries as $e)<li>{{ $e }}</li>@endforeach</ul>
                @endif
            </div>
        @endif
    @elseif($type === 'footer')
        @php
            $fCols = array_values(array_filter($block['footer_columns'] ?? [], fn ($c) => !empty($c['heading']) || !empty(array_filter($c['links'] ?? [], fn ($l) => !empty($l['label'])))));
            $fSocial = array_values(array_filter($block['social'] ?? [], fn ($l) => !empty($l['label'])));
        @endphp
        <footer class="lp-footer-block theme-{{ ($block['theme'] ?? 'light') === 'dark' ? 'dark' : 'light' }}">
            <div class="lp-footer-inner" style="--lp-fcols: {{ count($fCols) }}">
                <div>
                    @if(!empty($block['logo_text']) || !empty($block['logo_image']))
                        <div class="lp-footer-brand">
                            @if(!empty($block['logo_image']))<img src="{{ $block['logo_image'] }}" alt="{{ $block['logo_text'] ?? '' }}">@endif
                            @if(!empty($block['logo_text']))<span>{{ $block['logo_text'] }}</span>@endif
                        </div>
                    @endif
                    @if(!empty($block['description']))<p class="lp-footer-desc">{{ $block['description'] }}</p>@endif
                    @if($fSocial)
                        <div class="lp-footer-social">
                            @foreach($fSocial as $l)
                                <a href="{{ \App\Support\LandingPageBlocks::safeUrl($l['url'] ?? null) ?? '#' }}" target="_blank" rel="noopener">{{ $l['label'] }}</a>
                            @endforeach
                        </div>
                    @endif
                </div>
                @foreach($fCols as $col)
                    <div class="lp-footer-col">
                        @if(!empty($col['heading']))<h4>{{ $col['heading'] }}</h4>@endif
                        @foreach(array_filter($col['links'] ?? [], fn ($l) => !empty($l['label'])) as $l)
                            <a href="{{ \App\Support\LandingPageBlocks::safeUrl($l['url'] ?? null) ?? '#' }}">{{ $l['label'] }}</a>
                        @endforeach
                    </div>
                @endforeach
            </div>
        </footer>
    @elseif($type === 'copyright')
        <div class="lp-copyright">{{ \App\Support\LandingPageBlocks::copyrightText($block['text'] ?? null) }}</div>
    @elseif($type === 'container')
        @php
            $cw = !empty($block['container_width']) ? max(320, min(1400, (int) $block['container_width'])) : null;
            $cCols = max(1, min(4, (int) ($block['columns'] ?? 1)));
            $cGap = isset($block['gap']) && $block['gap'] !== null && $block['gap'] !== '' ? max(0, min(80, (int) $block['gap'])) : null;
            $cVars = implode(';', array_filter([
                $cw ? 'max-width: '.$cw.'px' : '',
                $cCols > 1 ? '--lp-cols: '.$cCols : '',
                $cGap !== null ? '--lp-gap: '.$cGap.'px' : '',
            ]));
        @endphp
        <div class="lp-container{{ $cCols > 1 ? ' has-cols' : '' }}" @if($cVars !== '') style="{{ $cVars }}" @endif>
            @foreach(($block['children'] ?? []) as $child)
                @include('landing-pages.partials.block', ['block' => $child, 'nested' => true])
            @endforeach
        </div>
    @elseif($type === 'popup')
        @php
            $popId = preg_replace('/[^a-z0-9_-]/i', '', (string) ($block['id'] ?? 'p'));
            $popTrigger = in_array($block['trigger'] ?? 'button', ['button', 'load', 'exit', 'scroll'], true) ? $block['trigger'] ?? 'button' : 'button';
            $popW = !empty($block['container_width']) ? max(320, min(1400, (int) $block['container_width'])) : 520;
        @endphp
        @if($popTrigger === 'button')
            <div style="text-align: center">
                <button type="button" class="lp-popup-trigger" data-lp-popup-open="{{ $popId }}">{{ $block['trigger_label'] ?? 'Open' }}</button>
            </div>
        @endif
        <div class="lp-popup-overlay" data-lp-popup="{{ $popId }}" data-trigger="{{ $popTrigger }}" data-delay="{{ max(0, min(120, (int) ($block['delay'] ?? 3))) }}" data-once="{{ !empty($block['once']) ? '1' : '0' }}">
            <div class="lp-popup" role="dialog" aria-modal="true" style="--lp-pop-w: {{ $popW }}px">
                <button type="button" class="lp-popup-close" aria-label="Close">&times;</button>
                @if(!empty($block['title']))<h2>{{ $block['title'] }}</h2>@endif
                @foreach(($block['children'] ?? []) as $child)
                    @include('landing-pages.partials.block', ['block' => $child, 'nested' => true])
                @endforeach
            </div>
        </div>
    @elseif($type === 'accordion')
        @php $faqs = array_values(array_filter($block['faqs'] ?? [], fn ($f) => !empty($f['q']))); @endphp
        @if($faqs)
            <div class="lp-accordion">
                @if(!empty($block['heading']))<h2>{{ $block['heading'] }}</h2>@endif
                @foreach($faqs as $i => $f)
                    <details class="lp-faq" @if($i === 0 && !empty($block['open_first'])) open @endif>
                        <summary>{{ $f['q'] }}</summary>
                        @if(!empty($f['a']))<div class="lp-faq-body">{{ $f['a'] }}</div>@endif
                    </details>
                @endforeach
            </div>
        @endif
    @elseif($type === 'stats')
        @php $items = array_values(array_filter($block['stats'] ?? [], fn ($x) => !empty($x['value']) || !empty($x['label']))); @endphp
        @if($items)
            <div class="lp-stats" style="--lp-cols: {{ max(1, min(4, (int) ($block['columns'] ?? min(4, count($items))))) }}">
                @foreach($items as $x)
                    <div>
                        @if(!empty($x['value']))<div class="lp-stat-value">{{ $x['value'] }}</div>@endif
                        @if(!empty($x['label']))<div class="lp-stat-label">{{ $x['label'] }}</div>@endif
                    </div>
                @endforeach
            </div>
        @endif
    @elseif($type === 'logos')
        @php $items = array_values(array_filter($block['logos'] ?? [], fn ($x) => !empty($x['image']))); @endphp
        @if($items)
            @php
                $logoVars = implode(';', array_filter([
                    !empty($block['logo_height']) ? '--lp-logo-h: '.max(16, min(160, (int) $block['logo_height'])).'px' : '',
                    isset($block['gap']) && $block['gap'] !== null && $block['gap'] !== '' ? '--lp-gap: '.max(0, min(80, (int) $block['gap'])).'px' : '',
                ]));
            @endphp
            <div class="lp-logos{{ !empty($block['grayscale']) ? ' is-gray' : '' }}" @if($logoVars !== '') style="{{ $logoVars }}" @endif>
                @if(!empty($block['heading']))<h2>{{ $block['heading'] }}</h2>@endif
                <div class="lp-logos-row">
                    @foreach($items as $x)
                        @php $lu = \App\Support\LandingPageBlocks::safeUrl($x['url'] ?? null); @endphp
                        @if($lu)
                            <a href="{{ $lu }}" target="_blank" rel="noopener"><img src="{{ $x['image'] }}" alt="{{ $x['alt'] ?? '' }}" loading="lazy"></a>
                        @else
                            <img src="{{ $x['image'] }}" alt="{{ $x['alt'] ?? '' }}" loading="lazy">
                        @endif
                    @endforeach
                </div>
            </div>
        @endif
    @elseif($type === 'pricing')
        @php $plans = array_values(array_filter($block['plans'] ?? [], fn ($x) => !empty($x['name']) || !empty($x['price']))); @endphp
        @if($plans)
            <div class="lp-pricing">
                @if(!empty($block['heading']))<h2>{{ $block['heading'] }}</h2>@endif
                <div class="lp-plans" style="--lp-cols: {{ max(1, min(4, (int) ($block['columns'] ?? count($plans)))) }}">
                    @foreach($plans as $plan)
                        <div class="lp-plan{{ !empty($plan['featured']) ? ' is-featured' : '' }}">
                            @if(!empty($plan['featured']))<span class="lp-plan-badge">Most popular</span>@endif
                            @if(!empty($plan['name']))<div class="lp-plan-name">{{ $plan['name'] }}</div>@endif
                            @if(!empty($plan['price']))
                                <div class="lp-plan-price">{{ $plan['price'] }}@if(!empty($plan['period']))<span>{{ $plan['period'] }}</span>@endif</div>
                            @endif
                            @if(!empty($plan['description']))<p class="lp-plan-desc">{{ $plan['description'] }}</p>@endif
                            @php $feats = array_values(array_filter(array_map('trim', $plan['features'] ?? []), fn ($f) => $f !== '')); @endphp
                            @if($feats)
                                <ul>
                                    @foreach($feats as $f)
                                        <li><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"></path></svg><span>{{ $f }}</span></li>
                                    @endforeach
                                </ul>
                            @endif
                            @if(!empty($plan['cta_label']))
                                <a class="lp-btn" href="{{ \App\Support\LandingPageBlocks::safeUrl($plan['cta_url'] ?? null) ?? '#' }}">{{ $plan['cta_label'] }}</a>
                            @endif
                        </div>
                    @endforeach
                </div>
            </div>
        @endif
    @elseif($type === 'cta')
        @if(!empty($block['heading']) || !empty($block['cta_label']))
            <div class="lp-cta align-{{ ($block['align'] ?? 'center') === 'left' ? 'left' : 'center' }}">
                @if(!empty($block['heading']))<h2>{{ $block['heading'] }}</h2>@endif
                @if(!empty($block['subheadline']))<p>{{ $block['subheadline'] }}</p>@endif
                @if(!empty($block['cta_label']) || !empty($block['secondary_label']))
                    <div class="lp-cta-actions">
                        @if(!empty($block['cta_label']))
                            <a class="lp-cta-primary" href="{{ \App\Support\LandingPageBlocks::safeUrl($block['cta_url'] ?? null) ?? '#' }}">{{ $block['cta_label'] }}</a>
                        @endif
                        @if(!empty($block['secondary_label']))
                            <a class="lp-cta-secondary" href="{{ \App\Support\LandingPageBlocks::safeUrl($block['secondary_url'] ?? null) ?? '#' }}">{{ $block['secondary_label'] }}</a>
                        @endif
                    </div>
                @endif
            </div>
        @endif
    @elseif($type === 'gallery')
        @php $imgs = array_values(array_filter($block['images'] ?? [], fn ($x) => !empty($x['image']))); @endphp
        @if($imgs)
            <div class="lp-gallery" style="--lp-cols: {{ max(1, min(6, (int) ($block['columns'] ?? 3))) }}; --lp-gap: {{ max(0, min(40, (int) ($block['gap'] ?? 12))) }}px">
                @foreach($imgs as $x)
                    <img src="{{ $x['image'] }}" alt="{{ $x['alt'] ?? '' }}" loading="lazy">
                @endforeach
            </div>
        @endif
    @elseif($type === 'form')
        @php $formId = \App\Support\LandingPageBlocks::domId($block).'-form'; @endphp
        <form class="lp-form" id="{{ $formId }}" data-lp-form novalidate>
            <div class="lp-error"></div>
            @if(!empty($formSettings['collect_first_name']))
                <label for="{{ $formId }}-first-name">First name</label>
                <input id="{{ $formId }}-first-name" name="first_name" type="text" autocomplete="given-name">
            @endif
            @if(!empty($formSettings['collect_last_name']))
                <label for="{{ $formId }}-last-name">Last name</label>
                <input id="{{ $formId }}-last-name" name="last_name" type="text" autocomplete="family-name">
            @endif
            <label for="{{ $formId }}-email">Email</label>
            <input id="{{ $formId }}-email" name="email" type="email" required autocomplete="email">
            @if(!empty($formSettings['collect_phone']))
                <label for="{{ $formId }}-phone">Phone</label>
                <input id="{{ $formId }}-phone" name="phone" type="tel" autocomplete="tel">
            @endif
            @if(!empty($formSettings['collect_company']))
                <label for="{{ $formId }}-company">Company name</label>
                <input id="{{ $formId }}-company" name="company" type="text" autocomplete="organization">
            @endif
            @if(!empty($formSettings['collect_business_type']))
                <label for="{{ $formId }}-business-type">Business type</label>
                <input id="{{ $formId }}-business-type" name="business_type" type="text">
            @endif
            @if(!empty($formSettings['collect_notes']))
                <label for="{{ $formId }}-notes">Note</label>
                <textarea id="{{ $formId }}-notes" name="notes" rows="3"></textarea>
            @endif
            @if($requireGdpr)
                <label class="lp-consent">
                    <input type="checkbox" name="gdpr_consent" value="1" required>
                    <span>
                        {{ $gdprText }}
                        @if($privacyUrl)
                            <a href="{{ $privacyUrl }}" target="_blank" rel="noopener">Privacy policy</a>
                        @endif
                    </span>
                </label>
            @endif
            <button type="submit">{{ $formSettings['button_label'] ?? 'Subscribe' }}</button>
        </form>
    @endif
    </div>
