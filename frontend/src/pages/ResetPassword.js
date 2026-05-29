import React, { useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { FaEye, FaEyeSlash } from 'react-icons/fa';
import AuthPageLayout from '../components/AuthPageLayout';

const ResetPassword = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const emailParam = params.get('email') || '';

  const [email, setEmail] = useState(emailParam);
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);
    try {
      await axios.post(`${API}/auth/reset-password`, {
        token,
        email,
        password,
        password_confirmation: passwordConfirmation,
      });
      navigate('/login?reset=1');
    } catch (err) {
      setError(err?.response?.data?.message || 'Reset failed. Token may be invalid or expired.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPageLayout>
      <div className="luxury-card">
        <div className="luxury-header">
          <h1 className="luxury-title">New password</h1>
          <p className="luxury-subtitle">Choose a strong password you don&apos;t reuse elsewhere</p>
        </div>

        <form onSubmit={handleSubmit} className="luxury-form">
          {error && <div className="luxury-error"><span>{error}</span></div>}

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="reset-email">Email</label>
            <input
              id="reset-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="luxury-input"
              required
              autoComplete="email"
            />
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="reset-password">New password</label>
            <div className="luxury-input-wrapper">
              <input
                id="reset-password"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="luxury-input"
                placeholder="••••••••"
                required
                autoComplete="new-password"
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="luxury-password-toggle" aria-label={showPassword ? 'Hide password' : 'Show password'}>
                {showPassword ? <FaEyeSlash /> : <FaEye />}
              </button>
            </div>
          </div>

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="reset-confirm">Confirm password</label>
            <input
              id="reset-confirm"
              type="password"
              value={passwordConfirmation}
              onChange={(e) => setPasswordConfirmation(e.target.value)}
              className="luxury-input"
              placeholder="••••••••"
              required
              autoComplete="new-password"
            />
          </div>

          <button type="submit" className="luxury-button" disabled={isLoading}>
            {isLoading ? <div className="luxury-spinner" /> : 'Reset password'}
          </button>
        </form>

        <div className="luxury-footer">
          <p>
            <Link to="/login" className="luxury-link">Back to sign in</Link>
          </p>
        </div>
      </div>
    </AuthPageLayout>
  );
};

export default ResetPassword;
