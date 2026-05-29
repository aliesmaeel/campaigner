import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';
import { hasAnalyticsConsent } from './components/CookieConsent';

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (hasAnalyticsConsent()) {
  reportWebVitals();
}
window.addEventListener('cookie-consent-changed', (e) => {
  if (e.detail === 'all') reportWebVitals();
});
