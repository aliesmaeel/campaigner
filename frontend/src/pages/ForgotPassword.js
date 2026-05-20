import React, { useState } from 'react';
import axios from 'axios';
import { Link } from 'react-router-dom';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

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
    <div className="luxury-login">
      <div className="luxury-container">
        <div className="luxury-card">
          <div className="luxury-header">
            <h1 className="luxury-title">Reset password</h1>
            <p className="luxury-subtitle">Enter your email — we'll send you a reset link.</p>
          </div>

          <form onSubmit={handleSubmit} className="luxury-form">
            {error && <div className="luxury-error"><span>{error}</span></div>}
            {message && (
              <div style={{ padding: 12, borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#059669', fontSize: 14, marginBottom: 12 }}>
                {message}
              </div>
            )}

            <div className="luxury-field">
              <label className="luxury-label">Email Address</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="luxury-input"
                placeholder="your@email.com"
                required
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
      </div>
    </div>
  );
};

export default ForgotPassword;
