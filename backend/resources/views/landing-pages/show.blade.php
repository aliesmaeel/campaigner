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
            --lp-font: {!! json_encode($styles['font'] ?? 'Georgia, "Times New Roman", serif') !!};
            --lp-max: {{ (int) ($styles['max_width'] ?? 640) }}px;
        }
        * { box-sizing: border-box; }
        body {
            margin: 0;
            min-height: 100vh;
            background: var(--lp-bg);
            color: var(--lp-text);
            font-family: var(--lp-font);
            line-height: 1.55;
        }
        .lp-wrap {
            max-width: var(--lp-max);
            margin: 0 auto;
            padding: 48px 20px 64px;
        }
        .lp-hero { margin-bottom: 28px; }
        .lp-hero.align-center { text-align: center; }
        .lp-hero.align-left { text-align: left; }
        .lp-hero h1 {
            font-size: clamp(1.75rem, 4vw, 2.5rem);
            line-height: 1.15;
            margin: 0 0 12px;
            font-weight: 700;
        }
        .lp-hero p {
            margin: 0;
            opacity: 0.85;
            font-size: 1.05rem;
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
            font-size: 1.05rem;
        }
        .lp-image { margin: 0 0 24px; text-align: center; }
        .lp-image img { max-width: 100%; height: auto; border-radius: 8px; }
        .lp-btn, .lp-form button {
            display: inline-block;
            background: var(--lp-accent);
            color: #fff;
            border: none;
            border-radius: 8px;
            padding: 12px 22px;
            font-size: 1rem;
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
            font-size: 0.9rem;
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
            font-size: 1rem;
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
            font-size: 0.9rem;
        }
        .lp-consent input { margin-top: 3px; width: auto; flex-shrink: 0; }
        .lp-error {
            color: #b91c1c;
            font-size: 0.9rem;
            margin-bottom: 12px;
            display: none;
        }
        .lp-thanks {
            display: none;
            text-align: center;
            padding: 32px 12px;
            font-size: 1.15rem;
        }
        .lp-footer {
            margin-top: 40px;
            text-align: center;
            font-size: 0.8rem;
            opacity: 0.55;
        }
        .lp-footer a { color: inherit; }
    </style>
</head>
<body>
    <main class="lp-wrap" id="lp-main">
        <div id="lp-content">
            @foreach($blocks as $block)
                @php $type = $block['type'] ?? ''; @endphp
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
                    <div class="lp-text">{{ $block['body'] ?? '' }}</div>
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
                            <a class="lp-btn" href="{{ $block['url'] }}" @if(($block['style'] ?? '') === 'secondary') style="background:transparent;color:var(--lp-accent);border:2px solid var(--lp-accent)" @endif>
                                {{ $block['label'] }}
                            </a>
                        </div>
                    @endif
                @elseif($type === 'form')
                    <form class="lp-form" id="lp-form" novalidate>
                        <div class="lp-error" id="lp-error"></div>
                        @if(!empty($formSettings['collect_first_name']))
                            <label for="lp-first-name">First name</label>
                            <input id="lp-first-name" name="first_name" type="text" autocomplete="given-name">
                        @endif
                        @if(!empty($formSettings['collect_last_name']))
                            <label for="lp-last-name">Last name</label>
                            <input id="lp-last-name" name="last_name" type="text" autocomplete="family-name">
                        @endif
                        <label for="lp-email">Email</label>
                        <input id="lp-email" name="email" type="email" required autocomplete="email">
                        @if(!empty($formSettings['collect_phone']))
                            <label for="lp-phone">Phone</label>
                            <input id="lp-phone" name="phone" type="tel" autocomplete="tel">
                        @endif
                        @if(!empty($formSettings['collect_company']))
                            <label for="lp-company">Company name</label>
                            <input id="lp-company" name="company" type="text" autocomplete="organization">
                        @endif
                        @if(!empty($formSettings['collect_business_type']))
                            <label for="lp-business-type">Business type</label>
                            <input id="lp-business-type" name="business_type" type="text">
                        @endif
                        @if(!empty($formSettings['collect_notes']))
                            <label for="lp-notes">Note</label>
                            <textarea id="lp-notes" name="notes" rows="3"></textarea>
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
            @endforeach
        </div>
        <div class="lp-thanks" id="lp-thanks"></div>
        <footer class="lp-footer">
            Powered by <a href="https://swiftcampaign.net" target="_blank" rel="noopener">SwiftCampaign</a>
        </footer>
    </main>
    <script>
    (function () {
        var form = document.getElementById('lp-form');
        if (!form) return;
        var errorEl = document.getElementById('lp-error');
        var thanksEl = document.getElementById('lp-thanks');
        var contentEl = document.getElementById('lp-content');
        var submitUrl = @json($submitUrl);
        var requireGdpr = @json($requireGdpr);
        var gdprText = @json($gdprText);

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            errorEl.style.display = 'none';
            errorEl.textContent = '';

            var email = (form.email && form.email.value || '').trim();
            if (!email) {
                errorEl.textContent = 'Please enter your email.';
                errorEl.style.display = 'block';
                return;
            }

            var payload = { email: email, subscribe: true };
            if (form.first_name) payload.first_name = form.first_name.value.trim();
            if (form.last_name) payload.last_name = form.last_name.value.trim();
            if (form.phone) payload.phone = form.phone.value.trim();
            if (form.company) payload.company = form.company.value.trim();
            if (form.business_type) payload.business_type = form.business_type.value.trim();
            if (form.notes) payload.notes = form.notes.value.trim();

            if (requireGdpr) {
                var checked = form.gdpr_consent && form.gdpr_consent.checked;
                if (!checked) {
                    errorEl.textContent = 'Please accept the privacy terms to continue.';
                    errorEl.style.display = 'block';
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
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                },
                body: JSON.stringify(payload)
            }).then(function (res) {
                return res.json().then(function (body) {
                    return { ok: res.ok, status: res.status, body: body };
                });
            }).then(function (result) {
                if (!result.ok) {
                    var msg = (result.body && (result.body.error || result.body.message)) || 'Something went wrong.';
                    if (result.body && result.body.errors) {
                        var first = Object.values(result.body.errors)[0];
                        if (first && first[0]) msg = first[0];
                    }
                    errorEl.textContent = msg;
                    errorEl.style.display = 'block';
                    if (btn) {
                        btn.disabled = false;
                        btn.textContent = @json($formSettings['button_label'] ?? 'Subscribe');
                    }
                    return;
                }

                var ty = (result.body && result.body.thank_you) || {};
                if (ty.mode === 'redirect' && ty.redirect_url) {
                    window.location.href = ty.redirect_url;
                    return;
                }
                contentEl.style.display = 'none';
                thanksEl.textContent = ty.message || 'Thank you!';
                thanksEl.style.display = 'block';
            }).catch(function () {
                errorEl.textContent = 'Network error. Please try again.';
                errorEl.style.display = 'block';
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = @json($formSettings['button_label'] ?? 'Subscribe');
                }
            });
        });
    })();
    </script>
</body>
</html>
