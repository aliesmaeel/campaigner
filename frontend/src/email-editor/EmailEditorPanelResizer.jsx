import { useEffect, useRef } from 'react';

const STORAGE_KEY = 'campaigner.emailEditorPanelWidths';
const DEFAULTS = { left: 360, right: 350 };
const LIMITS = {
  left: { min: 240, max: 560 },
  right: { min: 280, max: 560 },
};

function loadWidths() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return {
      left: clamp(parsed.left ?? DEFAULTS.left, LIMITS.left.min, LIMITS.left.max),
      right: clamp(parsed.right ?? DEFAULTS.right, LIMITS.right.min, LIMITS.right.max),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function findPanels(root) {
  const layout = root.querySelector('[class*="StandardLayout"]');
  if (!layout) return null;

  const siders = layout.querySelectorAll(':scope > .arco-layout-sider');
  if (siders.length < 2) return null;

  return { left: siders[0], right: siders[siders.length - 1] };
}

function applyWidth(sider, width) {
  sider.style.width = `${width}px`;
  sider.style.minWidth = `${width}px`;
  sider.style.maxWidth = `${width}px`;
  sider.style.flex = `0 0 ${width}px`;
}

function ensureHandle(sider, className, title, onPointerDown) {
  let handle = sider.querySelector(`.${className.split(' ')[0]}`);
  if (!handle) {
    handle = document.createElement('div');
    handle.className = className;
    handle.title = title;
    sider.appendChild(handle);
  }
  handle.onpointerdown = onPointerDown;
  return handle;
}

export default function EmailEditorPanelResizer({ containerRef }) {
  const widthsRef = useRef(loadWidths());
  const dragRef = useRef(null);

  useEffect(() => {
    const root = containerRef.current;
    if (!root) return undefined;

    const onPointerMove = (event) => {
      const drag = dragRef.current;
      if (!drag) return;

      const delta = event.clientX - drag.startX;
      const { side, sider } = drag;
      const limits = LIMITS[side];
      const next = clamp(
        drag.startWidth + (side === 'left' ? delta : -delta),
        limits.min,
        limits.max,
      );

      widthsRef.current = { ...widthsRef.current, [side]: next };
      applyWidth(sider, next);
      document.body.classList.add('ee-panel-resizing');
    };

    const onPointerUp = () => {
      if (!dragRef.current) return;
      dragRef.current = null;
      document.body.classList.remove('ee-panel-resizing');
      localStorage.setItem(STORAGE_KEY, JSON.stringify(widthsRef.current));
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    const startDrag = (side, sider, event) => {
      if (side === 'left' && sider.classList.contains('arco-layout-sider-collapsed')) return;
      event.preventDefault();
      dragRef.current = {
        side,
        sider,
        startX: event.clientX,
        startWidth: sider.getBoundingClientRect().width,
      };
      document.body.classList.add('ee-panel-resizing');
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
    };

    const sync = () => {
      const panels = findPanels(root);
      if (!panels) return;

      const { left, right } = widthsRef.current;
      if (!panels.left.classList.contains('arco-layout-sider-collapsed')) {
        applyWidth(panels.left, left);
      }
      applyWidth(panels.right, right);

      ensureHandle(
        panels.left,
        'ee-panel-resize-handle ee-panel-resize-handle--left',
        'Drag to resize blocks panel',
        (e) => startDrag('left', panels.left, e),
      );
      ensureHandle(
        panels.right,
        'ee-panel-resize-handle ee-panel-resize-handle--right',
        'Drag to resize settings panel',
        (e) => startDrag('right', panels.right, e),
      );
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });

    return () => {
      observer.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      document.body.classList.remove('ee-panel-resizing');
      dragRef.current = null;
      root.querySelectorAll('.ee-panel-resize-handle').forEach((el) => el.remove());
    };
  }, [containerRef]);

  return null;
}
