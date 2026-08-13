import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';
import { FaCheckCircle, FaCircle, FaTimes } from 'react-icons/fa';
import { API_BASE } from '../config';
import { getAuthToken } from '../utils/authToken';

/**
 * Persistent first-send path shown until complete or dismissed.
 */
export default function FirstSendChecklist({ enabled = true }) {
  const { workspaceId } = useParams();
  const [data, setData] = useState(null);
  const [dismissing, setDismissing] = useState(false);

  const load = useCallback(() => {
    const token = getAuthToken();
    if (!token || !enabled) return;
    const qs = workspaceId ? `?workspace_id=${workspaceId}` : '';
    axios
      .get(`${API_BASE}/onboarding/first-send${qs}`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .then((r) => setData(r.data))
      .catch(() => setData(null));
  }, [enabled, workspaceId]);

  useEffect(() => {
    load();
  }, [load]);

  // Refresh when user navigates between key setup pages
  useEffect(() => {
    const onFocus = () => load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const dismiss = async () => {
    const token = getAuthToken();
    if (!token || dismissing) return;
    setDismissing(true);
    try {
      const r = await axios.post(
        `${API_BASE}/onboarding/first-send/dismiss`,
        {},
        { headers: { Authorization: `Bearer ${token}` } },
      );
      setData(r.data);
    } catch {
      // ignore
    } finally {
      setDismissing(false);
    }
  };

  if (!enabled || !data?.visible || !data?.steps?.length) return null;

  const pct = data.total_count
    ? Math.round((data.completed_count / data.total_count) * 100)
    : 0;

  return (
    <div className="first-send-checklist" role="region" aria-label="Getting started checklist">
      <style>{css}</style>
      <div className="first-send-checklist__head">
        <div>
          <div className="first-send-checklist__title">Get to your first send</div>
          <div className="first-send-checklist__sub">
            {data.completed_count} of {data.total_count} done
          </div>
        </div>
        <button
          type="button"
          className="first-send-checklist__dismiss"
          onClick={dismiss}
          disabled={dismissing}
          title="Hide checklist"
          aria-label="Dismiss checklist"
        >
          <FaTimes />
        </button>
      </div>
      <div className="first-send-checklist__track" aria-hidden>
        <div className="first-send-checklist__fill" style={{ width: `${pct}%` }} />
      </div>
      <ol className="first-send-checklist__steps">
        {data.steps.map((step) => (
          <li key={step.id} className={step.done ? 'is-done' : ''}>
            <span className="first-send-checklist__icon" aria-hidden>
              {step.done ? <FaCheckCircle /> : <FaCircle />}
            </span>
            {step.done || !step.href ? (
              <span>{step.label}</span>
            ) : (
              <Link to={step.href}>{step.label}</Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

const css = `
.first-send-checklist {
  margin: 0 0 16px;
  padding: 14px 16px;
  border-radius: 12px;
  border: 1px solid var(--border, rgba(0,0,0,0.08));
  background: linear-gradient(135deg, rgba(37, 99, 235, 0.06), rgba(16, 185, 129, 0.05));
}
.first-send-checklist__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
}
.first-send-checklist__title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-primary);
}
.first-send-checklist__sub {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}
.first-send-checklist__dismiss {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  line-height: 1;
}
.first-send-checklist__dismiss:hover { color: var(--text-primary); }
.first-send-checklist__track {
  height: 4px;
  border-radius: 999px;
  background: rgba(0,0,0,0.08);
  overflow: hidden;
  margin-bottom: 12px;
}
.first-send-checklist__fill {
  height: 100%;
  background: #2563eb;
  transition: width 0.25s ease;
}
.first-send-checklist__steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.first-send-checklist__steps li {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
  color: var(--text-primary);
}
.first-send-checklist__steps li.is-done {
  color: var(--text-muted);
  text-decoration: line-through;
}
.first-send-checklist__steps a {
  color: #2563eb;
  font-weight: 600;
  text-decoration: none;
}
.first-send-checklist__steps a:hover { text-decoration: underline; }
.first-send-checklist__icon {
  display: inline-flex;
  color: #94a3b8;
  font-size: 12px;
}
.first-send-checklist__steps li.is-done .first-send-checklist__icon {
  color: #22c55e;
}
@media (min-width: 900px) {
  .first-send-checklist__steps {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
`;
