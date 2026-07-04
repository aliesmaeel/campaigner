import React, { useState, useEffect } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useSearchParams } from 'react-router-dom';
import { FaEye, FaEyeSlash, FaGoogle } from 'react-icons/fa';
import AuthPageLayout from '../components/AuthPageLayout';
import SeoHead from '../components/SeoHead';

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
      setSuccess(`Account created. We've sent a verification link to ${email}.`);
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
    <>
      <SeoHead
        title="Start free trial"
        path="/signup"
        description="Create your SwiftCampaign account and start a free 14-day trial. No credit card required — visual editor, AWS SES delivery, and analytics included."
      />
      <AuthPageLayout>
      <div className="luxury-card">
        <div className="luxury-header">
          <h1 className="luxury-title">Create account</h1>
          <p className="luxury-subtitle">Start sending campaigns in minutes</p>
        </div>

        <form onSubmit={handleSubmit} className="luxury-form">
          {error && <div className="luxury-error"><span>{error}</span></div>}
          {success && (
            <p className="luxury-alert">
              {success}{' '}
              <Link to="/login" className="luxury-link">Sign in</Link>
            </p>
          )}

          <button type="button" onClick={handleGoogle} className="luxury-google-btn">
            <FaGoogle /> Continue with Google
          </button>

          <div className="luxury-divider">or use email</div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="signup-name">Full name</label>
            <input id="signup-name" type="text" value={name} onChange={(e) => setName(e.target.value)} className="luxury-input" placeholder="John Doe" required autoComplete="name" />
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="signup-email">Email</label>
            <input id="signup-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="luxury-input" placeholder="your@email.com" required autoComplete="email" />
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="signup-password">Password</label>
            <div className="luxury-input-wrapper">
              <input id="signup-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} className="luxury-input" placeholder="••••••••" required autoComplete="new-password" />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="luxury-password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <FaEyeSlash /> : <FaEye />}
              </button>
            </div>
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="signup-confirm">Confirm password</label>
            <div className="luxury-input-wrapper">
              <input id="signup-confirm" type={showConfirmPassword ? 'text' : 'password'} value={passwordConfirmation} onChange={(e) => setPasswordConfirmation(e.target.value)} className="luxury-input" placeholder="••••••••" required autoComplete="new-password" />
              <button type="button" onClick={() => setShowConfirmPassword(!showConfirmPassword)} className="luxury-password-toggle" aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}>
                {showConfirmPassword ? <FaEyeSlash /> : <FaEye />}
              </button>
            </div>
          </div>

          <button type="submit" className="luxury-button" disabled={isLoading}>
            {isLoading ? <div className="luxury-spinner" /> : 'Create account'}
          </button>

          <p className="luxury-form-hint">We&apos;ll email you a verification link after signup.</p>
        </form>

        <div className="luxury-footer">
          <p>
            Already have an account?{' '}
            <Link to="/login" className="luxury-link">Sign in</Link>
          </p>
        </div>
      </div>
    </AuthPageLayout>
    </>
  );
};

export default Signup;
