import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import Layout from '../components/Layout';
import LandingPageBuilder from '../components/landing-builder/LandingPageBuilder';
import { API_BASE } from '../config';
import { isDemoMode } from '../utils/authToken';

/**
 * Loads a landing page and hands it to the full-screen drag-and-drop builder.
 * The builder owns editing, undo/redo, saving and publishing.
 */
export default function LandingPageEditor() {
  const { workspaceId, pageId } = useParams();
  const navigate = useNavigate();
  const demoMode = isDemoMode();

  const [page, setPage] = useState(null);
  const [tags, setTags] = useState([]);
  const [pagesBaseUrl, setPagesBaseUrl] = useState('');
  const [requireGdpr, setRequireGdpr] = useState(false);
  const [workspaceGdprText, setWorkspaceGdprText] = useState('');
  const [workspacePrivacyUrl, setWorkspacePrivacyUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    (async () => {
      setLoading(true);
      setError('');
      try {
        const [pageRes, tagsRes, gdprRes] = await Promise.all([
          axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}`, { headers }),
          axios.get(`${API_BASE}/workspaces/${workspaceId}/tags`, { headers }).catch(() => ({ data: [] })),
          axios.get(`${API_BASE}/workspaces/${workspaceId}/gdpr/settings`, { headers }).catch(() => ({ data: null })),
        ]);
        if (cancelled) return;
        setPage(pageRes.data);
        setPagesBaseUrl(pageRes.data.pages_base_url || '');
        setTags(Array.isArray(tagsRes.data) ? tagsRes.data : (tagsRes.data?.data || []));
        setRequireGdpr(!!gdprRes.data?.require_gdpr_consent);
        setWorkspaceGdprText(gdprRes.data?.gdpr_consent_text || '');
        setWorkspacePrivacyUrl(gdprRes.data?.privacy_policy_url || '');
      } catch (e) {
        if (!cancelled) setError(e.response?.data?.message || 'Failed to load page.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [workspaceId, pageId]);

  if (loading) {
    return (
      <Layout title="Edit page">
        <p style={{ color: 'var(--text-muted)' }}>Loading…</p>
      </Layout>
    );
  }

  if (!page) {
    return (
      <Layout title="Edit page">
        <p>{error || 'Page not found.'}</p>
        <Link to={`/workspaces/${workspaceId}/pages`}>Back to pages</Link>
      </Layout>
    );
  }

  return (
    <LandingPageBuilder
      key={page.id}
      initialPage={page}
      workspaceId={workspaceId}
      pageId={pageId}
      tags={tags}
      pagesBaseUrl={pagesBaseUrl}
      requireGdpr={requireGdpr}
      workspaceGdprText={workspaceGdprText}
      workspacePrivacyUrl={workspacePrivacyUrl}
      readOnly={demoMode}
      onBack={() => navigate(`/workspaces/${workspaceId}/pages`)}
      onOpenPage={(id) => navigate(`/workspaces/${workspaceId}/pages/${id}/edit`)}
    />
  );
}
