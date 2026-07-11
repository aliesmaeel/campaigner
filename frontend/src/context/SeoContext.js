import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { API_BASE as API } from '../config';
import {
  DEFAULT_OG_IMAGE,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_SEO_KEYWORDS,
  getSeoFallback,
} from '../constants/site';

const SeoContext = createContext(null);

function normalizePath(path = '/') {
  if (!path || path === '/') return '/';
  return path.startsWith('/') ? path : `/${path}`;
}

function pickString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
  }
  return null;
}

export function SeoProvider({ children }) {
  const [data, setData] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;

    axios.get(`${API}/site/seo`)
      .then((response) => {
        if (!cancelled) {
          setData(response.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setData(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoaded(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const getSeoForPath = useCallback((path = '/') => {
    const normalized = normalizePath(path);
    const fallback = getSeoFallback(normalized);
    const global = data?.global ?? {};
    const page = data?.pages?.[normalized] ?? {};

    const description = pickString(
      page.description,
      global.default_description,
      fallback.description,
      DEFAULT_SEO_DESCRIPTION
    );
    const keywords = pickString(
      page.keywords,
      global.default_keywords,
      fallback.keywords,
      DEFAULT_SEO_KEYWORDS
    );
    const image = pickString(
      page.og_image_url,
      global.default_og_image_url,
      DEFAULT_OG_IMAGE
    );

    return {
      title: pickString(page.title, fallback.title),
      description,
      keywords,
      image,
      noindex: page.noindex ?? fallback.noindex ?? false,
      robots: page.noindex ? 'noindex, nofollow' : (global.default_robots || 'index, follow'),
    };
  }, [data]);

  const value = useMemo(() => ({
    loaded,
    data,
    getSeoForPath,
    refresh: async () => {
      const response = await axios.get(`${API}/site/seo`);
      setData(response.data);
      return response.data;
    },
  }), [loaded, data, getSeoForPath]);

  return (
    <SeoContext.Provider value={value}>
      {children}
    </SeoContext.Provider>
  );
}

export function useSeo() {
  const context = useContext(SeoContext);
  if (!context) {
    throw new Error('useSeo must be used within SeoProvider');
  }
  return context;
}

export function useSeoForPath(path = '/') {
  const { getSeoForPath } = useSeo();
  return getSeoForPath(path);
}
