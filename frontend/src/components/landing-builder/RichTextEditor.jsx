import React, { useEffect, useRef, useState } from 'react';
import { sanitizeRich } from '../LandingPagePreview';

/**
 * WYSIWYG editor for the rich text block. Formatting is applied to the
 * selection and shown as the effect, never as markup. Output passes through the
 * same sanitizer the published page uses, so nothing appears that will be stripped.
 */

const TOOL_ICON = { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

const ICONS = {
  bold: <svg {...TOOL_ICON}><path d="M7 5h6a3.5 3.5 0 010 7H7zM7 12h7a3.5 3.5 0 010 7H7z" /></svg>,
  italic: <svg {...TOOL_ICON}><path d="M15 5h-5M14 19H9M14 5l-4 14" /></svg>,
  underline: <svg {...TOOL_ICON}><path d="M7 4v6a5 5 0 0010 0V4M5 20h14" /></svg>,
  strike: <svg {...TOOL_ICON}><path d="M5 12h14M8 8a3 3 0 013-3h2a3 3 0 013 3M8 16a3 3 0 003 3h2a3 3 0 003-3" /></svg>,
  ul: <svg {...TOOL_ICON}><path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" /></svg>,
  ol: <svg {...TOOL_ICON}><path d="M10 6h10M10 12h10M10 18h10M4 5h1v4M4 15h2v1H4v2h2" /></svg>,
  quote: <svg {...TOOL_ICON}><path d="M7 8h4v4H8v3H6v-5a2 2 0 012-2zM15 8h4v4h-3v3h-2v-5a2 2 0 012-2z" /></svg>,
  link: <svg {...TOOL_ICON}><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1" /><path d="M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" /></svg>,
  unlink: <svg {...TOOL_ICON}><path d="M17 7l3-3M4 20l3-3M10 14a5 5 0 007 0l1-1M14 10a5 5 0 00-7 0l-1 1M3 3l18 18" /></svg>,
  left: <svg {...TOOL_ICON}><path d="M4 6h16M4 12h10M4 18h13" /></svg>,
  center: <svg {...TOOL_ICON}><path d="M4 6h16M7 12h10M6 18h12" /></svg>,
  right: <svg {...TOOL_ICON}><path d="M4 6h16M10 12h10M7 18h13" /></svg>,
  clear: <svg {...TOOL_ICON}><path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12M10 11l4 4M14 11l-4 4" /></svg>,
};

const BLOCK_FORMATS = [
  { tag: 'p', label: 'Text' },
  { tag: 'h2', label: 'H2' },
  { tag: 'h3', label: 'H3' },
  { tag: 'h4', label: 'H4' },
];

export default function RichTextEditor({ value, onChange, readOnly, accent = '#1890ff' }) {
  const ref = useRef(null);
  const lastHtml = useRef(null);
  const [active, setActive] = useState({});

  // Only rewrite the DOM when the value came from somewhere else (undo, block switch),
  // otherwise typing would reset the caret on every keystroke.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const incoming = value || '';
    if (incoming !== lastHtml.current) {
      el.innerHTML = incoming;
      lastHtml.current = incoming;
    }
  }, [value]);

  useEffect(() => {
    try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* older browsers */ }
  }, []);

  const refreshActive = () => {
    if (readOnly) return;
    const q = (c) => { try { return document.queryCommandState(c); } catch { return false; } };
    let blockTag = 'p';
    try { blockTag = (document.queryCommandValue('formatBlock') || 'p').toLowerCase(); } catch { /* ignore */ }
    setActive({
      bold: q('bold'),
      italic: q('italic'),
      underline: q('underline'),
      strike: q('strikeThrough'),
      ul: q('insertUnorderedList'),
      ol: q('insertOrderedList'),
      block: blockTag,
    });
  };

  const emit = () => {
    const el = ref.current;
    if (!el) return;
    const clean = sanitizeRich(el.innerHTML);
    lastHtml.current = clean;
    onChange(clean);
  };

  const exec = (command, arg = null, useCss = false) => {
    if (readOnly) return;
    ref.current?.focus();
    try {
      document.execCommand('styleWithCSS', false, useCss);
      document.execCommand(command, false, arg);
    } catch { /* command unsupported */ }
    emit();
    refreshActive();
  };

  const addLink = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) { window.alert('Select the words you want to turn into a link first.'); return; }
    const url = window.prompt('Link URL', 'https://');
    if (!url) return;
    exec('createLink', url.trim());
  };

  // Paste as sanitized HTML so pasted styling cannot smuggle anything in.
  const onPaste = (e) => {
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    const clean = html ? sanitizeRich(html) : null;
    if (clean) document.execCommand('insertHTML', false, clean);
    else document.execCommand('insertText', false, text);
    emit();
  };

  const Btn = ({ name, title, on, onClick }) => (
    <button
      type="button"
      className={`lpb-rt__btn${on ? ' is-on' : ''}`}
      title={title}
      disabled={readOnly}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {ICONS[name]}
    </button>
  );

  return (
    <div className="lpb-rt">
      <div className="lpb-rt__bar">
        <Btn name="bold" title="Bold (Ctrl+B)" on={active.bold} onClick={() => exec('bold')} />
        <Btn name="italic" title="Italic (Ctrl+I)" on={active.italic} onClick={() => exec('italic')} />
        <Btn name="underline" title="Underline (Ctrl+U)" on={active.underline} onClick={() => exec('underline')} />
        <Btn name="strike" title="Strikethrough" on={active.strike} onClick={() => exec('strikeThrough')} />
        <span className="lpb-rt__sep" />
        {BLOCK_FORMATS.map((f) => (
          <button
            key={f.tag}
            type="button"
            className={`lpb-rt__btn lpb-rt__btn--text${active.block === f.tag ? ' is-on' : ''}`}
            title={`Format as ${f.label}`}
            disabled={readOnly}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => exec('formatBlock', f.tag)}
          >
            {f.label}
          </button>
        ))}
        <span className="lpb-rt__sep" />
        <Btn name="ul" title="Bulleted list" on={active.ul} onClick={() => exec('insertUnorderedList')} />
        <Btn name="ol" title="Numbered list" on={active.ol} onClick={() => exec('insertOrderedList')} />
        <Btn name="quote" title="Quote" onClick={() => exec('formatBlock', 'blockquote')} />
        <span className="lpb-rt__sep" />
        <Btn name="left" title="Align left" onClick={() => exec('justifyLeft', null, true)} />
        <Btn name="center" title="Align centre" onClick={() => exec('justifyCenter', null, true)} />
        <Btn name="right" title="Align right" onClick={() => exec('justifyRight', null, true)} />
        <span className="lpb-rt__sep" />
        <label className="lpb-rt__color" title="Text colour">
          <span style={{ background: accent }} />
          <input type="color" disabled={readOnly} onChange={(e) => exec('foreColor', e.target.value, true)} />
        </label>
        <label className="lpb-rt__color lpb-rt__color--hi" title="Highlight">
          <span style={{ background: '#fde68a' }} />
          <input type="color" defaultValue="#fde68a" disabled={readOnly} onChange={(e) => exec('hiliteColor', e.target.value, true)} />
        </label>
        <span className="lpb-rt__sep" />
        <Btn name="link" title="Add link" onClick={addLink} />
        <Btn name="unlink" title="Remove link" onClick={() => exec('unlink')} />
        <Btn name="clear" title="Clear formatting" onClick={() => exec('removeFormat')} />
      </div>

      <div
        ref={ref}
        className="lpb-rt__area lp-rich"
        contentEditable={!readOnly}
        suppressContentEditableWarning
        onInput={emit}
        onBlur={emit}
        onPaste={onPaste}
        onKeyUp={refreshActive}
        onMouseUp={refreshActive}
        onFocus={refreshActive}
        data-placeholder="Write your copy…"
      />
    </div>
  );
}
