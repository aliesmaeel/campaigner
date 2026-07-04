import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { API_BASE as API } from '../config';
import { SITE_NAME } from '../constants/site';

export default function ContactUsModal({ open, onClose }) {
  const [form, setForm] = useState({ name: '', email: '', message: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!open) return undefined;
    setForm({ name: '', email: '', message: '' });
    setError('');
    setSent(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await axios.post(`${API}/contact-messages`, form);
      setSent(true);
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.message || 'Could not send your message. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div className="luxury-modal-overlay" style={{ zIndex: 10000 }} onClick={onClose}>
      <div
        className="luxury-modal"
        role="dialog"
        aria-labelledby="contact-us-title"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="luxury-modal-header">
          <h3 id="contact-us-title" className="luxury-modal-title">Contact us</h3>
        </div>

        {sent ? (
          <div className="luxury-modal-form">
            <p style={{ margin: '0 0 16px', fontSize: 15, lineHeight: 1.6, color: 'var(--text-primary, #0F172A)' }}>
              Thanks for reaching out. We&apos;ve received your message and will get back to you at{' '}
              <strong>{form.email}</strong> as soon as we can.
            </p>
            <div className="luxury-modal-actions">
              <button type="button" className="luxury-modal-submit" onClick={onClose}>Close</button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="luxury-modal-form">
            <p style={{ margin: '0 0 16px', fontSize: 14, lineHeight: 1.55, color: 'var(--text-muted, #64748b)' }}>
              Send a message to the {SITE_NAME} team. We typically reply within one business day.
            </p>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="contact-name">Name</label>
              <input
                id="contact-name"
                type="text"
                className="luxury-modal-input"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
                maxLength={120}
                disabled={saving}
                autoFocus
              />
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="contact-email">Email</label>
              <input
                id="contact-email"
                type="email"
                className="luxury-modal-input"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                required
                maxLength={255}
                disabled={saving}
              />
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="contact-message">Message</label>
              <textarea
                id="contact-message"
                className="luxury-modal-input"
                rows={5}
                value={form.message}
                onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
                required
                maxLength={5000}
                disabled={saving}
              />
            </div>
            {error && <p style={{ margin: 0, fontSize: 13, color: '#dc2626' }}>{error}</p>}
            <div className="luxury-modal-actions">
              <button type="button" className="luxury-modal-cancel" onClick={onClose} disabled={saving}>Cancel</button>
              <button type="submit" className="luxury-modal-submit" disabled={saving}>
                {saving ? 'Sending…' : 'Send message'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
