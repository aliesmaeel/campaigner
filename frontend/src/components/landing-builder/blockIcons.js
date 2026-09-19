import React from 'react';

const P = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const BLOCK_ICONS = {
  hero: <svg {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 9h10M7 13h6" /></svg>,
  text: <svg {...P}><path d="M5 5h14M12 5v14M8 19h8" /></svg>,
  image: <svg {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M21 17l-5-5-9 8" /></svg>,
  button: <svg {...P}><rect x="3" y="8" width="18" height="8" rx="4" /><path d="M9 12h6" /></svg>,
  form: <svg {...P}><rect x="4" y="4" width="16" height="5" rx="1" /><rect x="4" y="11" width="16" height="5" rx="1" /><rect x="9" y="18" width="6" height="3" rx="1" /></svg>,
  video: <svg {...P}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M10 9l5 3-5 3z" /></svg>,
  features: <svg {...P}><rect x="3" y="4" width="8" height="7" rx="1" /><rect x="13" y="4" width="8" height="7" rx="1" /><rect x="3" y="13" width="8" height="7" rx="1" /><rect x="13" y="13" width="8" height="7" rx="1" /></svg>,
  testimonial: <svg {...P}><path d="M7 8h4v4H8v3H6v-5a2 2 0 012-2zM15 8h4v4h-3v3h-2v-5a2 2 0 012-2z" /></svg>,
  divider: <svg {...P}><path d="M4 12h16" /></svg>,
  spacer: <svg {...P}><path d="M4 5h16M4 19h16M12 9v6M9 12h6" /></svg>,
  header: <svg {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M6 6.5h3" /></svg>,
  swiper: <svg {...P}><rect x="6" y="6" width="12" height="12" rx="2" /><path d="M2 9v6M22 9v6" /></svg>,
  accordion: <svg {...P}><rect x="3" y="4" width="18" height="5" rx="1" /><rect x="3" y="12" width="18" height="8" rx="1" /><path d="M17 6.5h.01M17 14.5h.01" /></svg>,
  stats: <svg {...P}><path d="M5 20V10M12 20V4M19 20v-7" /></svg>,
  logos: <svg {...P}><circle cx="6" cy="12" r="2.5" /><rect x="10" y="9.5" width="5" height="5" rx="1" /><path d="M18 9.5l2.5 5h-5z" /></svg>,
  pricing: <svg {...P}><rect x="3" y="5" width="6" height="14" rx="1" /><rect x="10" y="3" width="6" height="16" rx="1" /><rect x="17" y="7" width="4" height="12" rx="1" /></svg>,
  cta: <svg {...P}><rect x="2" y="6" width="20" height="12" rx="2" /><rect x="13" y="10" width="6" height="4" rx="2" /><path d="M5 10h5M5 14h4" /></svg>,
  gallery: <svg {...P}><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>,
  popup: <svg {...P}><rect x="2" y="5" width="20" height="14" rx="2" opacity="0.35" /><rect x="6" y="8" width="14" height="11" rx="2" /><path d="M10 12h6M10 15h4" /></svg>,
  container: <svg {...P}><rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2" /><rect x="7" y="7" width="10" height="10" rx="1" /></svg>,
  footer: <svg {...P}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 15h18M7 17.5h3" /></svg>,
  copyright: <svg {...P}><circle cx="12" cy="12" r="9" /><path d="M14.5 9.5a3.5 3.5 0 100 5" /></svg>,
  html: <svg {...P}><path d="M8.5 8.5L5 12l3.5 3.5M15.5 8.5L19 12l-3.5 3.5M13.5 5l-3 14" /></svg>,
  list: <svg {...P}><path d="M9 6h11M9 12h11M9 18h11" /><circle cx="4.5" cy="6" r="1" /><circle cx="4.5" cy="12" r="1" /><circle cx="4.5" cy="18" r="1" /></svg>,
};

const S = { width: 12, height: 12, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export const UI_ICONS = {
  up: <svg {...S}><path d="M12 19V5M5 12l7-7 7 7" /></svg>,
  down: <svg {...S}><path d="M12 5v14M5 12l7 7 7-7" /></svg>,
  copy: <svg {...S}><rect x="8" y="8" width="12" height="12" rx="1" /><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3" /></svg>,
  trash: <svg {...S}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>,
  grip: <svg {...S}><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>,
  search: <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>,
  chevron: <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M2 4l4 4 4-4" /></svg>,
  undo: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14L4 9l5-5" /><path d="M4 9h11a5 5 0 010 10h-3" /></svg>,
  redo: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M15 14l5-5-5-5" /><path d="M20 9H9a5 5 0 000 10h3" /></svg>,
  desktop: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8" /></svg>,
  tablet: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M11 18h2" /></svg>,
  mobile: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="7" y="2" width="10" height="20" rx="2" /><path d="M11 18h2" /></svg>,
};
