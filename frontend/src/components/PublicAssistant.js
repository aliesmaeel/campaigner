import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaComments, FaTimes, FaPaperPlane, FaSpinner, FaTrash } from 'react-icons/fa';
import { API_BASE } from '../config';
import { SITE_NAME } from '../constants/site';

const STORAGE_KEY = 'public_assistant_chat';

const EXAMPLES = [
  'What is SwiftCampaign?',
  'How much does it cost?',
  'Do I need a credit card to start?',
  'Can I try it before I sign up?',
  'What features are included?',
  'How do I get started?',
];

function loadChat() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { open: false, messages: [], question: '' };
    const parsed = JSON.parse(raw);
    return {
      open: Boolean(parsed.open),
      messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      question: typeof parsed.question === 'string' ? parsed.question : '',
    };
  } catch {
    return { open: false, messages: [], question: '' };
  }
}

function saveChat(state) {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      open: state.open,
      messages: state.messages.slice(-40),
      question: state.question,
    }));
  } catch {
    /* ignore quota / private mode */
  }
}

function toAppPath(path) {
  if (!path || typeof path !== 'string') return null;
  if (path.startsWith('/')) return path;
  try {
    const url = new URL(path);
    return `${url.pathname}${url.search}${url.hash}` || '/';
  } catch {
    return null;
  }
}

const LINK_STYLE = {
  color: '#2563eb',
  fontWeight: 600,
  textDecoration: 'underline',
  textUnderlineOffset: 2,
  wordBreak: 'break-word',
  overflowWrap: 'anywhere',
};

/** Render assistant text: strip **bold**, turn [label](url) into colored links. */
function renderAssistantText(text) {
  if (!text) return null;
  const source = String(text)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1');

  const nodes = [];
  const pattern = /\[([^\]]+)\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g;
  let last = 0;
  let match;
  let key = 0;

  while ((match = pattern.exec(source)) !== null) {
    if (match.index > last) {
      nodes.push(source.slice(last, match.index));
    }
    const label = match[1];
    const href = match[2];
    const appPath = toAppPath(href);
    if (appPath) {
      nodes.push(
        <Link key={`inl-${key++}`} to={appPath} style={LINK_STYLE}>
          {label}
        </Link>,
      );
    } else {
      nodes.push(
        <a key={`inl-${key++}`} href={href} target="_blank" rel="noopener noreferrer" style={LINK_STYLE}>
          {label}
        </a>,
      );
    }
    last = match.index + match[0].length;
  }

  if (last < source.length) {
    nodes.push(source.slice(last));
  }

  return nodes.length ? nodes : source;
}

function formatLinks(links) {
  if (!Array.isArray(links) || links.length === 0) return null;
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 6,
        marginTop: 12,
        paddingTop: 10,
        borderTop: '1px solid var(--border, var(--pub-border, #e2e8f0))',
      }}
    >
      {links.filter((l) => l?.path && l?.label).map((l) => {
        const appPath = toAppPath(l.path);
        const chipStyle = {
          fontSize: 12,
          fontWeight: 600,
          color: '#2563eb',
          background: 'color-mix(in srgb, #2563eb 8%, transparent)',
          border: '1px solid color-mix(in srgb, #2563eb 28%, transparent)',
          borderRadius: 8,
          padding: '8px 10px',
          textDecoration: 'none',
          textAlign: 'left',
          whiteSpace: 'normal',
          wordBreak: 'break-word',
          overflowWrap: 'anywhere',
        };
        if (appPath) {
          return (
            <Link key={`${l.label}-${l.path}`} to={appPath} style={chipStyle}>
              {l.label}
            </Link>
          );
        }
        return (
          <a
            key={`${l.label}-${l.path}`}
            href={l.path}
            target="_blank"
            rel="noopener noreferrer"
            style={chipStyle}
          >
            {l.label}
          </a>
        );
      })}
    </div>
  );
}

/**
 * Floating marketing-site assistant — general product Q&A (no auth).
 */
