import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { FaEye, FaEyeSlash, FaGoogle } from 'react-icons/fa';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

const Signup = () => {
  const [params] = useSearchParams();
  useEffect(() => {
    const plan = params.get('plan');
    if (plan) localStorage.setItem('pending_plan', plan);
  }, [params]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const link = document.createElement('link');
    link.href = 'https://fonts.googleapis.com/css2?family=Crimson+Text:ital,wght@0,400;0,600;1,400&family=Playfair+Display:wght@400;700&display=swap';
    link.rel = 'stylesheet';
    document.head.appendChild(link);
    return () => { document.head.removeChild(link); };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setSuccess('');
    try {
      await axios.post(`${API}/auth/signup`, {
        name,
        email,
        password,
        password_confirmation: passwordConfirmation,
      });
      setSuccess(`Account created. We've sent a verification link to ${email}. Please confirm before signing in.`);
    } catch (err) {
      const msg = err?.response?.data?.message || 'Signup failed';
      setError(msg);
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

  return (
    <div className="luxury-login">
      <div className="luxury-container">
        <div className="luxury-card">
          <div className="luxury-header">
            <h1 className="luxury-title">Join Us</h1>
            <p className="luxury-subtitle">Create your account to get started</p>
          </div>

          <form onSubmit={handleSubmit} className="luxury-form">
            {error && <div className="luxury-error"><span>{error}</span></div>}
            {success && (
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#059669', fontSize: 14, marginBottom: 12 }}>
                {success}{' '}
                <Link to="/login" className="luxury-link">Go to sign in</Link>
              </div>
            )}

            <button type="button" onClick={handleGoogle} style={googleBtn}>
              <FaGoogle /> Continue with Google
            </button>

            <div style={dividerStyle}><span>or use your email</span></div>

            <div className="luxury-field">
              <label className="luxury-label">Full Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} className="luxury-input" placeholder="John Doe" required />
            </div>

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
            </div>

            <div className="luxury-field">
              <label className="luxury-label">Confirm Password</label>
              <div className="luxury-input-wrapper">
                <input type={showConfirmPassword ? 'text' : 'password'} value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} className="luxury-input" placeholder="••••••••" required />
                <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="luxury-password-toggle">
                  {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>

            <button type="submit" className="luxury-button" disabled={isLoading}>
              {isLoading ? <div className="luxury-spinner" /> : 'Create Account'}
            </button>

            <p style={{ fontSize: 12, color: '#94a3b8', textAlign: 'center', marginTop: 12 }}>
              You'll get a verification email after signing up.
            </p>
          </form>

          <div className="luxury-footer">
            <p>
              Already have an account?{' '}
              <Link to="/login" className="luxury-link">Sign in</Link>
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

const dividerStyle = { display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '16px 0 12px', color: '#94a3b8', fontSize: 12 };
const googleBtn = {
  width: '100%', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 10,
  background: '#fff', color: '#0F172A', padding: '12px', border: '1px solid rgba(15,23,42,0.12)',
  borderRadius: 10, fontWeight: 600, cursor: 'pointer'
};

export default Signup;
