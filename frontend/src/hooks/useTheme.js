import { useState, useEffect, useCallback } from 'react';

const readTheme = () => localStorage.getItem('theme') || 'light';

export function useTheme() {
  const [theme, setThemeState] = useState(readTheme);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === 'theme' && e.newValue) setThemeState(e.newValue);
    };
    const onThemeChange = (e) => {
      if (e.detail) setThemeState(e.detail);
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('themechange', onThemeChange);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('themechange', onThemeChange);
    };
  }, []);

  const persist = (next) => {
    localStorage.setItem('theme', next);
    localStorage.setItem('lte-theme', next);
    window.dispatchEvent(new CustomEvent('themechange', { detail: next }));
  };

  const setTheme = useCallback((next) => {
    setThemeState(next);
    persist(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      persist(next);
      return next;
    });
  }, []);

  return { theme, isDark: theme === 'dark', toggleTheme, setTheme };
}
