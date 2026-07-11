import { useEffect } from 'react';
import {
  SITE_NAME,
  SITE_URL,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_OG_IMAGE,
  getSeoKeywords,
} from '../constants/site';
import { useSeoForPath } from '../context/SeoContext';

const SEO_MARKER = 'data-seo-managed';

function setMeta(attr, key, content) {
  if (content == null || content === '') return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute(SEO_MARKER, 'true');
  el.setAttribute('content', content);
}

function setLink(rel, href) {
  if (!href) return;
  let el = document.head.querySelector(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute(SEO_MARKER, 'true');
  el.setAttribute('href', href);
}

function setJsonLd(id, data) {
  const selector = `script#${id}[${SEO_MARKER}]`;
  let el = document.head.querySelector(selector);
  if (!data) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('script');
    el.id = id;
    el.type = 'application/ld+json';
    el.setAttribute(SEO_MARKER, 'true');
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

/**
 * Updates document title and meta tags for the current route.
 * Static tags in public/index.html cover first paint; this keeps them in sync after client navigation.
 * Admin-managed values from /api/site/seo are merged with optional prop overrides.
 */
export default function SeoHead({
  path = '/',
  title: titleOverride,
  description: descriptionOverride,
  keywords: keywordsOverride,
  image: imageOverride,
  type = 'website',
  noindex: noindexOverride,
  jsonLd = null,
}) {
  const seo = useSeoForPath(path);

  const title = titleOverride ?? seo.title;
  const description = descriptionOverride ?? seo.description ?? DEFAULT_SEO_DESCRIPTION;
  const keywords = keywordsOverride ?? seo.keywords ?? getSeoKeywords(path);
  const image = imageOverride ?? seo.image ?? DEFAULT_OG_IMAGE;
  const noindex = noindexOverride ?? seo.noindex ?? false;

  useEffect(() => {
    const pageTitle = title
      ? (title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`)
      : `${SITE_NAME} — Email marketing platform for growing teams`;
    const canonicalPath = path.startsWith('/') ? path : `/${path}`;
    const url =
      canonicalPath === '/'
        ? `${SITE_URL}/`
        : `${SITE_URL}${canonicalPath}`;

    document.title = pageTitle;

    setMeta('name', 'description', description);
    setMeta('name', 'keywords', keywords);
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');

    setMeta('property', 'og:site_name', SITE_NAME);
    setMeta('property', 'og:title', pageTitle);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:url', url);
    setMeta('property', 'og:image', image);

    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', pageTitle);
    setMeta('name', 'twitter:description', description);
    setMeta('name', 'twitter:image', image);

    setLink('canonical', url);
    setJsonLd('seo-json-ld', jsonLd);

    return () => setJsonLd('seo-json-ld', null);
  }, [title, description, path, keywords, image, type, noindex, jsonLd]);

  return null;
}
