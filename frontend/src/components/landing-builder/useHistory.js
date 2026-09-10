import { useCallback, useRef, useState } from 'react';

const MAX = 60;
const COALESCE_MS = 700;

/**
 * Undo/redo stack for the page document.
 * `set(next, key)` — a repeated `key` within ~0.7s replaces the top entry, so
 * typing in one field becomes a single undo step.
 * `replace(next)` — swap the present state without touching history (server responses).
 *
 * Bookkeeping happens outside React's updater functions so StrictMode's
 * double-invocation in development cannot record a step twice.
 */
export default function useHistory(initial) {
  const [, rerender] = useState(0);
  const present = useRef(initial);
  const past = useRef([]);
  const future = useRef([]);
  const lastKey = useRef({ key: null, at: 0 });
  const bump = () => rerender((n) => n + 1);

  const set = useCallback((next, key = null) => {
    const prev = present.current;
    const value = typeof next === 'function' ? next(prev) : next;
    if (value === prev) return;
    const now = Date.now();
    const coalesce = key && lastKey.current.key === key && now - lastKey.current.at < COALESCE_MS;
    if (!coalesce) {
      past.current.push(prev);
      if (past.current.length > MAX) past.current.shift();
    }
    lastKey.current = { key, at: now };
    future.current = [];
    present.current = value;
    bump();
  }, []);

  const replace = useCallback((next) => {
    const prev = present.current;
    present.current = typeof next === 'function' ? next(prev) : next;
    bump();
  }, []);

  const undo = useCallback(() => {
    if (past.current.length === 0) return;
    future.current.push(present.current);
    present.current = past.current.pop();
    lastKey.current = { key: null, at: 0 };
    bump();
  }, []);

  const redo = useCallback(() => {
    if (future.current.length === 0) return;
    past.current.push(present.current);
    present.current = future.current.pop();
    lastKey.current = { key: null, at: 0 };
    bump();
  }, []);

  const reset = useCallback((value) => {
    past.current = [];
    future.current = [];
    lastKey.current = { key: null, at: 0 };
    present.current = value;
    bump();
  }, []);

  return {
    state: present.current,
    set,
    replace,
    undo,
    redo,
    reset,
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
  };
}
