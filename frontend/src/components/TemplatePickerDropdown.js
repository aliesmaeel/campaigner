import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { FaChevronDown, FaCheck } from 'react-icons/fa';
import { API_BASE as API } from '../config';
import { TEMPLATES } from '../email-editor/emailStarters';
import { loadProTemplateManifest, loadProTemplateData } from '../email-editor/proTemplates';
import { exportEmailFromValues } from '../email-editor/emailExport';

function categoryKey(source, id) {
  return `${source}:${id}`;
}

async function materializePro(workspaceId, headers, meta) {
  const data = await loadProTemplateData(meta.id);
  const values = {
    subject: data.subject || meta.name,
    subTitle: data.subTitle || meta.description || '',
    content: data.content,
  };
  if (!values.content) throw new Error('Template has no content');
  const exported = exportEmailFromValues(values);
  const res = await axios.post(
    `${API}/workspaces/${workspaceId}/email-templates`,
    {
      name: meta.name,
      description: meta.description || 'Professional template',
      category: categoryKey('pro', meta.id),
      content_html: exported.html,
      content_json: JSON.parse(exported.json),
    },
    { headers },
  );
  return res.data;
}

async function materializeStarter(workspaceId, headers, starter) {
  const data = JSON.parse(JSON.stringify(starter.data));
  const exported = exportEmailFromValues(data);
  const res = await axios.post(
    `${API}/workspaces/${workspaceId}/email-templates`,
    {
      name: starter.name,
      description: starter.description || 'Quick start template',
      category: categoryKey('starter', starter.id),
      content_html: exported.html,
      content_json: JSON.parse(exported.json),
    },
    { headers },
  );
  return res.data;
}

/**
 * Template picker: Quick start + Professional + Saved (names only).
 * Value is always a saved workspace email_template id (pro/starter are materialized on pick).
 */
