import React, { useState, useEffect, useRef } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import { FaCreditCard, FaEye, FaEyeSlash } from 'react-icons/fa';
import Layout from '../components/Layout';



export default function Profile() {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ name: '', email: '' });
  const [pwForm, setPwForm] = useState({ current_password: '', password: '', password_confirmation: '' });
  const [saving, setSaving] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [msg, setMsg] = useState(null);
  const [pwMsg, setPwMsg] = useState(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMsg, setAvatarMsg] = useState(null);
  const fileRef = useRef(null);

  // Other views (the header) cache the user; tell them it changed.
  const publishUser = (next) => {
    setUser(next);
    window.dispatchEvent(new CustomEvent('userchange', { detail: next }));
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setAvatarMsg({ type: 'error', text: 'Please choose an image under 2 MB.' });
      return;
    }
    setAvatarBusy(true);
    setAvatarMsg(null);
    try {
      const data = new FormData();
      data.append('avatar', file);
      const res = await axios.post(`${API}/auth/avatar`, data, { headers: headers() });
      publishUser(res.data);
      setAvatarMsg({ type: 'success', text: 'Photo updated.' });
    } catch (err) {
      setAvatarMsg({ type: 'error', text: err.response?.data?.message || 'Could not upload the photo.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const removeAvatar = async () => {
    setAvatarBusy(true);
    setAvatarMsg(null);
    try {
      const res = await axios.delete(`${API}/auth/avatar`, { headers: headers() });
      publishUser(res.data);
    } catch (err) {
      setAvatarMsg({ type: 'error', text: err.response?.data?.message || 'Could not remove the photo.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const token = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    axios.get(`${API}/auth/me`, { headers: headers() })
      .then(r => {
        const u = r.data.user ?? r.data;
        setUser(u);
        setForm({ name: u.name, email: u.email });
      })
      .catch(() => {});
  }, []);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await axios.put(`${API}/auth/profile`, form, { headers: headers() });
      setUser(res.data);
      setMsg({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err) {
      setMsg({ type: 'error', text: err.response?.data?.message || 'Failed to update profile.' });
    } finally { setSaving(false); }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setPwSaving(true);
    setPwMsg(null);
    try {
      await axios.post(`${API}/auth/change-password`, pwForm, { headers: headers() });
      setPwMsg({ type: 'success', text: 'Password changed successfully.' });
      setPwForm({ current_password: '', password: '', password_confirmation: '' });
      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);
    } catch (err) {
      setPwMsg({ type: 'error', text: err.response?.data?.message || 'Failed to change password.' });
    } finally { setPwSaving(false); }
  };

  return (
    <Layout title="Profile">
      <div style={{ maxWidth: 560, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 32 }}>

        {/* Avatar + name hero */}
        <div className="camp-card" style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          {user?.avatar_url ? (
            <img
              src={user.avatar_url}
              alt=""
              style={{ width: 64, height: 64, borderRadius: '50%', flexShrink: 0, objectFit: 'cover' }}
            />
          ) : (
            <div style={{
              width: 64, height: 64, borderRadius: '50%', flexShrink: 0,
              background: 'linear-gradient(135deg,#ffd700,#ffed4e)',
              color: '#0f0f23', fontSize: 26, fontWeight: 700,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              {user?.name?.[0]?.toUpperCase() || 'U'}
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text-primary)' }}>{user?.name || '—'}</div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginTop: 4 }}>{user?.email || '—'}</div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                style={{ display: 'none' }}
                onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = ''; }}
              />
              <button type="button" className="btn btn--secondary btn--sm" onClick={() => fileRef.current?.click()} disabled={avatarBusy}>
                {avatarBusy ? 'Uploading…' : user?.avatar_url ? 'Change photo' : 'Add photo'}
              </button>
              {user?.avatar_url && (
                <button type="button" className="btn btn--ghost btn--sm" onClick={removeAvatar} disabled={avatarBusy}>Remove</button>
              )}
              {avatarMsg && (
                <span style={{ fontSize: 12, color: avatarMsg.type === 'success' ? '#22c55e' : '#ef4444' }}>{avatarMsg.text}</span>
              )}
            </div>
          </div>
        </div>

        {/* Edit profile */}
        <div className="camp-card">
          <h3 className="camp-card__title">Edit Profile</h3>
          <form onSubmit={saveProfile} className="d-flex flex-column gap-3">
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">Name</label>
              <input className="luxury-modal-input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required />
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">Email</label>
              <input type="email" className="luxury-modal-input" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} required />
            </div>
            {msg && (
              <div style={{ marginBottom: 12, fontSize: 13, color: msg.type === 'success' ? '#22c55e' : '#ef4444' }}>{msg.text}</div>
            )}
            <div className="d-flex justify-content-end pt-2">
              <button className="btn btn--primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>

        {/* Billing pointer */}
        <div className="camp-card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <h3 className="camp-card__title" style={{ marginBottom: 4 }}>Billing & Subscription</h3>
            <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>
              Manage your plan, payment method, and usage on the billing page.
            </div>
          </div>
          <Link to="/billing/plans" className="btn btn--primary btn--sm" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <FaCreditCard /> Manage billing
          </Link>
        </div>

        {/* Change password */}
        <div className="camp-card">
          <h3 className="camp-card__title">Change Password</h3>
          <form onSubmit={changePassword} className="d-flex flex-column gap-3">
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="profile-current-password">Current Password</label>
              <div className="luxury-input-wrapper">
                <input
                  id="profile-current-password"
                  type={showCurrentPassword ? 'text' : 'password'}
                  className="luxury-modal-input"
                  value={pwForm.current_password}
                  onChange={e => setPwForm({ ...pwForm, current_password: e.target.value })}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                  className="luxury-password-toggle"
                  aria-label={showCurrentPassword ? 'Hide current password' : 'Show current password'}
                >
                  {showCurrentPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="profile-new-password">New Password</label>
              <div className="luxury-input-wrapper">
                <input
                  id="profile-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  className="luxury-modal-input"
                  value={pwForm.password}
                  onChange={e => setPwForm({ ...pwForm, password: e.target.value })}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="luxury-password-toggle"
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                >
                  {showNewPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>
            <div className="luxury-modal-field">
              <label className="luxury-modal-label" htmlFor="profile-confirm-password">Confirm New Password</label>
              <div className="luxury-input-wrapper">
                <input
                  id="profile-confirm-password"
                  type={showConfirmPassword ? 'text' : 'password'}
                  className="luxury-modal-input"
                  value={pwForm.password_confirmation}
                  onChange={e => setPwForm({ ...pwForm, password_confirmation: e.target.value })}
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="luxury-password-toggle"
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>
            {pwMsg && (
              <div style={{ marginBottom: 12, fontSize: 13, color: pwMsg.type === 'success' ? '#22c55e' : '#ef4444' }}>{pwMsg.text}</div>
            )}
            <div className="d-flex justify-content-end pt-2">
              <button className="btn btn--primary" type="submit" disabled={pwSaving}>
                {pwSaving ? 'Saving…' : 'Change Password'}
              </button>
            </div>
          </form>
        </div>

      </div>
    </Layout>
  );
}
