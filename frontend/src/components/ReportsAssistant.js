import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaComments, FaTimes, FaPaperPlane, FaSpinner, FaDownload, FaTrash } from 'react-icons/fa';
import { API_BASE } from '../config';
import { getAuthToken } from '../utils/authToken';
import { loadAssistantChat, saveAssistantChat, clearAssistantChat } from '../utils/assistantChatStore';

const EXAMPLES = [
  'What workspaces do I have?',
  'What is my current plan?',
  'When is my next payment?',
  'How do I create a campaign?',
];

function formatSummaryBlock(summary) {
  if (!summary || typeof summary !== 'object') return null;
  const rows = [
    ['Recipients', summary.recipients],
    ['Delivered', summary.delivered],
    ['Unique opens', summary.unique_opens],
    ['Open rate', summary.open_rate != null ? `${summary.open_rate}%` : null],
    ['Unique clicks', summary.unique_clicks],
    ['Click rate', summary.click_rate != null ? `${summary.click_rate}%` : null],
  ].filter(([, v]) => v != null);

  return (
    <div style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: 8,
      marginTop: 10,
      fontSize: 12,
    }}
    >
      {rows.map(([label, value]) => (
        <div key={label}>
          <div style={{ color: 'var(--text-muted)', fontSize: 10, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{label}</div>
          <div style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{typeof value === 'number' ? value.toLocaleString() : value}</div>
        </div>
      ))}
    </div>
  );
}

function formatLinks(links) {
  if (!Array.isArray(links) || links.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
      {links.filter((l) => l?.path && l?.label).map((l) => {
        const external = /^https?:\/\//i.test(l.path);
        if (external) {
          return (
            <a
              key={`${l.label}-${l.path}`}
              href={l.path}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn--secondary btn--sm"
              style={{ fontSize: 11, textDecoration: 'none' }}
            >
              {l.label}
            </a>
          );
        }
        return (
          <Link
            key={`${l.label}-${l.path}`}
            to={l.path}
            className="btn btn--secondary btn--sm"
            style={{ fontSize: 11, textDecoration: 'none' }}
          >
            {l.label}
          </Link>
        );
      })}
    </div>
  );
}

