@if(($style ?? 'classic') === 'wave')
    <figure class="lp-tcard lp-tcard--wave" @if(!empty($t['color'])) style="--tc-wave: {{ $t['color'] }}" @endif>
        <div class="lp-tcard-top">
            <span class="lp-tcard-mark" aria-hidden="true">&ldquo;</span>
            @if($t['quote'] !== '')<blockquote>{{ $t['quote'] }}</blockquote>@endif
        </div>
        <div class="lp-tcard-bottom">
            <svg class="lp-tcard-curve" viewBox="0 0 500 60" preserveAspectRatio="none" aria-hidden="true"><path d="M0,38 C120,70 320,-10 500,30 L500,60 L0,60 Z"></path></svg>
            <div class="lp-tcard-person-wave">
                @if($t['avatar'] !== '')
                    <img src="{{ $t['avatar'] }}" alt="{{ $t['author'] }}">
                @else
                    <span class="lp-tcard-initial" aria-hidden="true">{{ mb_strtoupper(mb_substr($t['author'] !== '' ? $t['author'] : '?', 0, 1)) }}</span>
                @endif
                @if($t['author'] !== '')<strong>{{ $t['author'] }}</strong>@endif
                @if($t['role'] !== '')<small>{{ $t['role'] }}</small>@endif
                @if(!empty($t['links']))
                    <div class="lp-tcard-links">
                        @foreach($t['links'] as $l)
                            <a href="{{ \App\Support\LandingPageBlocks::safeUrl($l['url'] ?? null) }}" target="_blank" rel="noopener" aria-label="{{ $l['label'] }}" title="{{ $l['label'] }}">{!! \App\Support\LandingPageBlocks::socialIcon($l['label']) !!}</a>
                        @endforeach
                    </div>
                @endif
            </div>
        </div>
    </figure>
@else
    <figure class="lp-tcard">
        <div class="lp-tcard-stars" aria-hidden="true">★★★★★</div>
        @if($t['quote'] !== '')<blockquote>“{{ $t['quote'] }}”</blockquote>@endif
        @if($t['author'] !== '' || $t['avatar'] !== '')
            <figcaption class="lp-tcard-person">
                @if($t['avatar'] !== '')
                    <img src="{{ $t['avatar'] }}" alt="{{ $t['author'] }}">
                @else
                    <span class="lp-tcard-initial" aria-hidden="true">{{ mb_strtoupper(mb_substr($t['author'] !== '' ? $t['author'] : '?', 0, 1)) }}</span>
                @endif
                <span>
                    @if($t['author'] !== '')<strong>{{ $t['author'] }}</strong>@endif
                    @if($t['role'] !== '')<small>{{ $t['role'] }}</small>@endif
                </span>
            </figcaption>
        @endif
    </figure>
@endif
