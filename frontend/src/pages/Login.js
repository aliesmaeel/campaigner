import React, { useState, useEffect } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { FaEye, FaEyeSlash, FaGoogle } from 'react-icons/fa';
import AuthPageLayout from '../components/AuthPageLayout';
import SeoHead from '../components/SeoHead';
import { isDemoMode } from '../utils/authToken';
import { isWebSessionReturn, rememberWebSessionReturn, completeWebSessionReturn } from '../utils/webSession';

const Login = () => {
  const [params] = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [needsVerify, setNeedsVerify] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // An AI client connecting over MCP sends the user here from the API host's
  // OAuth consent page. Already signed in? Go straight back through the bridge.
  const returnTo = isWebSessionReturn(params.get('return')) ? params.get('return') : null;

  useEffect(() => {
    if (returnTo && localStorage.getItem('token') && !isDemoMode()) {
      completeWebSessionReturn(returnTo).catch(() => setError('Could not continue to the authorization page.'));
    }
  }, [returnTo]);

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
      if (returnTo) {
        await completeWebSessionReturn(returnTo);
        return;
      }
      const loggedIn = response.data.user;
      window.location.href = loggedIn?.is_sales ? '/sales' : '/workspaces';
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
      // Google round-trips through the API host; keep the return for the callback page.
      rememberWebSessionReturn(returnTo);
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
    <>
      <SeoHead path="/login" />
      <AuthPageLayout>
      <div className="luxury-card">
        <div className="luxury-header">
          <h1 className="luxury-title">Welcome back</h1>
          <p className="luxury-subtitle">Sign in to your workspace</p>
        </div>

        <form onSubmit={handleSubmit} className="luxury-form">
          {error && <div className="luxury-error"><span>{error}</span></div>}
          {info && <p className="luxury-alert">{info}</p>}
          {needsVerify && (
            <button type="button" onClick={resendVerification} className="luxury-alert--btn">
              Resend verification email
            </button>
          )}

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="login-email">Email</label>
            <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="luxury-input" placeholder="your@email.com" required autoComplete="email" />
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="login-password">Password</label>
            <div className="luxury-input-wrapper">
              <input id="login-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="luxury-input" placeholder="••••••••" required autoComplete="current-password" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="luxury-password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <FaEyeSlash /> : <FaEye />}
              </button>
            </div>
            <div className="luxury-field-link">
              <Link to="/forgot-password" className="luxury-link">Forgot password?</Link>
            </div>
          </div>

          <button type="submit" className="luxury-button" disabled={isLoading}>
            {isLoading ? <div className="luxury-spinner" /> : 'Sign in'}
          </button>

          <div className="luxury-divider">or</div>

          <button type="button" onClick={handleGoogle} className="luxury-google-btn">
            <FaGoogle /> Sign in with Google
          </button>
        </form>

        <div className="luxury-footer">
          <p>
            Don&apos;t have an account?{' '}
            <Link to="/signup" className="luxury-link">Sign up</Link>
          </p>
        </div>
      </div>
    </AuthPageLayout>
    </>
  );
};

export default Login;
