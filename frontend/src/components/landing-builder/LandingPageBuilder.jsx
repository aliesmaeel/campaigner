import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { API_BASE } from '../../config';
import { useDashboardChrome } from '../Layout';
import ImageGalleryModal from '../ImageGalleryModal';
import { newBlock, resolvePageTheme } from '../LandingPagePreview';
import ImportPageHtmlModal from './ImportPageHtmlModal';
import BlockPalette from './BlockPalette';
import BuilderCanvas from './BuilderCanvas';
import BlockProperties from './BlockProperties';
import PageSettings from './PageSettings';
import PageSwitcher from './PageSwitcher';
import useHistory from './useHistory';
import { cloneBlockWithIds, findBlock, insertBlockDeep, moveBlockDeep, removeBlockDeep, shiftBlockDeep, updateBlockDeep, CONTAINER_CHILD_TYPES } from './blockTree';
import './landingBuilder.css';

const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

const isTypingTarget = (el) => {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

export default function LandingPageBuilder({
  initialPage, workspaceId, pageId, tags, pagesBaseUrl: initialBaseUrl,
  requireGdpr, workspaceGdprText, workspacePrivacyUrl, readOnly, onBack, onOpenPage,
}) {
  useDashboardChrome(true);

  const history = useHistory(initialPage);
  const page = history.state;
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initialPage));
  const [pagesBaseUrl, setPagesBaseUrl] = useState(initialBaseUrl || '');
  const [selectedId, setSelectedId] = useState(initialPage.blocks?.[0]?.id ?? null);
  const [rightTab, setRightTab] = useState('block');
  const [device, setDevice] = useState('desktop');
  const [busy, setBusy] = useState(null); // 'save' | 'publish' | 'html' | 'preview'
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [galleryFor, setGalleryFor] = useState(null); // callback(url) | null
  const [importing, setImporting] = useState(false);
  const dragTypeRef = useRef(null); // palette block type being dragged (dataTransfer is unreadable on dragover)
  const [sitePages, setSitePages] = useState([]);

  // The other pages of this site, for the page switcher and the link picker.
  const loadSitePages = useCallback(async () => {
    try {
      const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages`, { headers: headers(), params: { summary: 1 } });
      setSitePages(Array.isArray(r.data?.data) ? r.data.data : []);
    } catch { /* the switcher just stays empty */ }
  }, [workspaceId]);

  useEffect(() => { loadSitePages(); }, [loadSitePages]);

  const blocks = useMemo(() => page.blocks || [], [page.blocks]);
  const selectedBlock = useMemo(() => findBlock(blocks, selectedId)?.block || null, [blocks, selectedId]);
  const dirty = JSON.stringify(page) !== savedSnapshot;
  const theme = resolvePageTheme({ styles: page.styles, formSettings: page.form_settings, requireGdpr, workspaceGdprText, workspacePrivacyUrl });

  const pagePublicUrl = page.public_url || (pagesBaseUrl && page.slug ? `${pagesBaseUrl}/${page.slug}` : '');

  // ---- document edits (all go through history) ----
  const patch = useCallback((fields, key = null) => {
    if (readOnly) return;
    history.set((prev) => ({ ...prev, ...fields }), key);
  }, [history, readOnly]);

  const setBlocks = useCallback((updater, key = null) => {
    if (readOnly) return;
    history.set((prev) => ({ ...prev, blocks: updater(prev.blocks || []) }), key);
  }, [history, readOnly]);

  const updateBlock = (id, fields, key) => setBlocks((bs) => updateBlockDeep(bs, id, fields), key);

  /**
   * Insert a new block. With no index it goes after the selected block (inside the
   * same container, or into a selected empty container when the type allows).
   */
  const insertBlock = (type, index = null, overrides = null, parentId = null) => {
    const block = { ...newBlock(type), ...(overrides || {}) };
    let target = { parentId, index: index == null ? blocks.length : index };
    if (index == null && selectedId) {
      const found = findBlock(blocks, selectedId);
      if (found) {
        if (found.block.type === 'container' && CONTAINER_CHILD_TYPES.includes(type)) target = { parentId: found.block.id, index: (found.block.children || []).length };
        else if (found.parentId !== null && CONTAINER_CHILD_TYPES.includes(type)) target = { parentId: found.parentId, index: found.index + 1 };
        else target = { parentId: null, index: (found.parentId === null ? found.index : blocks.findIndex((b) => b.id === found.parentId)) + 1 };
      }
    }
    if (target.parentId !== null && !CONTAINER_CHILD_TYPES.includes(type)) target = { parentId: null, index: blocks.length };
    setBlocks((bs) => insertBlockDeep(bs, target.parentId, target.index, block));
    setSelectedId(block.id);
    setRightTab('block');
    setError('');
  };

  const moveBlock = (id, toIndex, parentId = null) => { setBlocks((bs) => moveBlockDeep(bs, id, parentId, toIndex)); setSelectedId(id); };
  const shiftBlock = (id, dir) => setBlocks((bs) => shiftBlockDeep(bs, id, dir));
  const removeBlock = (id) => {
    setBlocks((bs) => removeBlockDeep(bs, id));
    if (selectedId === id) setSelectedId(null);
  };
  const duplicateBlock = (id) => {
    const found = findBlock(blocks, id);
    if (!found) return;
    const copy = cloneBlockWithIds(found.block);
    setBlocks((bs) => insertBlockDeep(bs, found.parentId, found.index + 1, copy));
    setSelectedId(copy.id);
  };

  const selectBlock = (id) => { setSelectedId(id); if (id) setRightTab('block'); };

  /** Apply the blocks an HTML import produced, either over the page or after it. */
  const applyImport = (imported, mode) => {
    setBlocks((bs) => (mode === 'replace' ? imported : [...bs, ...imported]));
    setSelectedId(imported[0]?.id ?? null);
    setRightTab('block');
    setImporting(false);
    setError('');
    setNotice(`Imported ${imported.length} block${imported.length === 1 ? '' : 's'}`);
    setTimeout(() => setNotice(''), 3000);
  };

  // ---- server ----
  const save = useCallback(async () => {
    if (readOnly) return null;
    setBusy('save'); setError(''); setNotice('');
    try {
      const r = await axios.put(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}`, {
        name: page.name, slug: page.slug, blocks: page.blocks, styles: page.styles,
        thank_you: page.thank_you, form_settings: page.form_settings, seo: page.seo,
      }, { headers: headers() });
      history.replace((prev) => ({ ...prev, ...r.data }));
      setSavedSnapshot(JSON.stringify({ ...page, ...r.data }));
      if (r.data.pages_base_url) setPagesBaseUrl(r.data.pages_base_url);
      setNotice('Saved');
      setTimeout(() => setNotice(''), 2000);
      setSitePages((list) => list.map((p) => (String(p.id) === String(pageId)
        ? { ...p, name: r.data.name ?? p.name, slug: r.data.slug ?? p.slug, status: r.data.status ?? p.status }
        : p)));
      return r.data;
    } catch (e) {
      setError(e.response?.data?.message || 'Save failed.');
      return null;
    } finally { setBusy(null); }
  }, [history, page, pageId, readOnly, workspaceId]);

  const togglePublish = async () => {
    if (readOnly) return;
    if (dirty && !(await save())) return;
    setBusy('publish'); setError('');
    try {
      const action = page.status === 'published' ? 'unpublish' : 'publish';
      const r = await axios.post(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}/${action}`, {}, { headers: headers() });
      history.replace((prev) => ({ ...prev, ...r.data }));
      setSavedSnapshot((s) => JSON.stringify({ ...JSON.parse(s), ...r.data }));
      if (r.data.pages_base_url) setPagesBaseUrl(r.data.pages_base_url);
      setSitePages((list) => list.map((p) => (String(p.id) === String(pageId) ? { ...p, status: r.data.status ?? p.status } : p)));
      setNotice(action === 'publish' ? 'Published' : 'Unpublished');
      setTimeout(() => setNotice(''), 2000);
    } catch (e) {
      setError(e.response?.data?.message || 'Publish failed.');
    } finally { setBusy(null); }
  };

  const fetchHtml = async () => {
    if (dirty && !readOnly && !(await save())) return null;
    const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}/preview-html`, { headers: headers(), responseType: 'blob' });
    return r.data;
  };

  const downloadHtml = async () => {
    setBusy('html'); setError('');
    try {
      const blob = await fetchHtml();
      if (blob) downloadBlob(blob, `${(page.slug || page.name || 'page').replace(/[^\w.-]+/g, '-').toLowerCase()}.html`);
    } catch (e) { setError(e.response?.data?.message || 'Could not export HTML.'); } finally { setBusy(null); }
  };

  // Opens the draft in a real tab via a signed backend URL. A blob: URL would be a
  // non-secure origin and browsers block it from loading images off localhost.
  const openPreview = async () => {
    setBusy('preview'); setError('');
    try {
      if (dirty && !readOnly && !(await save())) return;
      const r = await axios.get(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}/preview-link`, { headers: headers() });
      if (r.data?.url) window.open(r.data.url, '_blank', 'noopener');
    } catch (e) { setError(e.response?.data?.message || 'Could not open preview.'); } finally { setBusy(null); }
  };

  const uploadImage = async (file, onUrl) => {
    if (!file || readOnly) return;
    const body = new FormData();
    body.append('file', file);
    try {
      const r = await axios.post(`${API_BASE}/workspaces/${workspaceId}/email-assets`, body, { headers: { ...headers(), 'Content-Type': 'multipart/form-data' } });
      const url = r.data?.data?.[0]?.src;
      if (url) onUrl(url); else setError('Upload returned no URL.');
    } catch (e) { setError(e.response?.data?.message || 'Image upload failed.'); }
  };

  const handleBack = () => {
    if (dirty && !window.confirm('You have unsaved changes. Leave anyway?')) return;
    onBack();
  };

  /** Save pending edits (asking first) before leaving this page. */
  const leaveCurrentPage = async () => {
    if (!dirty) return true;
    if (readOnly) return true;
    const keep = window.confirm('Save your changes to this page before switching?\n\nOK saves, Cancel discards them.');
    if (keep) return !!(await save());
    return true;
  };

  const switchToPage = async (p) => {
    if (String(p.id) === String(pageId)) return;
    if (!(await leaveCurrentPage())) return;
    onOpenPage(p.id);
  };

  const createPage = async () => {
    if (readOnly) return;
    const name = window.prompt('Name for the new page', 'New page');
    if (name === null) return;
    if (!(await leaveCurrentPage())) return;
    setBusy('page'); setError('');
    try {
      const r = await axios.post(`${API_BASE}/workspaces/${workspaceId}/landing-pages`, {
        starter: 'join',
        name: name.trim() || 'New page',
        slug: (name.trim() || 'new-page').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || undefined,
      }, { headers: headers() });
      await loadSitePages();
      onOpenPage(r.data.id);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not create the page.');
    } finally { setBusy(null); }
  };

  const duplicatePage = async () => {
    if (readOnly) return;
    if (!(await leaveCurrentPage())) return;
    setBusy('page'); setError('');
    try {
      const r = await axios.post(`${API_BASE}/workspaces/${workspaceId}/landing-pages/${pageId}/duplicate`, {}, { headers: headers() });
      await loadSitePages();
      onOpenPage(r.data.id);
    } catch (e) {
      setError(e.response?.data?.message || 'Could not duplicate the page.');
    } finally { setBusy(null); }
  };

  // ---- keyboard ----
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); if (!readOnly && !busy) save(); return; }
      if (isTypingTarget(e.target)) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) history.redo(); else history.undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); history.redo(); return; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId && !readOnly) { e.preventDefault(); removeBlock(selectedId); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const live = page.status === 'published';

  return (
    <div className="lpb-shell">
      <div className="email-editor-toolbar">
        <div className="email-editor-toolbar__left">
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleBack}>← Back</button>
          <PageSwitcher
            pages={sitePages.length ? sitePages : [{ id: pageId, name: page.name, slug: page.slug, status: page.status }]}
            currentId={pageId}
            onSwitch={switchToPage}
            onCreate={createPage}
            onDuplicate={duplicatePage}
            busy={!!busy}
            readOnly={readOnly}
          />
          {!readOnly && <button type="button" className="email-editor-toolbar__action" onClick={() => setGalleryFor(() => (url) => insertBlock('image', null, { url }))} title="Insert an image from the gallery">Image Gallery</button>}
          <button type="button" className="email-editor-toolbar__action" onClick={downloadHtml} disabled={!!busy} title="Download the page as an .html file">{busy === 'html' ? 'Exporting…' : '⬇ HTML'}</button>
          {!readOnly && <button type="button" className="email-editor-toolbar__action" onClick={() => setImporting(true)} disabled={!!busy} title="Turn pasted HTML into blocks on this page">⬆ Import HTML</button>}
        </div>
        <div className="email-editor-toolbar__right">
          <span className="lpb-toolbar__status">
            <span className={`lpb-toolbar__dot${live ? ' lpb-toolbar__dot--live' : ''}`} />
            <span>{live ? 'Published' : 'Draft'}{pagePublicUrl ? ` · ${pagePublicUrl.replace(/^https?:\/\//, '')}` : ''}</span>
            {notice ? <span style={{ color: '#4ade80' }}>· {notice}</span> : dirty ? <span className="lpb-toolbar__dirty">· Unsaved</span> : null}
          </span>
          <button type="button" className="btn btn--secondary btn--sm" onClick={openPreview} disabled={!!busy}>{busy === 'preview' ? 'Opening…' : 'Preview'}</button>
          {!readOnly && (
            <button type="button" className="btn btn--secondary btn--sm" onClick={togglePublish} disabled={!!busy}>{busy === 'publish' ? 'Working…' : live ? 'Unpublish' : 'Publish'}</button>
          )}
          {live && pagePublicUrl ? <a className="btn btn--secondary btn--sm" href={pagePublicUrl} target="_blank" rel="noopener noreferrer">Open live</a> : null}
          {!readOnly && (
            <button type="button" className="btn btn--primary btn--sm" onClick={save} disabled={!!busy || !dirty}>{busy === 'save' ? 'Saving…' : 'Save Page'}</button>
          )}
        </div>
      </div>
      {error ? <div className="lpb-toolbar__error"><span>{error}</span><button type="button" onClick={() => setError('')}>Dismiss</button></div> : null}

      <div className="lpb-body">
        <BlockPalette
          blocks={blocks}
          selectedId={selectedId}
          onSelect={selectBlock}
          onAdd={insertBlock}
          onMove={moveBlock}
          readOnly={readOnly}
          dragTypeRef={dragTypeRef}
        />
        <BuilderCanvas
          dragTypeRef={dragTypeRef}
          blocks={blocks}
          theme={theme}
          formSettings={page.form_settings || {}}
          selectedId={selectedId}
          onSelect={selectBlock}
          onInsert={insertBlock}
          onMove={moveBlock}
          onRemove={removeBlock}
          onDuplicate={duplicateBlock}
          onShift={shiftBlock}
          device={device}
          setDevice={setDevice}
          canUndo={history.canUndo}
          canRedo={history.canRedo}
          onUndo={history.undo}
          onRedo={history.redo}
          readOnly={readOnly}
        />
        <div className="lpb-panel lpb-panel--right">
          <div className="lpb-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <button type="button" className={`lpb-tab${rightTab === 'block' ? ' lpb-tab--active' : ''}`} onClick={() => setRightTab('block')}>Block</button>
            <button type="button" className={`lpb-tab${rightTab === 'page' ? ' lpb-tab--active' : ''}`} onClick={() => setRightTab('page')}>Page</button>
          </div>
          <div className="lpb-panel__scroll">
            {rightTab === 'block' ? (
              <BlockProperties
                block={selectedBlock}
                onChange={updateBlock}
                page={page}
                onPagePatch={patch}
                tags={tags}
                requireGdpr={requireGdpr}
                workspaceGdprText={workspaceGdprText}
                workspacePrivacyUrl={workspacePrivacyUrl}
                onUpload={uploadImage}
                onPickImage={(cb) => setGalleryFor(() => cb)}
                readOnly={readOnly}
                device={device}
                setDevice={setDevice}
                sitePages={sitePages}
                currentPageId={pageId}
              />
            ) : (
              <PageSettings page={page} onPatch={patch} pagesBaseUrl={pagesBaseUrl} readOnly={readOnly} />
            )}
          </div>
        </div>
      </div>

      <ImportPageHtmlModal
        open={importing && !readOnly}
        currentCount={blocks.length}
        onClose={() => setImporting(false)}
        onImport={applyImport}
      />

      {galleryFor && (
        <ImageGalleryModal
          workspaceId={workspaceId}
          onClose={() => setGalleryFor(null)}
          onSelect={(src) => { galleryFor(src); setGalleryFor(null); }}
        />
      )}
    </div>
  );
}
