import React from 'react';
import ReactDOM from 'react-dom/client';
import axios from 'axios';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { hasAnalyticsConsent } from './components/CookieConsent';
import { getAuthToken } from './utils/authToken';
import { SeoProvider } from './context/SeoContext';

axios.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Easy Email / Arco layout triggers benign ResizeObserver loop warnings in dev.
if (typeof window !== 'undefined' && window.ResizeObserver) {
  const NativeResizeObserver = window.ResizeObserver;
  window.ResizeObserver = class ResizeObserver extends NativeResizeObserver {
    constructor(callback) {
      super((entries, observer) => {
        window.requestAnimationFrame(() => callback(entries, observer));
      });
    }
  };
}

window.addEventListener('error', (event) => {
  if (event.message?.includes('ResizeObserver loop')) {
    event.stopImmediatePropagation();
  }
});

const root = ReactDOM.createRoot(document.getElementById('root'));
// StrictMode disabled: Easy Email / Arco use findDOMNode (deprecated in React 18+).
root.render(
  <SeoProvider>
    <App />
  </SeoProvider>
);

if (hasAnalyticsConsent()) {
  reportWebVitals();
}
window.addEventListener('cookie-consent-changed', (e) => {
  if (e.detail === 'all') reportWebVitals();
});
