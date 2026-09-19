import React, { useState } from 'react';
import { BLOCK_GROUPS, BLOCK_TYPES } from '../LandingPagePreview';
import { BLOCK_ICONS, UI_ICONS } from './blockIcons';
import { MIME_MOVE, MIME_NEW, isDragOfOurs, readDrag } from './dnd';
import { flattenBlocks, findBlock } from './blockTree';

export function blockSummary(b) {
  switch (b.type) {
    case 'hero': return b.headline || '';
    case 'text': return (b.body || '').slice(0, 40);
    case 'button': return b.label || '';
    case 'features': return b.heading || `${(b.items || []).length} items`;
    case 'testimonial': return b.testimonials?.length ? `${b.testimonials.length} people` : (b.author || (b.quote || '').slice(0, 40));
    case 'video': return b.caption || b.url || '';
    case 'image': return b.alt || b.url || '';
    case 'spacer': return `${b.height || 40}px`;
    case 'header': return b.logo_text || `${(b.links || []).length} links`;
    case 'swiper': return `${(b.slides || []).length} slides`;
    case 'list': return b.heading || `${(b.entries || []).length} items`;
    case 'footer': return b.logo_text || `${(b.footer_columns || []).length} columns`;
    case 'copyright': return b.text || '';
    case 'container': return `${(b.children || []).length} blocks`;
    case 'popup': return b.title || `${(b.children || []).length} blocks`;
    case 'accordion': return b.heading || `${(b.faqs || []).length} questions`;
    case 'stats': return `${(b.stats || []).length} numbers`;
    case 'logos': return `${(b.logos || []).length} logos`;
    case 'pricing': return b.heading || `${(b.plans || []).length} plans`;
    case 'cta': return b.heading || '';
    case 'gallery': return `${(b.images || []).length} images`;
    case 'html': {
      const tag = (b.html || '').match(/<([a-z][\w-]*)/i);
      return b.html ? `<${(tag ? tag[1] : 'html').toLowerCase()}> · ${(b.html || '').length} chars` : 'empty';
    }
    default: return '';
  }
}

export default function BlockPalette({ blocks, selectedId, onSelect, onAdd, onMove, readOnly, dragTypeRef }) {
  const [tab, setTab] = useState('block');
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState({});
  const [layerDrop, setLayerDrop] = useState(null); // { id, where: 'before'|'after' }

  const onLayerDragOver = (e, b) => {
    if (readOnly || !isDragOfOurs(e)) return;
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const where = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
    setLayerDrop((prev) => (prev?.id === b.id && prev.where === where ? prev : { id: b.id, where }));
  };

  const onLayerDrop = (e, b) => {
    e.preventDefault();
    const drag = readDrag(e);
    setLayerDrop(null);
    if (!drag) return;
    const found = findBlock(blocks, b.id);
    if (!found) return;
    const where = e.clientY < e.currentTarget.getBoundingClientRect().top + e.currentTarget.offsetHeight / 2 ? 0 : 1;
    const target = found.index + where;
    if (drag.kind === 'move') onMove(drag.value, target, found.parentId);
    else onAdd(drag.value, target, null, found.parentId);
  };

  return (
    <div className="lpb-panel lpb-panel--left">
      <div className="lpb-tabs" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
        <button type="button" className={`lpb-tab${tab === 'block' ? ' lpb-tab--active' : ''}`} onClick={() => setTab('block')}>Block</button>
        <button type="button" className={`lpb-tab${tab === 'layer' ? ' lpb-tab--active' : ''}`} onClick={() => setTab('layer')}>Layer</button>
      </div>

      {tab === 'block' && (
        <div className="lpb-panel__scroll">
          <div className="lpb-search">
            <span className="lpb-search__icon">{UI_ICONS.search}</span>
            <input
              className="lpb-input"
              placeholder="Search blocks"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query ? <button type="button" className="lpb-search__clear" onClick={() => setQuery('')} aria-label="Clear search">×</button> : null}
          </div>

          {(() => {
            const q = query.trim().toLowerCase();
            const match = (bt) => !q || bt.label.toLowerCase().includes(q) || bt.type.includes(q) || (bt.keywords || '').includes(q);
            const groups = BLOCK_GROUPS
              .map((g) => ({ name: g, items: BLOCK_TYPES.filter((bt) => bt.group === g && match(bt)) }))
              .filter((g) => g.items.length > 0);

            if (groups.length === 0) {
              return <div className="lpb-layers__empty">No blocks match “{query}”.</div>;
            }

            return groups.map((g) => {
              const open = q ? true : closed[g.name] !== true;
              return (
                <React.Fragment key={g.name}>
                  <button
                    type="button"
                    className={`lpb-section${open ? '' : ' lpb-section--closed'}`}
                    onClick={() => setClosed((c) => ({ ...c, [g.name]: open }))}
                  >
                    <span>{g.name}</span>{UI_ICONS.chevron}
                  </button>
                  {open && (
                    <div className="lpb-palette">
                      {g.items.map((bt) => {
                        const disabled = readOnly;
                        return (
                          <button
                            key={bt.type}
                            type="button"
                            className="lpb-card"
                            draggable={!disabled}
                            disabled={disabled}
                            title={`Drag onto the page or click to add ${bt.label}`}
                            onDragStart={(e) => {
                              e.dataTransfer.setData(MIME_NEW, bt.type);
                              e.dataTransfer.effectAllowed = 'copy';
                              if (dragTypeRef) dragTypeRef.current = bt.type;
                            }}
                            onDragEnd={() => { if (dragTypeRef) dragTypeRef.current = null; }}
                            onClick={() => !disabled && onAdd(bt.type)}
                          >
                            {BLOCK_ICONS[bt.type]}
                            <span>{bt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </React.Fragment>
              );
            });
          })()}
          <div className="lpb-palette__hint">Drag a block onto the page, or click to add it below the selected block.</div>
        </div>
      )}

      {tab === 'layer' && (
        <div className="lpb-panel__scroll">
          {blocks.length === 0 ? (
            <div className="lpb-layers__empty">No blocks yet.</div>
          ) : (
            <div className="lpb-layers" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setLayerDrop(null); }}>
              {flattenBlocks(blocks).map(({ block: b, depth }) => {
                const cls = ['lpb-layer'];
                if (depth) cls.push('lpb-layer--child');
                if (b.id === selectedId) cls.push('lpb-layer--active');
                if (layerDrop?.id === b.id) cls.push(`lpb-layer--drop-${layerDrop.where}`);
                return (
                  <div
                    key={b.id}
                    className={cls.join(' ')}
                    onClick={() => onSelect(b.id)}
                    onDragOver={(e) => onLayerDragOver(e, b)}
                    onDrop={(e) => onLayerDrop(e, b)}
                  >
                    <span
                      className="lpb-layer__grip"
                      draggable={!readOnly}
                      onDragStart={(e) => {
                        e.stopPropagation();
                        e.dataTransfer.setData(MIME_MOVE, b.id);
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                    >
                      {UI_ICONS.grip}
                    </span>
                    <span className="lpb-layer__type">{b.type}</span>
                    <span className="lpb-layer__label">{blockSummary(b)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
