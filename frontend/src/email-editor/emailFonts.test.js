import fs from 'fs';
import path from 'path';
import {
  EMAIL_WEB_FONTS,
  absolutizeEmailFontUrls,
  emailFontHeadMarkup,
  primaryFontFamily,
  syncEmailFonts,
} from './emailFonts';

const FONTS_DIR = path.resolve(__dirname, '../../public/fonts');

function page(fontFamily, extra = {}) {
  return {
    type: 'page',
    data: {
      value: {
        fonts: extra.fonts || [],
        'font-family': fontFamily,
      },
    },
    children: extra.children || [],
  };
}

describe('email fonts', () => {
  test('downloaded files exist for every web family', () => {
    EMAIL_WEB_FONTS.forEach((font) => {
      [400, 700].forEach((weight) => {
        const file = path.join(FONTS_DIR, `${font.file}-latin-${weight}.woff2`);
        const bytes = fs.readFileSync(file);
        expect(bytes.subarray(0, 4).toString()).toBe('wOF2');
      });
      const css = fs.readFileSync(path.join(FONTS_DIR, `${font.file}.css`), 'utf8');
      expect(css).toContain(`font-family: '${font.name}'`);
    });
  });

  test('reads the first family and ignores quoted commas', () => {
    expect(primaryFontFamily("'Playfair Display', Georgia, serif")).toBe('playfair display');
    expect(primaryFontFamily('Arial, Helvetica, sans-serif')).toBe('arial');
  });

  test('attaches a web font when it is the chosen family', () => {
    const { content, changed } = syncEmailFonts(page("'Inter', Arial, sans-serif"));
    expect(changed).toBe(true);
    expect(content.data.value.fonts).toEqual([
      { name: 'Inter', href: '/fonts/inter.css' },
    ]);
    expect(syncEmailFonts(content).changed).toBe(false);
  });

  test('does not treat a fallback in the system stack as a chosen web font', () => {
    const stack = "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif";
    expect(syncEmailFonts(page(stack)).changed).toBe(false);
  });

  test('keeps imported fonts and drops web fonts that are no longer used', () => {
    const content = page('Arial, Helvetica, sans-serif', {
      fonts: [
        { name: 'Inter', href: '/fonts/inter.css' },
        { name: 'Custom', href: 'https://example.com/custom.css' },
      ],
      children: [{
        type: 'text',
        attributes: { 'font-family': "'Merriweather', Georgia, serif" },
        data: { value: { content: '<p style="font-family: \'Poppins\', Arial, sans-serif">Hi</p>' } },
      }],
    });

    const synced = syncEmailFonts(content).content.data.value.fonts;
    expect(synced).toEqual([
      { name: 'Poppins', href: '/fonts/poppins.css' },
      { name: 'Merriweather', href: '/fonts/merriweather.css' },
      { name: 'Custom', href: 'https://example.com/custom.css' },
    ]);
  });

  test('rewrites font urls to an absolute origin and inlines face rules', () => {
    const html = '<link href="/fonts/inter.css"><style>@import url(/fonts/inter.css);</style>';
    expect(absolutizeEmailFontUrls(html, 'https://swiftcampaign.net')).toBe(
      '<link href="https://swiftcampaign.net/fonts/inter.css"><style>@import url(https://swiftcampaign.net/fonts/inter.css);</style>',
    );

    const markup = emailFontHeadMarkup(
      [{ name: 'Inter', href: '/fonts/inter.css' }],
      'https://swiftcampaign.net',
    );
    expect(markup).toContain('https://swiftcampaign.net/fonts/inter.css');
    expect(markup).toContain("font-family:'Inter'");
    expect(markup).toContain('https://swiftcampaign.net/fonts/inter-latin-400.woff2');
    expect(markup).toContain('https://swiftcampaign.net/fonts/inter-latin-700.woff2');
  });
});
