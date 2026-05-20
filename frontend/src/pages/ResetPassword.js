import React, { useState } from 'react';
import axios from 'axios';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { FaEye, FaEyeSlash } from 'react-icons/fa';

const API = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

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
    <div className="luxury-login">
      <div className="luxury-container">
        <div className="luxury-card">
          <div className="luxury-header">
            <h1 className="luxury-title">Set a new password</h1>
            <p className="luxury-subtitle">Choose a strong password you don't reuse elsewhere.</p>
          </div>

          <form onSubmit={handleSubmit} className="luxury-form">
            {error && <div className="luxury-error"><span>{error}</span></div>}

            <div className="luxury-field">
              <label className="luxury-label">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="luxury-input"
                required
              />
            </div>

            <div className="luxury-field">
              <label className="luxury-label">New password</label>
              <div className="luxury-input-wrapper">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="luxury-input"
                  placeholder="••••••••"
                  required
                />
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="luxury-password-toggle">
                  {showPassword ? <FaEyeSlash /> : <FaEye />}
                </button>
              </div>
            </div>

            <div className="luxury-field">
              <label className="luxury-label">Confirm new password</label>
              <input
                type="password"
                value={passwordConfirmation}
                onChange={(e) => setPasswordConfirmation(e.target.value)}
                className="luxury-input"
                placeholder="••••••••"
                required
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
      </div>
    </div>
  );
};

export default ResetPassword;
