import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FULL_BLEED_TYPES, LandingBlock, blockDeviceStyle, blockHiddenOn, cssEscape, hoverDeclarations, hoverTransition } from '../LandingPagePreview';
import { CONTAINER_CHILD_TYPES, childrenOf, findBlock, isContainer, isPopup } from './blockTree';
import { UI_ICONS } from './blockIcons';
import { MIME_MOVE, isDragOfOurs, readDrag } from './dnd';

// Fixed viewport widths. The frame is scaled down when the canvas is narrower than the device.
/** Plain-language description of when a popup opens. */
const POPUP_WHEN = (b) => ({
  button: 'on click',
  load: `${b.delay ?? 3}s after load`,
  exit: 'on exit intent',
  scroll: 'at 50% scroll',
}[b.trigger || 'button']);

const DEVICE_WIDTH = { desktop: 1440, tablet: 768, mobile: 390 };

export default function BuilderCanvas({
  blocks, theme, formSettings, selectedId, onSelect,
  onInsert, onMove, onRemove, onDuplicate, onShift,
  device, setDevice, canUndo, canRedo, onUndo, onRedo, readOnly, dragTypeRef: dragTypeRefProp,
}) {
  const innerRef = useRef(null);
  const scrollRef = useRef(null);
  const frameRef = useRef(null);
  const [scale, setScale] = useState(1);
  const [frameHeight, setFrameHeight] = useState(0);
  const [drop, setDrop] = useState(null); // { index, y }

  // Scale the device frame to fit the canvas width, keeping the layout at the real viewport size.
  useLayoutEffect(() => {
    const scrollEl = scrollRef.current;
    const frameEl = frameRef.current;
    if (!scrollEl || !frameEl) return undefined;
    const width = DEVICE_WIDTH[device];
    const measure = () => {
      const available = scrollEl.clientWidth - 56;
      const next = Math.min(1, available / width);
      setScale(next);
      setFrameHeight(frameEl.offsetHeight * next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(scrollEl);
    ro.observe(frameEl);
    return () => ro.disconnect();
  }, [device]);
  const [draggingId, setDraggingId] = useState(null);
  const dragTypeRef = dragTypeRefProp;
  const [over, setOver] = useState(false);

  /**
   * Work out where a drop would land: the innermost block list under the pointer
   * (root page or a container) and the index within it. `y` is relative to that list.
   */
  const computeDrop = (target, clientY, dragKind, dragValue) => {
    const inner = innerRef.current;
    if (!inner) return null;
    let listEl = target?.closest?.('[data-list-parent]') || inner;
    let parentId = listEl.getAttribute('data-list-parent') || null;
    // Containers cannot hold containers / full-bleed blocks, nor themselves.
    if (parentId !== null) {
      const type = dragKind === 'new' ? dragValue : findBlock(blocks, dragValue)?.block?.type;
      if (!type || !CONTAINER_CHILD_TYPES.includes(type) || dragValue === parentId) {
        listEl = inner;
        parentId = null;
      }
    }
    const listRect = listEl.getBoundingClientRect();
    const els = Array.from(listEl.children).filter((el) => el.hasAttribute('data-block-id'));
    for (let i = 0; i < els.length; i += 1) {
      const r = els[i].getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { parentId, index: i, y: (r.top - listRect.top) / scale };
    }
    if (els.length === 0) return { parentId, index: 0, y: null };
    const last = els[els.length - 1].getBoundingClientRect();
    return { parentId, index: els.length, y: (last.bottom - listRect.top) / scale };
  };

  const onDragOver = (e) => {
    if (readOnly || !isDragOfOurs(e)) return;
    e.preventDefault();
    const moving = Array.from(e.dataTransfer.types).includes(MIME_MOVE);
    e.dataTransfer.dropEffect = moving ? 'move' : 'copy';
    // dataTransfer values are unreadable during dragover; use the id/type captured at drag start.
    const next = computeDrop(e.target, e.clientY, moving ? 'move' : 'new', moving ? draggingId : dragTypeRef.current);
    setOver(true);
    setDrop((prev) => (prev && next && prev.parentId === next.parentId && prev.index === next.index && prev.y === next.y ? prev : next));
  };

  const onDragLeave = (e) => {
    if (e.currentTarget.contains(e.relatedTarget)) return;
    setDrop(null);
    setOver(false);
  };

  const onDrop = (e) => {
    e.preventDefault();
    const drag = readDrag(e);
    const target = drop ? { parentId: drop.parentId, index: drop.index } : { parentId: null, index: blocks.length };
    setDrop(null);
    setOver(false);
    setDraggingId(null);
    if (!drag) return;
    if (drag.kind === 'new') onInsert(drag.value, target.index, null, target.parentId);
    else onMove(drag.value, target.index, target.parentId);
  };

  const renderBlock = (block, i, siblings, parentId) => {
    const selected = block.id === selectedId;
    const cls = ['lpb-block'];
    if (selected) cls.push('lpb-block--selected');
    if (draggingId === block.id) cls.push('lpb-block--dragging');
    const hidden = blockHiddenOn(block, mobile);
    if (hidden) cls.push('lpb-block--hidden');
    const bleed = FULL_BLEED_TYPES.includes(block.type) || (block.type === 'html' && block.full_width);
    if (parentId === null && bleed) cls.push('lpb-block--bleed');
    if (parentId === null && block.type === 'header') cls.push(i === 0 ? 'lpb-block--header-first' : 'lpb-block--header');
    if (isContainer(block)) cls.push('lpb-block--container');
    if (isPopup(block)) cls.push('lpb-block--popup');
    const kids = childrenOf(block);
    const w = Number(block.container_width) >= 320 ? Math.min(1400, Number(block.container_width)) : null;
    const cCols = isContainer(block) && !mobile ? Math.max(1, Math.min(4, Number(block.columns) || 1)) : 1;
    const cGap = block.gap === null || block.gap === undefined || block.gap === '' ? 20 : Math.max(0, Math.min(80, Number(block.gap)));
    return (
      <div
        key={block.id}
        id={`lpb-b-${block.id}`}
        data-block-id={block.id}
        className={cls.join(' ')}
        style={blockDeviceStyle(block, mobile)}
        onClick={(e) => { e.stopPropagation(); onSelect(block.id); }}
        onDragEnd={() => { setDraggingId(null); setDrop(null); setOver(false); }}
      >
        <div className="lpb-block__label">{block.type}</div>
        {hidden ? <div className="lpb-block__hidden">Hidden on {mobile ? 'mobile' : 'desktop'}</div> : null}
        <div className="lpb-block__tools" onClick={(e) => e.stopPropagation()}>
          <span
            className="lpb-block__tool lpb-block__tool--grip"
            title="Drag to reorder"
            draggable={!readOnly}
            onDragStart={(e) => {
              e.stopPropagation();
              e.dataTransfer.setData(MIME_MOVE, block.id);
              e.dataTransfer.effectAllowed = 'move';
              const wrapper = e.currentTarget.closest('.lpb-block');
              if (wrapper) e.dataTransfer.setDragImage(wrapper, 24, 24);
              setDraggingId(block.id);
            }}
          >
            {UI_ICONS.grip}
          </span>
          <button type="button" className="lpb-block__tool" title="Move up" disabled={readOnly || i === 0} onClick={() => onShift(block.id, -1)}>{UI_ICONS.up}</button>
          <button type="button" className="lpb-block__tool" title="Move down" disabled={readOnly || i === siblings.length - 1} onClick={() => onShift(block.id, 1)}>{UI_ICONS.down}</button>
          <button type="button" className="lpb-block__tool" title="Duplicate" disabled={readOnly} onClick={() => onDuplicate(block.id)}>{UI_ICONS.copy}</button>
          <button type="button" className="lpb-block__tool" title="Delete" disabled={readOnly} onClick={() => onRemove(block.id)}>{UI_ICONS.trash}</button>
        </div>
        {isPopup(block) ? (
          <div className="lpb-popup">
            {(block.trigger || 'button') === 'button' ? (
              <div className="lpb-popup__trigger" style={{ background: theme.accent }}>{block.trigger_label || "Open"}</div>
            ) : null}
            <div className="lpb-popup__card" style={{ maxWidth: Number(block.container_width) >= 320 ? Math.min(1400, Number(block.container_width)) : 520 }}>
              <span className="lpb-popup__x" aria-hidden="true">×</span>
              <div className="lpb-popup__tag">
                Popup · opens {POPUP_WHEN(block)}
              </div>
              {block.title ? <h2 className="lpb-popup__title">{block.title}</h2> : null}
              <div data-list-parent={block.id} style={{ position: 'relative' }}>
                {kids.length === 0 && <div className="lpb-container__empty">Popup — drop blocks here</div>}
                {kids.map((c, j) => renderBlock(c, j, kids, block.id))}
                {drop && drop.parentId === block.id && drop.y !== null && <div className="lpb-drop-line" style={{ top: drop.y }} />}
              </div>
            </div>
          </div>
        ) : isContainer(block) ? (
          <div
            className="lpb-container"
            data-list-parent={block.id}
            style={{
              maxWidth: w || undefined,
              margin: '0 auto',
              position: 'relative',
              ...(cCols > 1 ? { display: 'grid', gridTemplateColumns: `repeat(${cCols}, minmax(0, 1fr))`, gap: cGap, alignItems: 'start' } : {}),
            }}
          >
            {kids.length === 0 && <div className="lpb-container__empty" style={cCols > 1 ? { gridColumn: `span ${cCols}` } : undefined}>Container — drop blocks here</div>}
            {kids.map((c, j) => renderBlock(c, j, kids, block.id))}
            {drop && drop.parentId === block.id && drop.y !== null && <div className="lpb-drop-line" style={{ top: drop.y }} />}
          </div>
        ) : (
          <LandingBlock block={block} theme={theme} formSettings={formSettings} first={parentId === null && i === 0} mobile={mobile} />
        )}
      </div>
    );
  };

  const mobile = device === 'mobile';

  // Hover states cannot be expressed inline, so they go into a scoped stylesheet
  // built from the same values the published page uses.
  const hoverCss = useMemo(() => {
    const rules = [];
    const walk = (list) => (list || []).forEach((b) => {
      const decl = hoverDeclarations(b.css);
      if (decl) {
        const id = `#lpb-b-${cssEscape(b.id)}`;
        rules.push(`${id}{${hoverTransition(b.css)}}`);
        rules.push(`${id}:hover{${decl}}`);
      }
      walk(childrenOf(b));
    });
    walk(blocks);
    return rules.join('');
  }, [blocks]);
  const pageStyle = {
    width: DEVICE_WIDTH[device],
    maxWidth: 'none',
    transform: scale < 1 ? `scale(${scale})` : undefined,
    transformOrigin: 'top left',
    background: theme.bg,
    color: theme.text,
    fontFamily: theme.font,
    lineHeight: 1.55,
  };

  return (
    <div className="lpb-canvas">
      <div className="lpb-canvas__bar">
        <div className="lpb-devices">
          {['desktop', 'tablet', 'mobile'].map((d) => (
            <button key={d} type="button" className={`lpb-icon-btn${device === d ? ' lpb-icon-btn--active' : ''}`} title={`${d} preview`} onClick={() => setDevice(d)}>
              {UI_ICONS[d]}
            </button>
          ))}
        </div>
        <div className="lpb-row">
          <button type="button" className="lpb-icon-btn lpb-icon-btn--boxed" title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={onUndo}>{UI_ICONS.undo}</button>
          <button type="button" className="lpb-icon-btn lpb-icon-btn--boxed" title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={onRedo}>{UI_ICONS.redo}</button>
        </div>
      </div>

      <style>{hoverCss}</style>
      <div className="lpb-canvas__scroll" ref={scrollRef} onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop} onClick={() => onSelect(null)}>
        <div className="lpb-canvas__scale" style={{ width: DEVICE_WIDTH[device] * scale, height: frameHeight || undefined }}>
        <div ref={frameRef} className={`lpb-page${selectedId === null ? ' lpb-page--focus' : ''}${over ? ' lpb-page--over' : ''}`} style={pageStyle}>
          {selectedId === null && <div className="lpb-page__tag">Page</div>}
          <div className="lpb-page__inner" ref={innerRef} data-list-parent="" style={{ maxWidth: theme.maxWidth, margin: '0 auto', padding: '48px 20px 24px' }}>
            {blocks.length === 0 && (
              <div className="lpb-page__empty">
                <strong>Your page is empty</strong>
                <span>Drag a block from the left panel and drop it here.</span>
              </div>
            )}
            {blocks.map((block, i) => renderBlock(block, i, blocks, null))}
            {drop && drop.parentId === null && drop.y !== null && <div className="lpb-drop-line" style={{ top: drop.y }} />}
          </div>
        </div>
        </div>
        {scale < 1 ? <div className="lpb-canvas__zoom">{Math.round(scale * 100)}% · {DEVICE_WIDTH[device]}px</div> : null}
      </div>
    </div>
  );
}