export default function TemplatePickerDropdown({
  workspaceId,
  auth,
  value,
  onChange,
  disabled = false,
  preferSubject = false,
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState([]);
  const [pro, setPro] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [panelStyle, setPanelStyle] = useState(null);
  const rootRef = useRef(null);

  const headers = useCallback(() => ({
    Authorization: `Bearer ${localStorage.getItem('token')}`,
    ...(auth?.()?.headers || {}),
  }), [auth]);

  const reloadSaved = useCallback(async () => {
    const res = await axios.get(`${API}/workspaces/${workspaceId}/email-templates`, { headers: headers() });
    setSaved(Array.isArray(res.data) ? res.data : []);
    return Array.isArray(res.data) ? res.data : [];
  }, [workspaceId, headers]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      try {
        const [, proList] = await Promise.all([
          reloadSaved(),
          loadProTemplateManifest().catch(() => []),
        ]);
        if (!cancelled) setPro(proList || []);
      } catch (e) {
        if (!cancelled) setError(e.response?.data?.message || 'Failed to load templates');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [workspaceId, reloadSaved]);

  useEffect(() => {
    if (!open) return undefined;

    const place = () => {
      const el = rootRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const width = Math.min(420, Math.max(280, window.innerWidth - 24));
      let left = rect.left;
      if (left + width > window.innerWidth - 12) {
        left = Math.max(12, window.innerWidth - width - 12);
      }
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const maxHeight = Math.min(420, Math.max(220, spaceBelow > 240 ? spaceBelow : rect.top - 12));
      const openUp = spaceBelow < 240 && rect.top > spaceBelow;
      setPanelStyle({
        position: 'fixed',
        zIndex: 80,
        left,
        width,
        maxHeight,
        ...(openUp
          ? { bottom: window.innerHeight - rect.top + 6 }
          : { top: rect.bottom + 6 }),
      });
    };

    place();
    const onDoc = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    document.addEventListener('mousedown', onDoc);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      document.removeEventListener('mousedown', onDoc);
    };
  }, [open]);

  const selected = useMemo(
    () => saved.find((t) => String(t.id) === String(value)) || null,
    [saved, value],
  );

  const q = search.trim().toLowerCase();
  const filteredPro = useMemo(
    () => (q ? pro.filter((t) => `${t.name} ${t.description || ''}`.toLowerCase().includes(q)) : pro),
    [pro, q],
  );
  const filteredStarters = useMemo(
    () => (q ? TEMPLATES.filter((t) => `${t.name} ${t.description || ''}`.toLowerCase().includes(q)) : TEMPLATES),
    [q],
  );
  const filteredSaved = useMemo(
    () => (q ? saved.filter((t) => `${t.name} ${t.description || ''}`.toLowerCase().includes(q)) : saved),
    [saved, q],
  );

  const emitPick = (template) => {
    onChange({
      email_template_id: String(template.id),
      subject: preferSubject ? (template.name || '') : undefined,
      name: template.name,
    });
    setOpen(false);
  };

  const pickSaved = (t) => {
    emitPick(t);
  };

  const pickPro = async (meta) => {
    if (disabled || busyId) return;
    setBusyId(`pro:${meta.id}`);
    setError('');
    try {
      let list = saved;
      let existing = list.find((t) => t.category === categoryKey('pro', meta.id));
      if (!existing) {
        existing = await materializePro(workspaceId, headers(), meta);
        list = await reloadSaved();
        existing = list.find((t) => t.id === existing.id) || existing;
      }
      emitPick(existing);
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not use professional template');
    } finally {
      setBusyId(null);
    }
  };

  const pickStarter = async (starter) => {
    if (disabled || busyId) return;
    setBusyId(`starter:${starter.id}`);
    setError('');
    try {
      let list = saved;
      let existing = list.find((t) => t.category === categoryKey('starter', starter.id));
      if (!existing) {
        existing = await materializeStarter(workspaceId, headers(), starter);
        list = await reloadSaved();
        existing = list.find((t) => t.id === existing.id) || existing;
      }
      emitPick(existing);
    } catch (e) {
      setError(e.response?.data?.message || e.message || 'Could not use quick-start template');
    } finally {
      setBusyId(null);
    }
  };

  const renderRow = (key, label, isSelected, busy, onClick) => (
    <button
      key={key}
      type="button"
      className={`template-picker-dd__row${isSelected ? ' is-selected' : ''}`}
      onClick={onClick}
      disabled={Boolean(busyId)}
    >
      <span className="template-picker-dd__row-name">{busy ? 'Saving…' : label}</span>
      {isSelected && <FaCheck className="template-picker-dd__check" />}
    </button>
  );

  return (
    <div className="template-picker-dd" ref={rootRef}>
      <button
        type="button"
        className="template-picker-dd__trigger luxury-modal-input"
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        aria-expanded={open}
      >
        <span className="template-picker-dd__trigger-label">
          {selected ? selected.name : 'Select template…'}
        </span>
        <FaChevronDown className="template-picker-dd__chevron" />
      </button>

      {error && (
        <div className="camp-alert camp-alert--error" style={{ marginTop: 8, fontSize: 12 }}>{error}</div>
      )}

      {open && (
        <div className="template-picker-dd__panel" style={panelStyle || undefined}>
          <input
            type="search"
            className="luxury-modal-input template-picker-dd__search"
            placeholder="Search templates…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />

          {loading ? (
            <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: '8px 0' }}>Loading…</p>
          ) : (
            <div className="template-picker-dd__scroll" style={panelStyle?.maxHeight ? { maxHeight: panelStyle.maxHeight - 56 } : undefined}>
              <p className="template-picker-dd__section-label">
                Quick start ({filteredStarters.length})
              </p>
              <div className="template-picker-dd__list">
                {filteredStarters.map((t) => {
                  const cat = categoryKey('starter', t.id);
                  const matched = saved.find((s) => s.category === cat);
                  const isSelected = matched && String(matched.id) === String(value);
                  return renderRow(
                    t.id,
                    t.name,
                    isSelected,
                    busyId === `starter:${t.id}`,
                    () => pickStarter(t),
                  );
                })}
              </div>

              <p className="template-picker-dd__section-label">
                Professional ({filteredPro.length})
              </p>
              {filteredPro.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: '0 0 12px' }}>
                  No professional templates found.
                </p>
              ) : (
                <div className="template-picker-dd__list">
                  {filteredPro.map((t) => {
                    const cat = categoryKey('pro', t.id);
                    const matched = saved.find((s) => s.category === cat);
                    const isSelected = matched && String(matched.id) === String(value);
                    return renderRow(
                      t.id,
                      t.name,
                      isSelected,
                      busyId === `pro:${t.id}`,
                      () => pickPro(t),
                    );
                  })}
                </div>
              )}

              <p className="template-picker-dd__section-label">
                Saved ({filteredSaved.length})
              </p>
              {filteredSaved.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', fontSize: 12, margin: 0 }}>
                  No saved templates yet.
                </p>
              ) : (
                <div className="template-picker-dd__list">
                  {filteredSaved.map((t) => renderRow(
                    t.id,
                    t.name,
                    String(t.id) === String(value),
                    false,
                    () => pickSaved(t),
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
