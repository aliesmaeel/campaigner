import React, { useState, useEffect } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';

const SES_SUB_TYPE = 'SesAccountSuppressionList';

const REASONS = [
  { id: 'hard_bounce', label: 'Hard bounce', color: '#dc2626' },
  { id: 'complaint', label: 'Complaint', color: '#7c3aed' },
  { id: 'manual', label: 'Manual', color: '#6b7280' },
  { id: 'soft_bounce', label: 'Soft-bounce cool-down', color: '#d97706' },
];

const REASON_BY_ID = Object.fromEntries(REASONS.map((r) => [r.id, r]));

const PER_PAGE = 50;

function formatWhen(value) {
  return value ? new Date(value).toLocaleString() : '—';
}

function isExpired(row) {
  return !!row.expires_at && new Date(row.expires_at) <= new Date();
}

export default function AdminSuppressionsPanel({ auth }) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [reason, setReason] = useState('');
  const [source, setSource] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    const params = { page, per_page: PER_PAGE };
    if (debouncedSearch) params.search = debouncedSearch;
    if (reason) params.reason = reason;
    if (source) params.source = source;
    axios.get(`${API}/admin/deliverability/suppressions`, { ...auth(), params })
      .then((r) => { if (!cancelled) setData(r.data); })
      .catch((err) => {
        if (!cancelled) setError(err.response?.data?.message || 'Failed to load suppressed emails');
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [auth, page, debouncedSearch, reason, source]);

  const rows = data?.data || [];
  const summary = data?.summary;
  const lastPage = data?.last_page || 1;

  const summaryCards = summary ? [
    { label: 'Total suppressed', value: summary.total },
    ...REASONS.map((r) => ({ label: r.label, value: summary.by_reason?.[r.id] || 0, color: r.color })),
    { label: 'Imported from SES', value: summary.from_ses },
  ] : [];

  return (
    <div className="camp-card-full" style={{ marginBottom: 20 }}>
      <h3 style={{ margin: '0 0 4px', fontSize: 15, fontWeight: 600 }}>Suppressed emails</h3>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-muted)' }}>
        Addresses campaigns will skip. Hard bounces, complaints and manual entries are permanent;
        soft-bounce cool-downs lift when they expire.
      </p>

      {summaryCards.length > 0 && (
        <div className="campaign-stats-row" style={{ marginBottom: 16 }}>
          {summaryCards.map((card) => (
            <div key={card.label} className="campaign-stat-card">
              <div className="campaign-stat-card__value" style={card.color ? { color: card.color } : undefined}>
                {card.value.toLocaleString()}
              </div>
              <div className="campaign-stat-card__label">{card.label}</div>
            </div>
          ))}
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <input
          type="search"
          className="camp-input"
          style={{ width: 'auto', minWidth: 220, fontSize: 12 }}
          placeholder="Search email…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search suppressed emails"
        />
        <select
          className="camp-input"
          style={{ width: 'auto', fontSize: 12 }}
          value={reason}
          onChange={(e) => { setReason(e.target.value); setPage(1); }}
          aria-label="Filter by reason"
        >
          <option value="">Reason: All</option>
          {REASONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <select
          className="camp-input"
          style={{ width: 'auto', fontSize: 12 }}
          value={source}
          onChange={(e) => { setSource(e.target.value); setPage(1); }}
          aria-label="Filter by source"
        >
          <option value="">Source: All</option>
          <option value="app">App (webhook / admin)</option>
          <option value="ses">SES account list</option>
        </select>
        {data && (
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {data.total === 0 ? 'No matches' : `Showing ${data.from}–${data.to} of ${data.total.toLocaleString()}`}
          </span>
        )}
      </div>

      {error && (
        <div className="camp-alert camp-alert--error" style={{ marginBottom: 8, fontSize: 12 }}>{error}</div>
      )}

      <div style={{ overflowX: 'auto', opacity: loading ? 0.6 : 1 }}>
        <table className="admin-table admin-table--stack" style={{ fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Email</th>
              <th style={{ textAlign: 'left' }}>Reason</th>
              <th style={{ textAlign: 'left' }}>Source</th>
              <th style={{ textAlign: 'left' }}>Subtype</th>
              <th style={{ textAlign: 'left' }}>Diagnostic</th>
              <th style={{ textAlign: 'left' }}>First seen</th>
              <th style={{ textAlign: 'left' }}>Last seen</th>
              <th style={{ textAlign: 'left' }}>Expires</th>
            </tr>
          </thead>
          <tbody>
            {!loading && rows.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ color: 'var(--text-muted)', padding: '12px 8px' }}>
                  No suppressed emails match the selected filters.
                </td>
              </tr>
            ) : rows.map((row) => {
              const reasonMeta = REASON_BY_ID[row.reason];
              const fromSes = row.sub_type === SES_SUB_TYPE;
              return (
                <tr key={row.id}>
                  <td data-label="Email" style={{ fontFamily: 'monospace' }}>{row.email}</td>
                  <td data-label="Reason" style={{ color: reasonMeta?.color, fontWeight: 600 }}>
                    {reasonMeta?.label || row.reason}
                  </td>
                  <td data-label="Source">{fromSes ? 'SES account list' : 'App'}</td>
                  <td data-label="Subtype">{fromSes ? '—' : (row.sub_type || '—')}</td>
                  <td
                    data-label="Diagnostic"
                    title={row.diagnostic || ''}
                    style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                  >
                    {row.diagnostic || '—'}
                  </td>
                  <td data-label="First seen">{formatWhen(row.first_seen_at)}</td>
                  <td data-label="Last seen">{formatWhen(row.last_seen_at)}</td>
                  <td data-label="Expires">
                    {row.expires_at ? (
                      <span style={isExpired(row) ? { color: 'var(--text-muted)' } : undefined}>
                        {formatWhen(row.expires_at)}{isExpired(row) ? ' (expired)' : ''}
                      </span>
                    ) : 'Never'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {lastPage > 1 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', marginTop: 12 }}>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading || page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            ‹ Prev
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Page {page} of {lastPage}</span>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading || page >= lastPage}
            onClick={() => setPage((p) => p + 1)}
          >
            Next ›
          </button>
        </div>
      )}
    </div>
  );
}
