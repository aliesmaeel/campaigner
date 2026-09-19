import { sanitizeBlockHtml, scopeCss } from '../htmlBlock';
import { compileMjml, htmlToBlocks, looksLikeMjml } from './htmlImport';

describe('sanitizeBlockHtml', () => {
  // The backend mirror of these cases lives in LandingPageTest; both have to agree.
  it('keeps the design and drops anything that runs', () => {
    const out = sanitizeBlockHtml(
      '<section class="card" onclick="alert(1)" style="color:red">'
      + '<h2>Imported</h2>'
      + '<a href="javascript:alert(1)">bad</a><a href="/ok" target="_blank">ok</a>'
      + '<svg viewBox="0 0 24 24"><path d="M0 0h4"/></svg>'
      + '<script>alert(2)</script>'
      + '</section>',
      '.lp-html-x',
    );

    expect(out).toContain('class="card"');
    expect(out).toContain('style="color:red"');
    expect(out).toContain('viewBox="0 0 24 24"');
    expect(out).toContain('href="/ok"');
    expect(out).toContain('rel="noopener"');
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('javascript:');
    expect(out).not.toContain('alert(2)');
  });

  it('reduces a whole document to its styles and body', () => {
    const out = sanitizeBlockHtml(
      '<!doctype html><html><head><title>t</title><style>.a{color:red}</style></head><body><p class="a">Hi</p></body></html>',
      '.lp-html-x',
    );

    expect(out).toContain('<style>.lp-html-x .a{color:red}</style>');
    expect(out).toContain('<p class="a">Hi</p>');
    expect(out).not.toContain('<title>');
  });
});

describe('scopeCss', () => {
  it('scopes selectors to the block and drops rules that could run code', () => {
    expect(scopeCss('@import url(evil.css); .a{width:10px} .b{background:url(javascript:alert(1))}', '.s'))
      .toBe('.s .a{width:10px}');
  });

  it('treats body, html and :root as the block wrapper', () => {
    expect(scopeCss('body{margin:0} html > .a{color:red} :root.dark{color:#fff}', '.s'))
      .toBe('.s{margin:0}.s > .a{color:red}.s.dark{color:#fff}');
  });

  it('scopes inside media queries and keeps keyframes whole', () => {
    expect(scopeCss('@media (max-width:600px){.a{padding:8px}} @keyframes spin{to{transform:rotate(1turn)}}', '.s'))
      .toBe('@media (max-width:600px){.s .a{padding:8px}}@keyframes spin{to{transform:rotate(1turn)}}');
  });
});

describe('htmlToBlocks', () => {
  it('maps recognisable sections to blocks and keeps the rest as HTML', () => {
    const { blocks, counts } = htmlToBlocks(`
      <body>
        <section><h1>Big headline</h1><p>Supporting copy.</p></section>
        <img src="/hero.png" alt="Hero">
        <ul><li>One</li><li>Two</li></ul>
        <hr>
        <a class="btn" href="/signup">Sign up</a>
        <div class="pricing"><table><tr><td>complex</td></tr></table></div>
      </body>
    `);

    expect(blocks.map((b) => b.type)).toEqual(['hero', 'image', 'list', 'divider', 'button', 'html']);
    expect(counts.hero).toBe(1);
    expect(blocks[0]).toMatchObject({ headline: 'Big headline', subheadline: 'Supporting copy.' });
    expect(blocks[1]).toMatchObject({ url: '/hero.png', alt: 'Hero' });
    expect(blocks[2].entries).toEqual(['One', 'Two']);
    expect(blocks[4]).toMatchObject({ label: 'Sign up', url: '/signup' });
    expect(blocks[5].html).toContain('<table>');
  });

  it('leads with the page stylesheet and reports what it could not keep', () => {
    const { blocks, notes } = htmlToBlocks(
      '<html><head><style>.a{color:red}</style>'
      + '<link rel="stylesheet" href="https://cdn.example/x.css"></head>'
      + '<body><p>Hello</p><script>go()</script></body></html>',
    );

    expect(blocks[0]).toMatchObject({ type: 'html' });
    expect(blocks[0].html).toContain('.a{color:red}');
    expect(blocks[1]).toMatchObject({ type: 'text', format: 'rich' });
    expect(notes.some((n) => n.includes('script'))).toBe(true);
    expect(notes.some((n) => n.includes('cdn.example'))).toBe(true);
  });

  it('gives every block its own id', () => {
    const { blocks } = htmlToBlocks('<p>One</p><p>Two</p><p>Three</p>');
    expect(new Set(blocks.map((b) => b.id)).size).toBe(blocks.length);
  });
});

describe('MJML', () => {
  it('tells MJML apart from HTML', () => {
    expect(looksLikeMjml('<mjml><mj-body></mj-body></mjml>')).toBe(true);
    expect(looksLikeMjml('<section><h1>Not mjml</h1></section>')).toBe(false);
  });

  it('compiles to HTML that the converter can turn into blocks', async () => {
    const { html } = await compileMjml(
      '<mjml><mj-body><mj-section><mj-column><mj-text>Compiled copy</mj-text></mj-column></mj-section></mj-body></mjml>',
    );

    expect(html).toContain('Compiled copy');
    const { blocks } = htmlToBlocks(html);
    expect(blocks.length).toBeGreaterThan(0);
    expect(JSON.stringify(blocks)).toContain('Compiled copy');
  }, 30000);
});
