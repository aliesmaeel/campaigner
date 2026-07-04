import React, { useEffect, useState } from 'react';
import { FaEnvelope, FaEnvelopeOpen, FaTrash } from 'react-icons/fa';

const thStyle = { textAlign: 'left', padding: '10px 14px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 700, color: 'var(--text-muted)' };
const tdStyle = { padding: '12px 14px', fontSize: 14, color: 'var(--text-primary)' };

function ContactMessageDetailModal({ row, onClose, onDelete, onToggleRead, togglingId, deletingId }) {
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  if (!row) return null;

  const isRead = row.is_read ?? !!row.read_at;

  return (
    <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={onClose}>
      <div
        className="luxury-modal luxury-modal--wide"
        style={{ maxWidth: 640 }}
        role="dialog"
        aria-labelledby="contact-detail-title"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="luxury-modal-header">
          <div>
            <h3 id="contact-detail-title" className="luxury-modal-title">Contact message</h3>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--text-muted)' }}>
              {row.created_at ? new Date(row.created_at).toLocaleString() : '—'}
            </p>
          </div>
        </div>

        <div className="luxury-modal-form" style={{ paddingTop: 0 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 16 }}>
            <div>
              <div style={labelStyle}>Name</div>
              <div style={valueStyle}>{row.name}</div>
            </div>
            <div>
              <div style={labelStyle}>Status</div>
              <span className={`contact-msg-badge contact-msg-badge--${isRead ? 'read' : 'unread'}`}>
                {isRead ? 'Read' : 'Unread'}
              </span>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={labelStyle}>Email</div>
            <a href={`mailto:${row.email}`} style={{ ...valueStyle, color: 'var(--accent)' }}>
              {row.email}
            </a>
          </div>

          <div style={{ marginBottom: 16 }}>
            <div style={labelStyle}>Message</div>
            <div className="contact-msg-detail-body">
              {row.message}
            </div>
          </div>

          {row.ip_address && (
            <div style={{ marginBottom: 16 }}>
              <div style={labelStyle}>IP address</div>
              <div style={valueStyle}>{row.ip_address}</div>
            </div>
          )}

          <div className="luxury-modal-actions">
            <button type="button" className="luxury-modal-cancel" onClick={onClose}>Close</button>
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => onToggleRead(row)}
              disabled={togglingId === row.id}
            >
              {togglingId === row.id
                ? 'Updating…'
                : isRead
                  ? <><FaEnvelope /> Mark unread</>
                  : <><FaEnvelopeOpen /> Mark read</>}
            </button>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => onDelete(row)}
              disabled={deletingId === row.id}
            >
              <FaTrash /> {deletingId === row.id ? 'Deleting…' : 'Delete'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const labelStyle = {
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  fontWeight: 700,
  color: 'var(--text-muted)',
  marginBottom: 6,
};

const valueStyle = {
  fontSize: 14,
  color: 'var(--text-primary)',
};

export default function AdminContactMessagesPanel({
  rows,
  loading,
  onMarkRead,
  onToggleRead,
  onDelete,
  togglingId,
  deletingId,
}) {
  const [selected, setSelected] = useState(null);

  const openRow = (row) => {
    setSelected(row);
    if (!(row.is_read ?? row.read_at)) onMarkRead(row);
  };

  const handleDelete = async (row) => {
    await onDelete(row);
    setSelected(null);
  };

  if (loading && rows.length === 0) {
    return <div className="data-surface" style={{ padding: 24 }}>Loading…</div>;
  }

  if (!rows || rows.length === 0) {
    return (
      <div className="empty-state">
        <FaEnvelope className="empty-state__icon" />
        <h3 className="empty-state__title">No contact messages yet</h3>
        <p style={{ color: 'var(--text-muted)', fontSize: 14 }}>
          Messages sent from the website footer will appear here.
        </p>
      </div>
    );
  }

  const unreadCount = rows.filter((r) => !(r.is_read ?? r.read_at)).length;

  return (
    <>
      {unreadCount > 0 && (
        <div className="data-surface" style={{
          padding: '12px 16px', marginBottom: 12,
          background: 'rgba(37, 99, 235, 0.06)', border: '1px solid rgba(37, 99, 235, 0.25)',
          fontSize: 13, color: 'var(--text-primary)',
        }}>
          {unreadCount} unread message{unreadCount === 1 ? '' : 's'} from the public contact form.
        </div>
      )}
      <div className="data-surface" style={{ overflowX: 'auto' }}>
        <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thStyle}>From</th>
              <th style={thStyle}>Email</th>
              <th style={thStyle}>Message</th>
              <th style={thStyle}>Read</th>
              <th style={thStyle}>When</th>
              <th style={{ ...thStyle, textAlign: 'right' }}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const isRead = r.is_read ?? !!r.read_at;
              const preview = r.message?.length > 80 ? `${r.message.slice(0, 80)}…` : r.message;
              return (
                <tr
                  key={r.id}
                  onClick={() => openRow(r)}
                  style={{
                    borderTop: '1px solid var(--glass-border)',
                    background: isRead ? undefined : 'rgba(37, 99, 235, 0.04)',
                    cursor: 'pointer',
                  }}
                >
                  <td style={{ ...tdStyle, fontWeight: isRead ? 400 : 600 }}>
                    {!isRead && <span style={{ color: '#2563EB', marginRight: 6 }}>●</span>}
                    {r.name}
                  </td>
                  <td style={tdStyle} onClick={(e) => e.stopPropagation()}>
                    <a href={`mailto:${r.email}`} style={{ color: 'var(--accent, #2563EB)' }}>{r.email}</a>
                  </td>
                  <td style={{ ...tdStyle, maxWidth: 320, color: 'var(--text-muted)' }}>{preview}</td>
                  <td style={tdStyle}>
                    <span className={`contact-msg-badge contact-msg-badge--${isRead ? 'read' : 'unread'}`}>
                      {isRead ? 'Read' : 'Unread'}
                    </span>
                  </td>
                  <td style={tdStyle}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                  <td style={{ ...tdStyle, textAlign: 'right' }} onClick={(e) => e.stopPropagation()}>
                    <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end' }}>
                      <button
                        className="btn btn--secondary btn--sm"
                        title={isRead ? 'Mark as unread' : 'Mark as read'}
                        onClick={() => onToggleRead(r)}
                        disabled={togglingId === r.id}
                      >
                        {togglingId === r.id ? '…' : isRead ? <FaEnvelope /> : <FaEnvelopeOpen />}
                      </button>
                      <button
                        className="btn btn--danger btn--sm"
                        onClick={() => onDelete(r)}
                        disabled={deletingId === r.id}
                      >
                        <FaTrash /> {deletingId === r.id ? 'Deleting…' : 'Delete'}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selected && (
        <ContactMessageDetailModal
          row={rows.find((r) => r.id === selected.id) || selected}
          onClose={() => setSelected(null)}
          onDelete={handleDelete}
          onToggleRead={onToggleRead}
          togglingId={togglingId}
          deletingId={deletingId}
        />
      )}
    </>
  );
}