function formatHowtoSteps(howto) {
  if (!howto?.steps?.length) return null;
  return (
    <ol style={{ margin: '10px 0 0', paddingLeft: 18, fontSize: 12, lineHeight: 1.45 }}>
      {howto.steps.map((step, idx) => (
        <li key={step.title || idx} style={{ marginBottom: 8 }}>
          <div style={{ fontWeight: 600 }}>{step.title || `Step ${idx + 1}`}</div>
          {step.body ? <div style={{ color: 'var(--text-muted)', marginTop: 2 }}>{step.body}</div> : null}
          {step.path ? (
            <Link to={step.path} style={{ fontSize: 11, marginTop: 4, display: 'inline-block' }}>
              Open →
            </Link>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/**
 * Floating statistics assistant — bottom-right launcher + chat panel.
 * Conversation is persisted per workspace so it survives Layout remounts on navigation.
 */
export default function ReportsAssistant({ workspaceId, workspaceName, enabled, readOnlyDemo = false }) {
  const initial = loadAssistantChat(workspaceId);
  const [open, setOpen] = useState(initial.open);
  const [question, setQuestion] = useState(initial.question);
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState(initial.messages);
  const [exportJob, setExportJob] = useState(initial.exportJob);
  const [pendingCreate, setPendingCreate] = useState(initial.pendingCreate || null);
  const bottomRef = useRef(null);
  const pollRef = useRef(null);
  const inputRef = useRef(null);
  const hydratedWs = useRef(workspaceId);

  const headers = () => ({ Authorization: `Bearer ${getAuthToken()}` });

  // Persist chat across page navigations (Layout remounts every route).
  useEffect(() => {
    saveAssistantChat(workspaceId, { messages, open, exportJob, question, pendingCreate });
  }, [workspaceId, messages, open, exportJob, question, pendingCreate]);

  // Swap conversation when workspace changes (keep a separate thread per workspace).
  useEffect(() => {
    if (hydratedWs.current === workspaceId) return;
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    const saved = loadAssistantChat(workspaceId);
    setMessages(saved.messages);
    setOpen(saved.open);
    setExportJob(saved.exportJob);
    setQuestion(saved.question);
    setPendingCreate(saved.pendingCreate || null);
    setBusy(false);
    hydratedWs.current = workspaceId;
  }, [workspaceId]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [messages, exportJob, open]);

  useEffect(() => () => {
    if (pollRef.current) clearInterval(pollRef.current);
  }, []);

  const push = (role, content, meta = null) => {
    setMessages((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, role, content, meta }]);
  };

  const pollExport = (exportId) => {
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(async () => {
      try {
        const res = await axios.get(
          `${API_BASE}/workspaces/${workspaceId}/assistant/exports/${exportId}`,
          { headers: headers() },
        );
        setExportJob(res.data);
        if (res.data.status === 'completed' || res.data.status === 'failed') {
          clearInterval(pollRef.current);
          pollRef.current = null;
          if (res.data.status === 'completed') {
            push('assistant', `Export ready (${Number(res.data.total_rows || 0).toLocaleString()} rows).`, {
              exportId,
              download: true,
            });
          } else {
            push('assistant', res.data.error_message || 'Export failed.');
          }
        }
      } catch {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    }, 1500);
  };

  // Resume in-flight export polling after remount / navigation.
  useEffect(() => {
    if (!workspaceId || !exportJob?.id) return undefined;
    if (exportJob.status === 'completed' || exportJob.status === 'failed') return undefined;
    pollExport(exportJob.id);
    return () => {
      if (pollRef.current) {
        clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only re-bind when export id/status or workspace changes
  }, [workspaceId, exportJob?.id, exportJob?.status]);

  const downloadExport = async (exportId) => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/assistant/exports/${exportId}/download`,
        { headers: headers(), responseType: 'blob' },
      );
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `segment-export-${exportId}.csv`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (e) {
      push('assistant', e.response?.data?.message || 'Could not download export.');
    }
  };

  const ask = async (text) => {
    const q = (text ?? question).trim();
    if (!q || busy || !enabled || !workspaceId) return;
    setQuestion('');
    push('user', q);
    if (readOnlyDemo) {
      push(
        'assistant',
        'The workspace assistant isn’t available in demo mode.\n\nCreate a free account to ask about reports, segments, billing, and more.',
      );
      return;
    }
    setBusy(true);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/assistant/query`,
        { question: q },
        { headers: headers() },
      );
      const result = res.data?.result || {};
      push('assistant', result.answer || 'Done.', {
        intent: res.data.intent,
        summary: result.summary,
        sample: result.sample_emails,
        export: result.export,
        contact: result.contact,
        pending: result.pending,
        howto: result.howto,
        links: result.links,
        billing: result.billing,
        available_workspaces: result.available_workspaces || result.pending?.available_workspaces,
      });
      setPendingCreate(
        result.pending && ['create_contact', 'create_tag', 'attach_contact_tag'].includes(result.pending.type)
          ? result.pending
          : null,
      );
      if (result.export?.id) {
        setExportJob({ ...result.export, status: result.export.status || 'pending' });
        pollExport(result.export.id);
      }
    } catch (e) {
      const msg = e.response?.data?.message || 'Could not answer that.';
      const suggestion = e.response?.data?.suggestion;
      push('assistant', suggestion ? `${msg}\n\n${suggestion}` : msg);
    } finally {
      setBusy(false);
    }
  };

  const resetConversation = async () => {
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (!readOnlyDemo) {
      try {
        await axios.delete(`${API_BASE}/workspaces/${workspaceId}/assistant/pending`, { headers: headers() });
      } catch {
        /* ignore */
      }
    }
    clearAssistantChat(workspaceId, { keepOpen: true });
    setMessages([]);
    setExportJob(null);
    setPendingCreate(null);
    setQuestion('');
    setBusy(false);
  };

  if (!enabled || !workspaceId) return null;

  return (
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
          aria-label="Workspace assistant"
          style={{
            width: 'min(380px, calc(100vw - 32px))',
            height: 'min(520px, calc(100vh - 100px))',
            display: 'flex',
            flexDirection: 'column',
            background: 'var(--bg-dropdown, #ffffff)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border, var(--glass-border))',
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
              borderBottom: '1px solid var(--border, var(--glass-border))',
              background: 'var(--bg-dropdown, #ffffff)',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>Workspace assistant</div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                {readOnlyDemo
                  ? 'Demo preview · sign up to use the assistant'
                  : workspaceName
                    ? `Using “${workspaceName}” · billing, how-tos, reports`
                    : 'Uses this workspace · billing, how-tos, reports'}
              </div>
            </div>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={resetConversation}
                disabled={busy || (messages.length === 0 && !question && !exportJob && !pendingCreate)}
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
              background: 'var(--bg-dropdown, #ffffff)',
            }}
          >
            {messages.length === 0 ? (
              <>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.45 }}>
                  {readOnlyDemo
                    ? 'This is a preview of the workspace assistant. Sign up for a free account to ask questions about reports, segments, billing, and more.'
                    : 'Ask about your plan, next payment, how to do something, or reports. Enter sends, Shift+Enter adds a new line.'}
                </p>
                {!readOnlyDemo && (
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
                )}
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
                      ? 'color-mix(in srgb, var(--accent, #2563eb) 12%, var(--bg-dropdown, #ffffff))'
                      : 'color-mix(in srgb, var(--text-muted) 10%, var(--bg-dropdown, #ffffff))',
                    border: '1px solid var(--border, var(--glass-border))',
                    fontSize: 13,
                    lineHeight: 1.5,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {m.content}
                  {m.meta?.howto ? formatHowtoSteps(m.meta.howto) : null}
                  {m.meta?.summary ? formatSummaryBlock(m.meta.summary) : null}
                  {m.meta?.sample?.length ? (
                    <div style={{ marginTop: 8, fontSize: 12, color: 'var(--text-muted)' }}>
                      Sample: {m.meta.sample.join(', ')}
                    </div>
                  ) : null}
                  {formatLinks(m.meta?.links)}
                  {Array.isArray(m.meta?.available_workspaces) && m.meta.available_workspaces.length > 0 ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                      {m.meta.available_workspaces.map((ws) => (
                        <button
                          key={ws.id}
                          type="button"
                          className="btn btn--secondary btn--sm"
                          disabled={busy}
                          onClick={() => ask(ws.is_current ? 'this workspace' : (ws.name || String(ws.id)))}
                          style={{ fontSize: 11 }}
                        >
                          {ws.name || `#${ws.id}`}{ws.is_current ? ' (current)' : ''}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {m.meta?.download && m.meta?.exportId ? (
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => downloadExport(m.meta.exportId)}
                      >
                        <FaDownload style={{ marginRight: 6 }} /> Download CSV
                      </button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
            <div ref={bottomRef} />
          </div>

          {pendingCreate ? (
            <div style={{
              padding: '6px 12px',
              fontSize: 12,
              color: 'var(--text-muted)',
              borderTop: '1px solid var(--border, var(--glass-border))',
            }}
            >
              {pendingCreate.type === 'create_tag'
                ? 'Creating a tag — reply with the name (or type “cancel”).'
                : pendingCreate.type === 'attach_contact_tag'
                  ? 'Tagging a contact — reply with the missing details (or type “cancel”).'
                  : pendingCreate.awaiting === 'workspace'
                    ? 'Creating a contact — pick a workspace above, or type its name (or “cancel”).'
                    : 'Creating a contact — reply with the missing details (or type “cancel”).'}
            </div>
          ) : null}

          {exportJob && exportJob.status !== 'completed' && exportJob.status !== 'failed' ? (
            <div style={{
              padding: '6px 12px',
              fontSize: 12,
              color: 'var(--text-muted)',
              borderTop: '1px solid var(--border, var(--glass-border))',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
            >
              <FaSpinner className="animate-spin" aria-hidden />
              Export {exportJob.status}
              {exportJob.total_rows
                ? ` — ${Number(exportJob.processed_rows || 0).toLocaleString()} / ${Number(exportJob.total_rows).toLocaleString()}`
                : '…'}
            </div>
          ) : null}

          <form
            style={{
              display: 'flex',
              gap: 8,
              padding: 12,
              borderTop: '1px solid var(--border, var(--glass-border))',
              background: 'var(--bg-dropdown, #ffffff)',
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
              placeholder={
                pendingCreate?.awaiting === 'workspace'
                  ? 'Which workspace?'
                  : pendingCreate
                    ? 'Add the missing contact details…'
                    : 'Ask a question…'
              }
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
        aria-label={open ? 'Close report assistant' : 'Open report assistant'}
        aria-expanded={open}
        title="Report assistant"
        style={{
          width: 56,
          height: 56,
          borderRadius: '50%',
          border: 'none',
          cursor: 'pointer',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--accent, #2563eb)',
          color: '#fff',
          boxShadow: '0 8px 24px rgba(37, 99, 235, 0.35)',
          fontSize: 22,
        }}
      >
        {open ? <FaTimes /> : <FaComments />}
      </button>
    </div>
  );
}
