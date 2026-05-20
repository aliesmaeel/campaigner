import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { FaEye, FaEyeSlash, FaGoogle } from 'react-icons/fa';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

const Login = () => {
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Crimson+Text:ital,wght@0,400;0,600;1,400&family=Playfair+Display:wght@400;700&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => { document.head.removeChild(link); };
  }, []);

  useEffect(() => {
    if (params.get('verified') === '1') setInfo('Email verified — please sign in.');
    else if (params.get('verified') === 'invalid') setError('Verification link is invalid or expired.');
    else if (params.get('reset') === '1') setInfo('Password reset — please sign in with your new password.');
    else if (params.get('google') === 'failed') setError('Google sign-in failed. Please try again.');
  }, [params]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setNeedsVerify(false);
    try {
      const response = await axios.post(`${API}/auth/login`, { email, password });
      localStorage.setItem('token', response.data.token);
      window.location.href = '/workspaces';
    } catch (err) {
      if (err?.response?.status === 403 && err.response.data?.needs_verification) {
        setError('Email not verified. Check your inbox.');
        setNeedsVerify(true);
      } else {
        setError('Invalid credentials');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogle = async () => {
    try {
      const res = await axios.get(`${API}/auth/google/redirect`);
      window.location.href = res.data.url;
    } catch {
      setError('Could not start Google sign-in.');
    }
  };

  const resendVerification = async () => {
    try {
      await axios.post(`${API}/auth/email/resend`, { email });
      setInfo('Verification email re-sent. Check your inbox.');
    } catch {
      setError('Could not resend verification email.');
    }
  };

  return (
    <div className="luxury-login">
      <div className="luxury-container">
        <div className="luxury-card">
          <div className="luxury-header">
            <h1 className="luxury-title">Welcome Back</h1>
            <p className="luxury-subtitle">Enter your credentials to access your workspace</p>
          </div>

          <form onSubmit={handleSubmit} className="luxury-form">
            {error && <div className="luxury-error"><span>{error}</span></div>}
            {info && (
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#059669', fontSize: 14, marginBottom: 12 }}>
                {info}
              </div>
            )}
            {needsVerify && (
              <button type="button" onClick={resendVerification}
                style={{ background: 'transparent', border: '1px solid rgba(37,99,235,0.3)', color: '#2563EB', padding: 10, borderRadius: 10, fontSize: 13, fontWeight: 600, marginBottom: 12, cursor: 'pointer' }}>
                Resend verification email
              </button>
            )}

            <div className="luxury-field">
              <label className="luxury-label">Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="luxury-input" placeholder="your@email.com" required />
            </div>

            <div className="luxury-field">
              <label className="luxury-label">Password</label>
              <div className="luxury-input-wrapper">
                <input type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="luxury-input" placeholder="••••••••" required />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="luxury-password-toggle">
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
              <div style={{ textAlign: 'right', marginTop: 6 }}>
                <Link to="/forgot-password" className="luxury-link" style={{ fontSize: 13 }}>Forgot password?</Link>
              </div>
            </div>

            <button type="submit" className="luxury-button" disabled={isLoading}>
              {isLoading ? <div className="luxury-spinner" /> : 'Sign In'}
            </button>

            <div style={dividerStyle}><span style={dividerSpan}>or</span></div>

            <button type="button" onClick={handleGoogle} style={googleBtn}>
              <FaGoogle /> Sign in with Google
            </button>
          </form>

          <div className="luxury-footer">
            <p>
              Don't have an account?{' '}
              <Link to="/signup" className="luxury-link">Create one</Link>
            </p>
            <p style={{ marginTop: 8 }}>
              <Link to="/" className="luxury-link" style={{ fontSize: 13 }}>← Back to home</Link>
            </p>
          </div>
        </div>

        <div className="luxury-decoration">
          <div className="luxury-shape luxury-shape-1"></div>
          <div className="luxury-shape luxury-shape-2"></div>
          <div className="luxury-shape luxury-shape-3"></div>
        </div>
      </div>
    </div>
  );
};

const dividerStyle = { display: 'flex', alignItems: 'center', textAlign: 'center', margin: '20px 0 12px', color: '#94a3b8', fontSize: 12 };
const dividerSpan = { padding: '0 12px', background: 'transparent' };
const googleBtn = {
  width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10,
  background: '#fff', color: '#0F172A', padding: '12px', border: '1px solid rgba(15,23,42,0.12)',
  borderRadius: 10, fontWeight: 600, cursor: 'pointer'
};

export default Login;
