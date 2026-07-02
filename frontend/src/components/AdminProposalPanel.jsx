import React, { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { FaExternalLinkAlt, FaEye, FaSync } from 'react-icons/fa';
import ProposalRichTextEditor from './ProposalRichTextEditor';

const STORAGE_KEY = 'swiftcampaign_proposal_draft';

const DEFAULT_FORM = {
  client_company_name: '',
  proposal_date: '',
  account_executive_name: '',
  custom_enterprise_terms: '',
};

function todayLabel() {
  return new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FORM, proposal_date: todayLabel() };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_FORM, proposal_date: todayLabel(), ...parsed };
  } catch {
    return { ...DEFAULT_FORM, proposal_date: todayLabel() };
  }
}

const AdminProposalPanel = () => {
  const [form, setForm] = useState(loadDraft);
  const [previewUrl, setPreviewUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const previewUrlRef = useRef('');

  const auth = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });

  useEffect(() => {
    axios.get(`${API}/auth/me`, auth())
      .then((r) => {
        const name = r.data?.name?.trim();
        if (!name) return;
        setForm((prev) => (
          prev.account_executive_name ? prev : { ...prev, account_executive_name: name }
        ));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(form));
  }, [form]);

  useEffect(() => () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
  }, []);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const fetchPreviewHtml = useCallback(async () => {
    const response = await axios.post(`${API}/admin/proposal/preview`, form, {
      ...auth(),
      responseType: 'text',
    });
    return response.data;
  }, [form]);

  const applyPreviewBlob = (html) => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    previewUrlRef.current = url;
    setPreviewUrl(url);
  };

  const loadPreview = async () => {
    setLoading(true);
    setError('');
    try {
      const html = await fetchPreviewHtml();
      applyPreviewBlob(html);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load proposal preview');
    } finally {
      setLoading(false);
    }
  };

  const openInNewTab = async () => {
    setLoading(true);
    setError('');
    try {
      const html = await fetchPreviewHtml();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to open proposal');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-proposal">
      <div className="data-surface" style={{ padding: 20, marginBottom: 16 }}>
        <h3 style={{ margin: '0 0 8px', fontFamily: "'Poppins', sans-serif" }}>Enterprise proposal</h3>
        <p style={{ margin: '0 0 20px', color: 'var(--text-muted)', fontSize: 14 }}>
          Fill in client details below, then preview or open the full HTML proposal. Values are saved in this browser until you clear them.
        </p>

        <div className="admin-proposal__form">
          <label className="field">
            <span className="field__label">Client company name</span>
            <input
              className="input"
              type="text"
              value={form.client_company_name}
              onChange={(e) => setField('client_company_name', e.target.value)}
              placeholder="Acme Corporation"
            />
          </label>

          <label className="field">
            <span className="field__label">Proposal date</span>
            <input
              className="input"
              type="text"
              value={form.proposal_date}
              onChange={(e) => setField('proposal_date', e.target.value)}
              placeholder={todayLabel()}
            />
          </label>

          <label className="field">
            <span className="field__label">Account executive</span>
            <input
              className="input"
              type="text"
              value={form.account_executive_name}
              onChange={(e) => setField('account_executive_name', e.target.value)}
              placeholder="Your name"
            />
          </label>

          <div className="admin-proposal__terms">
            <span className="field__label">Custom enterprise terms</span>
            <span className="admin-proposal__terms-hint">
              Rich text shown in the Enterprise section of the proposal. Use lists and links as needed.
            </span>
            <ProposalRichTextEditor
              value={form.custom_enterprise_terms}
              onChange={(html) => setField('custom_enterprise_terms', html)}
              placeholder={'Annual contract with 500k emails/month\nDedicated onboarding and priority support\nCustom SLA and volume pricing'}
            />
            <div className="admin-proposal__terms-actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setField('custom_enterprise_terms', '')}
                disabled={loading || !form.custom_enterprise_terms}
              >
                Clear terms
              </button>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
          <button type="button" className="btn btn--primary btn--sm" onClick={loadPreview} disabled={loading}>
            <FaEye /> {loading ? 'Loading…' : 'Preview HTML'}
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={openInNewTab} disabled={loading}>
            <FaExternalLinkAlt /> Open in new tab
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={() => setForm({ ...DEFAULT_FORM, proposal_date: todayLabel() })}
            disabled={loading}
          >
            <FaSync /> Reset fields
          </button>
        </div>

        {error && (
          <p style={{ color: 'var(--danger)', marginTop: 12, marginBottom: 0, fontSize: 14 }}>{error}</p>
        )}
      </div>

      {previewUrl && (
        <div className="data-surface admin-proposal__preview-wrap">
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', fontSize: 13, fontWeight: 600 }}>
            Live preview
          </div>
          <iframe
            title="Enterprise proposal preview"
            src={previewUrl}
            className="admin-proposal__iframe"
            sandbox="allow-same-origin"
          />
        </div>
      )}

      <style>{`
        .admin-proposal__form {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 16px;
        }
        .admin-proposal__terms {
          grid-column: 1 / -1;
          padding: 16px;
          border: 1px dashed rgba(251, 191, 36, 0.35);
          background: rgba(251, 191, 36, 0.04);
          border-radius: 12px;
        }
        .admin-proposal__terms-hint {
          display: block;
          font-size: 12px;
          color: var(--text-muted);
          margin: 4px 0 10px;
        }
        .admin-proposal__terms-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 10px;
        }
        .admin-proposal__preview-wrap {
          overflow: hidden;
        }
        .admin-proposal__iframe {
          width: 100%;
          height: min(80vh, 900px);
          border: none;
          display: block;
          background: #0f172a;
        }
        @media (max-width: 768px) {
          .admin-proposal__form {
            grid-template-columns: 1fr;
          }
        }
      `}</style>
    </div>
  );
};

export default AdminProposalPanel;
