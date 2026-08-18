/**
 * SwiftCampaign form handler — embed on customer websites.
 * Usage:
 *   window.CampaignerConfig = { apiKey: 'pk_live_...', apiUrl: 'https://yoursite.com/api', formType: 'contact_form' };
 *   <script src="https://yoursite.com/js/form-handler.js"></script>
 */
(function () {
  'use strict';

  var config = window.CampaignerConfig || {};
  var apiUrl = (config.apiUrl || '').replace(/\/$/, '');
  if (!apiUrl && typeof window !== 'undefined' && window.location) {
    apiUrl = window.location.origin + '/api';
  }

  function collectFormData(form) {
    var data = {};
    var els = form.querySelectorAll('input, select, textarea');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.name || el.type === 'submit' || el.type === 'button') continue;
      if ((el.type === 'checkbox' || el.type === 'radio') && !el.checked) continue;
      data[el.name] = el.value;
    }
    return data;
  }

  function getConsent(form) {
    var selector = config.consentCheckboxSelector || 'input[name="gdpr_consent"], #gdprConsent, [data-campaigner-consent]';
    var box = form.querySelector(selector);
    return box ? !!box.checked : !!config.requireConsent === false;
  }

  function showMessage(form, text, isError) {
    var id = 'campaigner-form-msg';
    var existing = form.querySelector('#' + id);
    if (existing) existing.remove();
    var div = document.createElement('div');
    div.id = id;
    div.setAttribute('role', 'alert');
    div.style.cssText = 'margin-top:12px;padding:10px 14px;border-radius:8px;font-size:14px;' +
      (isError ? 'background:#fef2f2;color:#b91c1c;border:1px solid #fecaca;' : 'background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;');
    div.textContent = text;
    form.appendChild(div);
  }

  function submitPayload(payload) {
    var key = config.apiKey;
    if (!key) return Promise.reject({ message: 'Missing apiKey in CampaignerConfig' });

    return fetch(apiUrl + '/form-submissions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': 'Bearer ' + key,
      },
      body: JSON.stringify(payload),
    }).then(function (res) {
      return res.json().then(function (body) {
        if (!res.ok) {
          var err = new Error(body.error || 'Submission failed');
          err.status = res.status;
          err.body = body;
          throw err;
        }
        return body;
      });
    });
  }

  function handleSubmit(e) {
    var form = e.target;
    e.preventDefault();

    if (!config.apiKey) {
      showMessage(form, 'Form integration is not configured (missing API key).', true);
      return;
    }

    var data = collectFormData(form);
    if (!data.email) {
      showMessage(form, 'Email is required.', true);
      return;
    }

    var consent = getConsent(form);
    if (config.requireConsent !== false && !consent) {
      showMessage(form, 'Please accept the privacy consent to continue.', true);
      return;
    }

    var payload = Object.assign({}, data, {
      form_type: config.formType || 'contact_form',
      gdpr_consent: consent,
      gdpr_consent_version: config.consentVersion || '1.0',
      subscribe: config.subscribe !== false,
    });

    showMessage(form, 'Sending…', false);

    submitPayload(payload)
      .then(function (result) {
        if (typeof config.onSuccess === 'function') config.onSuccess(result);
        showMessage(form, config.successMessage || 'Thank you! Your submission was received.', false);
        if (config.resetOnSuccess !== false) form.reset();
      })
      .catch(function (err) {
        if (typeof config.onError === 'function') config.onError(err);
        var msg = err.body && err.body.error === 'Rate limit exceeded'
          ? 'Too many submissions. Please try again later.'
          : (err.message || 'Something went wrong. Please try again.');
        showMessage(form, msg, true);
      });
  }

  function bindForms() {
    var selector = config.formSelector || 'form[data-campaigner-form]';
    var forms = document.querySelectorAll(selector);
    for (var i = 0; i < forms.length; i++) {
      forms[i].addEventListener('submit', handleSubmit);
    }
  }

  window.CampaignerForm = {
    submit: function (fields) {
      var payload = Object.assign({}, fields, {
        form_type: config.formType || 'contact_form',
        gdpr_consent: fields.gdpr_consent !== false,
        gdpr_consent_version: config.consentVersion || '1.0',
      });
      return submitPayload(payload);
    },
    bind: bindForms,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindForms);
  } else {
    bindForms();
  }
})();