export default function PublicAssistant() {
  const initial = loadChat();
  const [open, setOpen] = useState(initial.open);
  const [question, setQuestion] = useState(initial.question);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState(initial.messages);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    saveChat({ messages, open, question });
  }, [messages, open, question]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [messages, open]);

  const push = (role, content, meta = null) => {
    setMessages((prev) => [
      ...prev,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, role, content, meta },
    ]);
  };

  const ask = async (preset) => {
    const text = (preset ?? question).trim();
    if (!text || busy) return;

    setQuestion('');
    push('user', text);
    setBusy(true);

    try {
      const res = await axios.post(`${API_BASE}/public/assistant/query`, { question: text });
      push('assistant', res.data?.answer || 'Done.', {
        links: res.data?.links,
      });
    } catch (e) {
      const msg = e.response?.data?.message || 'Something went wrong. Please try again.';
      const suggestion = e.response?.data?.suggestion;
      const retry = e.response?.data?.retry_after_seconds;
      const extra = retry ? ` Try again in about ${Math.ceil(retry / 60)} minute(s).` : '';
      push('assistant', suggestion ? `${msg}\n\n${suggestion}${extra}` : `${msg}${extra}`);
    } finally {
      setBusy(false);
    }
  };

  const resetConversation = () => {
    setMessages([]);
    setQuestion('');
    setBusy(false);
  };

  const ui = (
    <div
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-end',
        gap: 12,
      }}
    >
      {open ? (
        <div
          role="dialog"
          aria-label={`${SITE_NAME} assistant`}
          style={{
            width: 'min(380px, calc(100vw - 32px))',
            height: 'min(520px, calc(100vh - 100px))',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-dropdown, var(--pub-card-bg, #ffffff))',
            color: 'var(--text-primary, var(--pub-text, #0f172a))',
            border: '1px solid var(--border, var(--pub-border, #e2e8f0))',
            borderRadius: 16,
            boxShadow: '0 12px 40px rgba(15, 23, 42, 0.22)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              padding: '12px 14px',
              borderBottom: '1px solid var(--border, var(--pub-border, #e2e8f0))',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Ask {SITE_NAME}</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted, var(--pub-text-muted, #64748b))', marginTop: 2 }}>
                Product, pricing, signup & demo
              </div>
            </div>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={resetConversation}
                disabled={busy || (messages.length === 0 && !question)}
                aria-label="Reset conversation"
                title="Reset conversation"
                style={{ padding: '6px 8px' }}
              >
                <FaTrash />
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setOpen(false)}
                aria-label="Close assistant"
                style={{ padding: '6px 8px' }}
              >
                <FaTimes />
              </button>
            </div>
          </div>

          <div
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            {messages.length === 0 ? (
              <>
                <p style={{
                  margin: 0,
                  fontSize: 13,
                  color: 'var(--text-muted, var(--pub-text-muted, #64748b))',
                  lineHeight: 1.45,
                }}
                >
                  New here? Ask about pricing, features, the free plan, or how to try {SITE_NAME}
                  before you create an account. Once you sign up, the in-app assistant can help with your campaigns and billing.
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {EXAMPLES.map((ex) => (
                    <button
                      key={ex}
                      type="button"
                      className="btn btn--secondary btn--sm"
                      disabled={busy}
                      onClick={() => ask(ex)}
                      style={{ fontSize: 12, textAlign: 'left', justifyContent: 'flex-start' }}
                    >
                      {ex}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  style={{
                    alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                    maxWidth: '92%',
                    padding: '10px 12px',
                    borderRadius: 12,
                    background: m.role === 'user'
                      ? 'color-mix(in srgb, #2563eb 12%, var(--bg-dropdown, #ffffff))'
                      : 'color-mix(in srgb, #64748b 10%, var(--bg-dropdown, #ffffff))',
                    border: '1px solid var(--border, var(--pub-border, #e2e8f0))',
                    fontSize: 13,
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {m.role === 'assistant' ? renderAssistantText(m.content) : m.content}
                  {m.role === 'assistant' ? formatLinks(m.meta?.links) : null}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          <form
            style={{
              display: 'flex',
              gap: 8,
              padding: 12,
              borderTop: '1px solid var(--border, var(--pub-border, #e2e8f0))',
              alignItems: 'flex-end',
            }}
            onSubmit={(e) => {
              e.preventDefault();
              ask();
            }}
          >
            <textarea
              ref={inputRef}
              className="form-input luxury-modal-input"
              style={{
                flex: 1,
                minWidth: 0,
                fontSize: 13,
                resize: 'none',
                minHeight: 40,
                maxHeight: 120,
                lineHeight: 1.4,
                paddingTop: 10,
                paddingBottom: 10,
              }}
              rows={1}
              value={question}
              disabled={busy}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  ask();
                }
              }}
              placeholder="Ask a question…"
              maxLength={2000}
              aria-label="Assistant message"
            />
            <button
              type="submit"
              className="btn btn--primary"
              disabled={busy || !question.trim()}
              aria-label={busy ? 'Asking' : 'Send'}
              style={{ padding: '8px 12px' }}
            >
              {busy ? <FaSpinner className="animate-spin" aria-hidden /> : <FaPaperPlane aria-hidden />}
            </button>
          </form>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? 'Close site assistant' : 'Open site assistant'}
        aria-expanded={open}
        title={`Ask ${SITE_NAME}`}
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#2563eb',
          color: '#fff',
          boxShadow: '0 8px 24px rgba(37, 99, 235, 0.35)',
          fontSize: 22,
        }}
      >
        {open ? <FaTimes /> : <FaComments />}
      </button>
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(ui, document.body);
}
