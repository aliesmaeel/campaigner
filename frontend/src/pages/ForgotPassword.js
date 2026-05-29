import React, { useState } from 'react';
import { API_BASE as API } from '../config';
import axios from 'axios';
import { Link } from 'react-router-dom';
import AuthPageLayout from '../components/AuthPageLayout';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setMessage('');
    setError('');
    try {
      await axios.post(`${API}/auth/forgot-password`, { email });
      setMessage("If an account exists for that email, we've sent a reset link.");
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthPageLayout>
      <div className="luxury-card">
        <div className="luxury-header">
          <h1 className="luxury-title">Reset password</h1>
          <p className="luxury-subtitle">We&apos;ll email you a reset link</p>
        </div>

        <form onSubmit={handleSubmit} className="luxury-form">
          {error && <div className="luxury-error"><span>{error}</span></div>}
          {message && <p className="luxury-alert">{message}</p>}

          <div className="luxury-field">
            <label className="luxury-label" htmlFor="forgot-email">Email</label>
            <input
              id="forgot-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="luxury-input"
              placeholder="your@email.com"
              required
              autoComplete="email"
            />
          </div>

          <button type="submit" className="luxury-button" disabled={isLoading}>
            {isLoading ? <div className="luxury-spinner" /> : 'Send reset link'}
          </button>
        </form>

        <div className="luxury-footer">
          <p>
            Remembered it?{' '}
            <Link to="/login" className="luxury-link">Sign in</Link>
          </p>
        </div>
      </div>
    </AuthPageLayout>
  );
};

export default ForgotPassword;
