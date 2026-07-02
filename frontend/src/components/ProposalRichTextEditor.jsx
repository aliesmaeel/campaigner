import React, { useCallback, useEffect, useRef } from 'react';
import {
  FaBold,
  FaItalic,
  FaUnderline,
  FaListUl,
  FaListOl,
  FaLink,
  FaRemoveFormat,
} from 'react-icons/fa';

const EMPTY_HTML = /^(<p><br><\/p>|<br>|&nbsp;|\s)*$/i;

function isEmptyHtml(html) {
  if (!html || !html.trim()) return true;
  const stripped = html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  return stripped === '' || EMPTY_HTML.test(html.trim());
}

export default function ProposalRichTextEditor({ value, onChange, placeholder }) {
  const editorRef = useRef(null);
  const lastValueRef = useRef(value || '');

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const next = value || '';
    if (next !== lastValueRef.current && el.innerHTML !== next) {
      el.innerHTML = next;
      lastValueRef.current = next;
    }
  }, [value]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const html = isEmptyHtml(el.innerHTML) ? '' : el.innerHTML;
    lastValueRef.current = html;
    onChange(html);
  }, [onChange]);

  const focusEditor = () => editorRef.current?.focus();

  const runCommand = (command, arg = null) => {
    focusEditor();
    document.execCommand(command, false, arg);
    emitChange();
  };

  const addLink = () => {
    const url = window.prompt('Link URL (https://…)');
    if (!url) return;
    runCommand('createLink', url.trim());
  };

  return (
    <div className="proposal-rte">
      <div className="proposal-rte__toolbar" role="toolbar" aria-label="Formatting">
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('bold')} title="Bold">
          <FaBold />
        </button>
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('italic')} title="Italic">
          <FaItalic />
        </button>
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('underline')} title="Underline">
          <FaUnderline />
        </button>
        <span className="proposal-rte__sep" />
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('insertUnorderedList')} title="Bullet list">
          <FaListUl />
        </button>
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('insertOrderedList')} title="Numbered list">
          <FaListOl />
        </button>
        <span className="proposal-rte__sep" />
        <button type="button" className="proposal-rte__btn" onClick={addLink} title="Insert link">
          <FaLink />
        </button>
        <button type="button" className="proposal-rte__btn" onClick={() => runCommand('removeFormat')} title="Clear formatting">
          <FaRemoveFormat />
        </button>
      </div>
      <div
        ref={editorRef}
        className="proposal-rte__editor input"
        contentEditable
        role="textbox"
        aria-multiline="true"
        data-placeholder={placeholder}
        onInput={emitChange}
        onBlur={emitChange}
        suppressContentEditableWarning
      />
      <style>{`
        .proposal-rte {
          display: flex;
          flex-direction: column;
          gap: 0;
        }
        .proposal-rte__toolbar {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 4px;
          padding: 8px 10px;
          border: 1px solid var(--input-border);
          border-bottom: none;
          border-radius: 10px 10px 0 0;
          background: var(--input-bg);
        }
        .proposal-rte__toolbar .proposal-rte__btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 32px;
          height: 32px;
          padding: 0;
          border: none;
          border-radius: 6px;
          background: transparent;
          color: var(--text-muted);
          cursor: pointer;
          font-size: 14px;
        }
        .proposal-rte__toolbar .proposal-rte__btn svg {
          width: 14px;
          height: 14px;
          fill: currentColor;
        }
        .proposal-rte__toolbar .proposal-rte__btn:hover {
          background: var(--accent-soft);
          color: var(--accent);
        }
        .proposal-rte__toolbar .proposal-rte__btn:focus-visible {
          outline: none;
          box-shadow: 0 0 0 2px var(--input-focus-glow);
          color: var(--accent);
        }
        .proposal-rte__sep {
          width: 1px;
          height: 20px;
          background: var(--border);
          margin: 0 4px;
        }
        .proposal-rte__editor {
          min-height: 140px;
          max-height: 280px;
          overflow-y: auto;
          border: 1px solid var(--input-border);
          border-radius: 0 0 10px 10px;
          background: var(--input-bg);
          color: var(--input-color);
          padding: 12px 14px;
          line-height: 1.55;
          font-size: 14px;
        }
        .proposal-rte__editor:focus {
          outline: none;
          border-color: var(--accent);
          box-shadow: 0 0 0 3px var(--input-focus-glow);
        }
        .proposal-rte__editor:empty::before {
          content: attr(data-placeholder);
          color: var(--input-placeholder);
          pointer-events: none;
          white-space: pre-wrap;
        }
        .proposal-rte__editor ul,
        .proposal-rte__editor ol {
          margin: 0.5em 0;
          padding-left: 1.4em;
        }
        .proposal-rte__editor p {
          margin: 0 0 0.5em;
        }
        .proposal-rte__editor a {
          color: var(--accent);
          text-decoration: underline;
        }
      `}</style>
    </div>
  );
}
