import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { FiX } from 'react-icons/fi';
import grapesjs from 'grapesjs';
import gjsNewsletter from 'grapesjs-preset-newsletter';
import 'grapesjs/dist/css/grapes.min.css';
import Layout from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';

// ─── Pre-built templates ────────────────────────────────────────────────────
const EMAIL_BASE_CSS = `
img{display:block!important;max-width:100%!important;height:auto!important;border:0;}
.em-img{width:100%!important;max-width:600px!important;height:auto!important;}
`;

const RESPONSIVE_CSS = `<style type="text/css">
  img{display:block!important;max-width:100%!important;height:auto!important;border:0;}
  .em-img{width:100%!important;max-width:600px!important;height:auto!important;}
  @media only screen and (max-width:600px){
    .em-wrap{padding:16px 8px!important}
    .em-head{padding:20px!important}
    .em-body{padding:24px 20px!important}
    .em-foot{padding:16px 20px!important}
    .em-title{font-size:20px!important;line-height:1.3!important}
    .em-btn{display:block!important;width:100%!important;box-sizing:border-box!important;text-align:center!important}
    .em-code{padding:12px 20px!important}
    .em-step-num{width:28px!important;height:28px!important;font-size:12px!important}
    .em-badge{padding:16px 20px!important}
  }
</style>`;

const UNSUBSCRIBE_FOOTER_ROW = `
      <tr><td class="em-foot" style="background:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
        <p style="margin:0;color:#9ca3af;font-size:12px;">
          You are receiving this email because you subscribed to our list.<br>
          <a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>
        </p>
      </td></tr>`;

/** GrapesJS block + table snippet for custom designs */
const UNSUBSCRIBE_FOOTER_BLOCK = `
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:16px auto 0;font-family:Arial,sans-serif;">
  <tbody>${UNSUBSCRIBE_FOOTER_ROW}
  </tbody>
</table>`;

/** GrapesJS getHtml() often includes <body>; strip before we wrap in buildHtmlFromEditor. */
function stripDocumentWrapper(html) {
  if (!html) return '';
  let out = html.trim();
  const bodyMatch = out.match(/<body[^>]*>([\s\S]*)<\/body>/i);
  if (bodyMatch) {
    out = bodyMatch[1];
  }
  out = out.replace(/<\/?html[^>]*>/gi, '').trim();
  return out;
}

/** Append standard footer when design has no unsubscribe link. */
function ensureUnsubscribeFooterInHtml(html) {
  if (!html) return html;
  if (html.includes('{{unsubscribe_url}}') || /<a\b[^>]*>\s*Unsubscribe\s*<\/a>/i.test(html) || html.includes('em-foot')) {
    return html;
  }
  return html + UNSUBSCRIBE_FOOTER_BLOCK;
}

/** GrapesJS often exports <a> without href; fix before save/send. */
function ensureUnsubscribeLinksInHtml(html) {
  const placeholder = '{{unsubscribe_url}}';
  let out = html;
  if (!out.includes(placeholder) && !/<a\b[^>]*>\s*Unsubscribe\s*<\/a>/i.test(out)) {
    return out;
  }
  out = out.replace(/<a\b([^>]*)>\s*Unsubscribe\s*<\/a>/gi, (full, attrs) => {
    const hrefMatch = attrs.match(/\bhref\s*=\s*["']([^"']*)["']/i);
    if (hrefMatch && hrefMatch[1].trim() && hrefMatch[1].trim() !== '#') {
      return full;
    }
    const cleanAttrs = attrs.replace(/\bhref\s*=\s*["'][^"']*["']/gi, '').trim();
    const prefix = cleanAttrs ? ` ${cleanAttrs}` : '';
    return `<a${prefix} href="${placeholder}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>`;
  });
  return out;
}

const FLUID_IMG_STYLE = 'display:block;width:100%;max-width:100%;height:auto;border:0;';

/** Ensure images scale to the email container on desktop and mobile. */
function normalizeEmailImages(html) {
  if (!html) return html;
  return html.replace(/<img\b([^>]*)>/gi, (full, attrs) => {
    let newAttrs = attrs;

    if (!/\bclass\s*=/i.test(newAttrs)) {
      newAttrs += ' class="em-img"';
    } else if (!/\bem-img\b/.test(newAttrs)) {
      newAttrs = newAttrs.replace(/\bclass\s*=\s*["']([^"']*)["']/i, (m, cls) => `class="${cls} em-img"`);
    }

    if (/\bstyle\s*=/i.test(newAttrs)) {
      newAttrs = newAttrs.replace(/\bstyle\s*=\s*["']([^"']*)["']/i, (m, style) => {
        let s = style.trim().replace(/;\s*$/, '');
        if (!/display\s*:/i.test(s)) s += ';display:block';
        if (!/width\s*:/i.test(s)) s += ';width:100%';
        if (!/max-width\s*:/i.test(s)) s += ';max-width:100%';
        if (!/height\s*:/i.test(s)) s += ';height:auto';
        return `style="${s}"`;
      });
    } else {
      newAttrs += ` style="${FLUID_IMG_STYLE}"`;
    }

    newAttrs = newAttrs.replace(/\bwidth\s*=\s*["']?(\d+)["']?/gi, (m, w) => (
      parseInt(w, 10) < 600 ? '' : m
    ));

    return `<img${newAttrs}>`;
  });
}

const IMAGE_BLOCK_CONTENT = {
  type: 'image',
  attributes: { class: 'em-img', alt: '' },
  style: { width: '100%', 'max-width': '100%', height: 'auto', display: 'block', 'min-height': '80px' },
};

async function uploadEmailImageDataUrl(dataUrl, workspaceId) {
  const token = localStorage.getItem('token');
  const blob = await (await fetch(dataUrl)).blob();
  const ext = (blob.type || 'image/png').split('/')[1]?.replace('jpeg', 'jpg') || 'png';
  const formData = new FormData();
  formData.append('file', blob, `image.${ext}`);
  const res = await axios.post(
    `${API_BASE}/workspaces/${workspaceId}/email-assets`,
    formData,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return res.data?.data?.[0]?.src || null;
}

async function uploadEmailImageFile(file, workspaceId) {
  const token = localStorage.getItem('token');
  const formData = new FormData();
  formData.append('file', file);
  const res = await axios.post(
    `${API_BASE}/workspaces/${workspaceId}/email-assets`,
    formData,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return res.data?.data?.[0] || null;
}

function applyImageToCanvas(editor, src) {
  if (!editor || !src) return;
  const selected = editor.getSelected();
  if (selected?.is?.('image')) {
    selected.addAttributes({ src, class: 'em-img', alt: '' });
    editor.select(selected);
    return;
  }
  editor.addComponents({
    type: 'image',
    attributes: { src, class: 'em-img', alt: '' },
    style: {
      width: '100%',
      'max-width': '100%',
      height: 'auto',
      display: 'block',
      'min-height': '80px',
    },
  });
}

const TEMPLATES = [
  {
    id: 'blank',
    name: 'Blank',
    description: 'Start from scratch',
    color: '#374151',
    html: `${RESPONSIVE_CSS}
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#f9f9f9;padding:40px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-body" style="padding:40px;">
        <p style="margin:0;color:#374151;font-size:16px;line-height:1.7;">Write your email content here.</p>
      </td></tr>${UNSUBSCRIBE_FOOTER_ROW}
    </table>
  </td></tr>
</table>`,
  },
  {
    id: 'newsletter',
    name: 'Newsletter',
    description: 'Clean newsletter layout',
    color: '#1d4ed8',
    html: `${RESPONSIVE_CSS}
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#f3f4f6;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background:#1d4ed8;padding:24px 40px;text-align:center;">
        <h1 class="em-title" style="margin:0;color:#ffffff;font-size:26px;font-weight:700;">Your Company</h1>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;">
        <h2 style="margin:0 0 16px;color:#111827;font-size:22px;">Hello {{first_name}} 👋</h2>
        <p style="margin:0 0 20px;color:#4b5563;font-size:15px;line-height:1.7;">Welcome to our latest newsletter. Here's what we've been working on this month and some exciting updates we want to share with you.</p>
        <p style="margin:0 0 28px;color:#4b5563;font-size:15px;line-height:1.7;">We're thrilled to announce some major improvements to our platform that will make your experience even better.</p>
        <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
          <a class="em-btn" href="#" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:13px 32px;border-radius:6px;font-size:15px;font-weight:600;">Read More →</a>
        </td></tr></table>
      </td></tr>
      <tr><td class="em-foot" style="background:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
        <p style="margin:0;color:#9ca3af;font-size:12px;">You received this because you signed up for our newsletter.<br><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
      </td></tr>
    </table>
  </td></tr>
</table>`,
  },
  {
    id: 'promotional',
    name: 'Promotional',
    description: 'Bold offer with CTA',
    color: '#d97706',
    html: `${RESPONSIVE_CSS}
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#fffbeb;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background:#f59e0b;background:linear-gradient(135deg,#f59e0b,#d97706);padding:48px 40px;text-align:center;">
        <p style="margin:0 0 8px;color:#fffbeb;font-size:14px;font-weight:600;text-transform:uppercase;letter-spacing:2px;">Limited Time Offer</p>
        <h1 class="em-title" style="margin:0 0 12px;color:#ffffff;font-size:48px;font-weight:800;line-height:1;">50% OFF</h1>
        <p style="margin:0;color:#fef3c7;font-size:17px;">Everything in our store — this weekend only</p>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;text-align:center;">
        <p style="margin:0 0 8px;color:#374151;font-size:16px;">Hi {{first_name}},</p>
        <p style="margin:0 0 28px;color:#6b7280;font-size:15px;line-height:1.7;">Don't miss out on our biggest sale of the year. Use the code below at checkout to claim your discount.</p>
        <div class="em-code" style="background:#fffbeb;border:2px dashed #f59e0b;border-radius:8px;padding:16px 32px;display:inline-block;margin-bottom:28px;">
          <span style="color:#d97706;font-size:22px;font-weight:800;letter-spacing:4px;">SAVE50</span>
        </div><br>
        <a class="em-btn" href="#" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:6px;font-size:16px;font-weight:700;">Shop Now →</a>
      </td></tr>
      <tr><td class="em-foot" style="background:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
        <p style="margin:0;color:#9ca3af;font-size:12px;">You are receiving this promotional email from us.<br><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
      </td></tr>
    </table>
  </td></tr>
</table>`,
  },
  {
    id: 'welcome',
    name: 'Welcome',
    description: 'Onboarding email',
    color: '#059669',
    html: `${RESPONSIVE_CSS}
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#f0fdf4;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background:#059669;padding:36px 40px;text-align:center;">
        <div style="width:64px;height:64px;background:#ffffff;border-radius:50%;display:inline-block;line-height:64px;margin-bottom:16px;font-size:28px;">👋</div>
        <h1 class="em-title" style="margin:0;color:#ffffff;font-size:26px;font-weight:700;">Welcome aboard!</h1>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;">
        <p style="margin:0 0 20px;color:#111827;font-size:17px;font-weight:600;">Hi {{first_name}}, we're so glad you're here.</p>
        <p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.7;">Your account is ready. Here's how to get started:</p>
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr><td style="padding:12px 0;border-bottom:1px solid #f3f4f6;">
            <table width="100%"><tr>
              <td class="em-step-num" style="width:36px;height:36px;min-width:36px;background:#d1fae5;border-radius:50%;text-align:center;vertical-align:middle;font-weight:700;color:#059669;font-size:14px;line-height:36px;">1</td>
              <td style="padding-left:14px;color:#374151;font-size:15px;"><strong>Complete your profile</strong> — Add your name and photo</td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:12px 0;border-bottom:1px solid #f3f4f6;">
            <table width="100%"><tr>
              <td class="em-step-num" style="width:36px;height:36px;min-width:36px;background:#d1fae5;border-radius:50%;text-align:center;vertical-align:middle;font-weight:700;color:#059669;font-size:14px;line-height:36px;">2</td>
              <td style="padding-left:14px;color:#374151;font-size:15px;"><strong>Explore features</strong> — Discover what you can do</td>
            </tr></table>
          </td></tr>
          <tr><td style="padding:12px 0;">
            <table width="100%"><tr>
              <td class="em-step-num" style="width:36px;height:36px;min-width:36px;background:#d1fae5;border-radius:50%;text-align:center;vertical-align:middle;font-weight:700;color:#059669;font-size:14px;line-height:36px;">3</td>
              <td style="padding-left:14px;color:#374151;font-size:15px;"><strong>Invite your team</strong> — Collaborate together</td>
            </tr></table>
          </td></tr>
        </table>
        <div style="text-align:center;margin-top:28px;">
          <a class="em-btn" href="#" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;padding:13px 36px;border-radius:6px;font-size:15px;font-weight:600;">Get Started →</a>
        </div>
      </td></tr>
      <tr><td class="em-foot" style="background:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
        <p style="margin:0;color:#9ca3af;font-size:12px;">You are receiving this email because you signed up for our list.<br><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
      </td></tr>
    </table>
  </td></tr>
</table>`,
  },
  {
    id: 'announcement',
    name: 'Announcement',
    description: 'Product or news update',
    color: '#7c3aed',
    html: `${RESPONSIVE_CSS}
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background:#faf5ff;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-body" style="padding:40px 40px 0;text-align:center;">
        <span style="display:inline-block;background:#ede9fe;color:#7c3aed;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:2px;padding:6px 16px;border-radius:20px;">Announcement</span>
        <h1 class="em-title" style="margin:20px 0 16px;color:#111827;font-size:28px;font-weight:800;line-height:1.3;">We're launching something big</h1>
        <p style="margin:0 0 32px;color:#6b7280;font-size:16px;line-height:1.7;">Hi {{first_name}}, after months of hard work, we're excited to share what we've been building.</p>
      </td></tr>
      <tr><td class="em-badge" style="background:#f5f3ff;padding:28px 40px;text-align:center;">
        <p style="margin:0 0 8px;color:#5b21b6;font-size:14px;font-weight:600;">KEY HIGHLIGHTS</p>
        <p style="margin:0;color:#374151;font-size:15px;line-height:1.8;">✦ Feature one — describe it briefly<br>✦ Feature two — describe it briefly<br>✦ Feature three — describe it briefly</p>
      </td></tr>
      <tr><td class="em-body" style="padding:32px 40px;text-align:center;">
        <p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.7;">Ready to experience it? Click below to be among the first to try it.</p>
        <a class="em-btn" href="#" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;padding:13px 36px;border-radius:6px;font-size:15px;font-weight:600;">Learn More →</a>
      </td></tr>
      <tr><td class="em-foot" style="background:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
            <p style="margin:0;color:#9ca3af;font-size:12px;">You are receiving this email because you subscribed to our list.<br><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
          </td></tr>
        </table>
      </td></tr>
    </table>`,
  },
];

// ─── Merge tag list ───────��─────────────────────────────────────────────────
const MERGE_TAGS = [
  { tag: '{{first_name}}',     label: 'First Name' },
  { tag: '{{last_name}}',      label: 'Last Name' },
  { tag: '{{email}}',          label: 'Email' },
  { tag: '{{unsubscribe_url}}', label: 'Unsubscribe link' },
];

// ─── GrapesJS Editor Component ───────────────────────────────────────────────
function EmailEditor({ initialHtml, initialJson, onSave, onSaveTemplate, saveLabel = 'Save Design', workspaceId }) {
  const containerRef = useRef(null);
  const editorRef    = useRef(null);

  useEffect(() => {
    if (!containerRef.current || editorRef.current) return;

    const uploadConfig = workspaceId ? {
      assetManager: {
        autoAdd: 1,
        multiUpload: false,
        uploadFile: (ev) => {
          const files = ev.dataTransfer ? ev.dataTransfer.files : ev.target.files;
          if (!files?.length) return;
          return uploadEmailImageFile(files[0], workspaceId)
            .then((asset) => {
              if (!asset?.src) throw new Error('Upload returned no image URL');
              editor.AssetManager.add(asset);
              applyImageToCanvas(editor, asset.src);
              return asset;
            })
            .catch((err) => {
              console.error('Image upload failed', err);
              window.alert(err.response?.data?.message || 'Image upload failed. Please try again.');
            });
        },
      },
    } : {};

    const editor = grapesjs.init({
      container: containerRef.current,
      height: '100%',
      width: 'auto',
      storageManager: false,
      plugins: [gjsNewsletter],
      pluginsOpts: {
        [gjsNewsletter]: {
          block: (id) => (id === 'image' ? { content: IMAGE_BLOCK_CONTENT } : {}),
        },
      },
      deviceManager: {
        devices: [
          { name: 'Desktop', width: '600px', widthMedia: '600px' },
          { name: 'Tablet', width: '600px', widthMedia: '600px' },
          { name: 'Mobile portrait', width: '375px', widthMedia: '480px' },
        ],
      },
      panels: { defaults: [] },
      blockManager: { appendTo: '#gjs-blocks-panel' },
      styleManager: { appendTo: '#gjs-styles-panel' },
      layerManager: { appendTo: '#gjs-layers-panel' },
      traitManager: { appendTo: '#gjs-traits-panel' },
      ...uploadConfig,
    });

    editor.DomComponents.addType('image', {
      extend: 'image',
      model: {
        defaults: {
          attributes: { class: 'em-img', alt: '' },
          style: {
            width: '100%',
            'max-width': '100%',
            height: 'auto',
            display: 'block',
            'min-height': '80px',
          },
        },
      },
    });

    if (initialJson) {
      try { editor.loadProjectData(JSON.parse(initialJson)); } catch {}
    } else if (initialHtml) {
      editor.setComponents(initialHtml);
    }

    editor.BlockManager.add('unsubscribe-footer', {
      label: 'Unsubscribe footer',
      category: 'Footer',
      content: UNSUBSCRIBE_FOOTER_BLOCK,
    });

    if (workspaceId) {
      const uploadingImageIds = new Set();

      const hostImageComponent = async (component) => {
        if (!component?.is?.('image')) return;
        const src = component.getAttributes()?.src || component.get('src');
        if (!src || !src.startsWith('data:image')) return;
        const id = component.cid;
        if (uploadingImageIds.has(id)) return;
        uploadingImageIds.add(id);
        try {
          const url = await uploadEmailImageDataUrl(src, workspaceId);
          if (url) {
            component.addAttributes({ src: url, class: 'em-img', alt: '' });
          }
        } catch (err) {
          console.error('Failed to upload email image', err);
        } finally {
          uploadingImageIds.delete(id);
        }
      };

      const scanExistingImages = () => {
        if (editorRef.current !== editor) return;
        try {
          const wrapper = editor.getWrapper?.();
          if (!wrapper) return;
          wrapper.findType('image').forEach(hostImageComponent);
        } catch {
          // Editor not fully ready yet
        }
      };

      editor.on('component:add', hostImageComponent);
      editor.on('component:update:attributes', hostImageComponent);
      editor.on('asset:add', (asset) => {
        const src = asset?.get?.('src') || asset?.src;
        if (!src) return;
        const selected = editor.getSelected();
        if (selected?.is?.('image')) {
          const current = selected.getAttributes()?.src;
          if (!current || current.startsWith('data:image')) {
            selected.addAttributes({ src, class: 'em-img', alt: '' });
          }
        }
      });
      editor.onReady(scanExistingImages);

      const scanTimer = setTimeout(scanExistingImages, 500);

      editorRef.current = editor;
      return () => {
        clearTimeout(scanTimer);
        if (editorRef.current) {
          editorRef.current.destroy();
          editorRef.current = null;
        }
      };
    }

    editorRef.current = editor;
    return () => {
      if (editorRef.current) {
        editorRef.current.destroy();
        editorRef.current = null;
      }
    };
  }, [workspaceId]);

  const buildHtmlFromEditor = () => {
    const e = editorRef.current;
    const css  = EMAIL_BASE_CSS + e.getCss({ onlyMatched: false });
    const body = normalizeEmailImages(
      ensureUnsubscribeLinksInHtml(
        ensureUnsubscribeFooterInHtml(stripDocumentWrapper(e.getHtml())),
      ),
    );
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`;
  };

  const handleSave = () => {
    if (!editorRef.current) return;
    onSave({ html: buildHtmlFromEditor(), json: JSON.stringify(editorRef.current.getProjectData()) });
  };

  const insertMergeTag = (tag) => {
    if (!editorRef.current) return;
    const editor = editorRef.current;
    const selected = editor.getSelected();

    // Never insert unsubscribe URL as visible text — always as a link (GrapesJS drops href easily).
    if (tag === '{{unsubscribe_url}}') {
      const linkHtml =
        '<a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a>';
      if (selected?.is('link')) {
        selected.addAttributes({ href: '{{unsubscribe_url}}' });
        if (!selected.get('content')?.trim()) {
          selected.set('content', 'Unsubscribe');
        }
        return;
      }
      if (selected) {
        const parent = selected.parent();
        if (parent) {
          parent.append(linkHtml);
          return;
        }
      }
      editor.addComponents(linkHtml);
      return;
    }

    if (selected) {
      const current = selected.get('content') || '';
      selected.set('content', current + tag);
    }
  };

  const appendUnsubscribeFooter = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.getHtml();
    if (html.includes('{{unsubscribe_url}}')) return;
    editorRef.current.addComponents(UNSUBSCRIBE_FOOTER_BLOCK);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Editor toolbar */}
      <div className="gjs-toolbar-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Merge Tags:</span>
          {MERGE_TAGS.map(m => (
            <button key={m.tag} className="gjs-merge-btn" onClick={() => insertMergeTag(m.tag)} title={m.tag}>
              {m.label}
            </button>
          ))}
          <button type="button" className="gjs-merge-btn" onClick={appendUnsubscribeFooter} title="Add footer with {{unsubscribe_url}}">
            + Unsubscribe footer
          </button>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {onSaveTemplate && (
            <button className="btn btn--secondary btn--sm" title="Save this design as a reusable template" onClick={() => {
              if (!editorRef.current) return;
              onSaveTemplate({ html: buildHtmlFromEditor(), json: JSON.stringify(editorRef.current.getProjectData()) });
            }}>
              Save as Template
            </button>
          )}
          <button className="btn btn--primary btn--sm" title="Save design" onClick={handleSave}>
            {saveLabel}
          </button>
        </div>
      </div>

      {/* Editor layout */}
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        {/* Blocks sidebar */}
        <div className="gjs-side-panel">
          <div className="gjs-side-panel__title">Blocks</div>
          <div id="gjs-blocks-panel" style={{ overflow: 'auto', flex: 1 }} />
        </div>

        {/* Canvas */}
        <div ref={containerRef} style={{ flex: 1, height: '100%' }} />

        {/* Right panels */}
        <div className="gjs-side-panel gjs-side-panel--right">
          <div id="gjs-layers-panel" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', paddingBottom: 8, marginBottom: 8 }} />
          <div className="gjs-side-panel__title">Styles</div>
          <div id="gjs-styles-panel" style={{ overflow: 'auto', flex: 1 }} />
          <div id="gjs-traits-panel" />
        </div>
      </div>
    </div>
  );
}

export { TEMPLATES, EmailEditor };

// ─── Step indicators ─────────────────────────────────────────────────────────
const STEPS = ['Details', 'Design', 'Audience', 'Review'];
const REPORT_STEP = 4;

const EVENT_LABELS = {
  open: 'Open',
  click: 'Click',
  spam_report: 'Reported spam',
  unsubscribe: 'Unsubscribed',
};

// ─── Main CampaignEditor component ──────────────────────────────────────────
export default function CampaignEditor() {
  const { workspaceId, campaignId } = useParams();
  const navigate = useNavigate();

  const [campaign, setCampaign] = useState(null);
  const [loading, setLoading]   = useState(true);
  const [step, setStep]         = useState(0); // 0=Details 1=Design 2=Audience 3=Review
  const [saving, setSaving]     = useState(false);
  const [sending, setSending]   = useState(false);
  const [error, setError]       = useState(null);
  const [tags, setTags]         = useState([]);

  // Step 0 — details (mirror campaign fields for editing)
  const [details, setDetails] = useState({ name: '', subject: '', from_name: '', from_email: '', reply_to: '' });

  // Step 1 — design
  const [selectedTemplate, setSelectedTemplate]   = useState(null);
  const [selectedTemplateHtml, setSelectedTemplateHtml] = useState('');
  const [selectedTemplateJson, setSelectedTemplateJson] = useState('');
  const [editorMode, setEditorMode] = useState(false);
  const [savedHtml, setSavedHtml]   = useState('');
  const [savedJson, setSavedJson]   = useState('');

  // Saved templates
  const [savedTemplates, setSavedTemplates]             = useState([]);
  const [showSaveTemplateModal, setShowSaveTemplateModal] = useState(false);
  const [pendingTemplateData, setPendingTemplateData]   = useState(null);
  const [templateName, setTemplateName]                 = useState('');
  const [templateDesc, setTemplateDesc]                 = useState('');
  const [templateSaving, setTemplateSaving]             = useState(false);

  // Step 2 — audience
  const [audienceType, setAudienceType] = useState('all');
  const [audienceTagIds, setAudienceTagIds] = useState([]);

  // Step 3 — schedule
  const [sendType, setSendType]       = useState('now'); // 'now' | 'schedule'
  const [scheduledAt, setScheduledAt] = useState('');

  // Report (sent campaigns)
  const [engagement, setEngagement] = useState(null);
  const [engagementLoading, setEngagementLoading] = useState(false);
  const [relaunching, setRelaunching] = useState(false);
  const [sendingStatus, setSendingStatus] = useState(null);
  const fromEmailManual = useRef(false);

  const handleFromNameChange = (from_name) => {
    setDetails(d => ({
      ...d,
      from_name,
      ...(sendingStatus?.domain && !fromEmailManual.current
        ? { from_email: suggestedFromEmail(from_name, sendingStatus.domain) }
        : {}),
    }));
  };

  const handleFromEmailChange = (from_email) => {
    fromEmailManual.current = true;
    setDetails(d => ({ ...d, from_email }));
  };

  const token   = () => localStorage.getItem('token');
  const headers = () => ({ Authorization: `Bearer ${token()}` });

  useEffect(() => {
    loadCampaign();
    loadTags();
    loadSavedTemplates();
    loadSendingStatus();
  }, [campaignId]);

  const loadSendingStatus = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/sending-domain`,
        { headers: headers() }
      );
      setSendingStatus(res.data);
    } catch {
      setSendingStatus(null);
    }
  };

  useEffect(() => {
    if (!sendingStatus || !campaign || fromEmailManual.current) return;
    setDetails(d => {
      if (d.from_email) return d;
      const name = d.from_name || sendingStatus.ses_sender_name || '';
      const domain = sendingStatus.domain;
      let from_email = '';
      if (name && domain) {
        from_email = suggestedFromEmail(name, domain);
      } else if (sendingStatus.ses_sender_email) {
        from_email = sendingStatus.ses_sender_email;
      }
      const from_name = d.from_name || sendingStatus.ses_sender_name || '';
      if (!from_name && !from_email) return d;
      return { ...d, from_name, from_email };
    });
  }, [sendingStatus, campaign]);

  const isSent = campaign?.status === 'sent';
  const steps = isSent ? [...STEPS, 'Report'] : STEPS;

  useEffect(() => {
    if (isSent && step === REPORT_STEP) loadEngagement();
  }, [isSent, step, campaignId]);

  const loadEngagement = async () => {
    setEngagementLoading(true);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/engagement`,
        { headers: headers(), params: { per_page: 100 } }
      );
      setEngagement(res.data);
    } catch {
      setEngagement(null);
    } finally {
      setEngagementLoading(false);
    }
  };

  const loadCampaign = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}`,
        { headers: headers() }
      );
      const c = res.data;
      setCampaign(c);
      fromEmailManual.current = Boolean(c.from_email);
      setDetails({ name: c.name, subject: c.subject, from_name: c.from_name, from_email: c.from_email, reply_to: c.reply_to || '' });
      setSavedHtml(c.content_html || '');
      setSavedJson(c.content_json ? JSON.stringify(c.content_json) : '');
      setAudienceType(c.audience_type || 'all');
      setAudienceTagIds(c.audience_tag_ids || []);
      if (c.content_html) setSelectedTemplate('custom');
    } catch { setError('Failed to load campaign'); }
    finally  { setLoading(false); }
  };

  const loadTags = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/tags`,
        { headers: headers() }
      );
      setTags(res.data);
    } catch {}
  };

  const loadSavedTemplates = async () => {
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/email-templates`,
        { headers: headers() }
      );
      setSavedTemplates(res.data);
    } catch {}
  };

  const handleSaveTemplate = (data) => {
    setPendingTemplateData(data);
    setTemplateName('');
    setTemplateDesc('');
    setShowSaveTemplateModal(true);
  };

  const confirmSaveTemplate = async (e) => {
    e.preventDefault();
    if (!pendingTemplateData || !templateName.trim()) return;
    setTemplateSaving(true);
    try {
      await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/email-templates`,
        {
          name: templateName.trim(),
          description: templateDesc.trim() || null,
          content_html: pendingTemplateData.html,
          content_json: JSON.parse(pendingTemplateData.json),
        },
        { headers: headers() }
      );
      setShowSaveTemplateModal(false);
      setPendingTemplateData(null);
      loadSavedTemplates();
    } catch {}
    finally { setTemplateSaving(false); }
  };

  const deleteSavedTemplate = async (id) => {
    try {
      await axios.delete(
        `${API_BASE}/workspaces/${workspaceId}/email-templates/${id}`,
        { headers: headers() }
      );
      setSavedTemplates(prev => prev.filter(t => t.id !== id));
      if (selectedTemplate === 'saved-' + id) setSelectedTemplate(null);
    } catch {}
  };

  const saveDetails = async () => {
    setSaving(true);
    setError(null);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}`,
        details,
        { headers: headers() }
      );
      setStep(1);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const handleDesignSave = async ({ html, json }) => {
    setSaving(true);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}`,
        { content_html: html, content_json: JSON.parse(json) },
        { headers: headers() }
      );
      setSavedHtml(html);
      setSavedJson(json);
      setEditorMode(false);
      setStep(2);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save design'); }
    finally { setSaving(false); }
  };

  const saveAudience = async () => {
    setSaving(true);
    try {
      await axios.put(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}`,
        { audience_type: audienceType, audience_tag_ids: audienceType === 'tags' ? audienceTagIds : [] },
        { headers: headers() }
      );
      setStep(3);
    } catch (e) { setError(e.response?.data?.message || 'Failed to save'); }
    finally { setSaving(false); }
  };

  const handleRelaunch = async () => {
    if (!window.confirm('Resend this campaign to the same audience with the same email design? A new campaign will be created and queued for sending.')) {
      return;
    }
    setRelaunching(true);
    setError(null);
    try {
      const res = await axios.post(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/relaunch`,
        {},
        { headers: headers() }
      );
      const newId = res.data.campaign?.id;
      const n = res.data?.recipients;
      if (typeof n === 'number' && n === 0) {
        setError('No contacts in the audience can receive this email.');
        return;
      }
      navigate(newId
        ? `/workspaces/${workspaceId}/campaigns/${newId}/edit`
        : `/workspaces/${workspaceId}/campaigns`);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to relaunch campaign');
    } finally {
      setRelaunching(false);
    }
  };

  const downloadHtmlFile = (html, filename) => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPreview = async () => {
    setSending(true);
    setError(null);
    try {
      const res = await axios.get(
        `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/preview-html`,
        { headers: headers() }
      );
      const slug = (details.name || `campaign-${campaignId}`).replace(/[^\w.-]+/g, '-').toLowerCase();
      downloadHtmlFile(res.data.html, `${slug}-send-preview.html`);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to generate preview HTML');
    } finally {
      setSending(false);
    }
  };

  const handleSend = async () => {
    setSending(true);
    setError(null);
    try {
      if (sendType === 'schedule' && scheduledAt) {
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/schedule`,
          { scheduled_at: scheduledAt },
          { headers: headers() }
        );
      } else {
        await axios.post(
          `${API_BASE}/workspaces/${workspaceId}/campaigns/${campaignId}/send`,
          {},
          { headers: headers() }
        );
      }
      navigate(`/workspaces/${workspaceId}/campaigns`);
    } catch (e) {
      setError(e.response?.data?.message || 'Failed to send');
    } finally {
      setSending(false);
    }
  };

  if (loading) return (
    <Layout title="Campaign Editor">
      <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading campaign…</div>
    </Layout>
  );

  // In editor mode, show full-screen GrapesJS
  if (editorMode) {
    return (
      <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: '#1a1a2e', display: 'flex', flexDirection: 'column' }}>
        <div className="gjs-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn--secondary btn--sm" onClick={() => setEditorMode(false)}>← Back</button>
            <span style={{ color: 'var(--text-muted)', fontSize: 14 }}>{details.name}</span>
          </div>
        </div>
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <EmailEditor
            initialHtml={savedHtml || selectedTemplateHtml}
            initialJson={savedJson || selectedTemplateJson || null}
            onSave={handleDesignSave}
            onSaveTemplate={handleSaveTemplate}
            workspaceId={workspaceId}
          />
        </div>

        {/* Save as Template modal — must live here so it renders over the full-screen editor */}
        {showSaveTemplateModal && (
          <div className="luxury-modal-overlay" style={{ zIndex: 1100 }} onClick={() => setShowSaveTemplateModal(false)}>
            <div className="luxury-modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
              <div className="luxury-modal-header">
                <h3 className="luxury-modal-title">Save as Template</h3>
                <button className="luxury-modal-close" onClick={() => setShowSaveTemplateModal(false)}><FiX /></button>
              </div>
              <form onSubmit={confirmSaveTemplate} className="luxury-modal-form">
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Template Name *</label>
                  <input
                    className="luxury-modal-input"
                    value={templateName}
                    onChange={e => setTemplateName(e.target.value)}
                    placeholder="e.g. Monthly Newsletter"
                    autoFocus
                    required
                  />
                </div>
                <div className="luxury-modal-field">
                  <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                  <input
                    className="luxury-modal-input"
                    value={templateDesc}
                    onChange={e => setTemplateDesc(e.target.value)}
                    placeholder="Short description of this template"
                  />
                </div>
                <div className="luxury-modal-actions">
                  <button type="button" className="luxury-modal-cancel" onClick={() => setShowSaveTemplateModal(false)}>Cancel</button>
                  <button type="submit" className="luxury-modal-submit" disabled={templateSaving || !templateName.trim()}>
                    {templateSaving ? 'Saving…' : 'Save Template'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <Layout title={campaign?.name || 'Campaign Editor'}>
      {/* Step indicator */}
      <div className="camp-steps">
        {steps.map((s, i) => (
          <React.Fragment key={s}>
            <button
              className={`camp-step${step === i ? ' camp-step--active' : ''}${i < step ? ' camp-step--done' : ''}`}
              onClick={() => (isSent || i < step) && setStep(i)}
            >
              <span className="camp-step__num">{i < step ? '✓' : i + 1}</span>
              <span className="camp-step__label">{s}</span>
            </button>
            {i < steps.length - 1 && <div className={`camp-step__line${i < step ? ' camp-step__line--done' : ''}`} />}
          </React.Fragment>
        ))}
      </div>

      {error && <div className="import-error-msg" style={{ marginBottom: 16 }}>{error}</div>}

      {!isSent && (
        <SendingDomainBanner status={sendingStatus} />
      )}

      {/* ── Step 0: Details ── */}
      {step === 0 && (
        <div className="camp-card">
          <h3 className="camp-card__title">Campaign Details</h3>
          {isSent && (
            <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
              This campaign has been sent. Details cannot be changed.
            </p>
          )}
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Campaign Name *</label>
            <input className="luxury-modal-input" value={details.name} onChange={e => setDetails({ ...details, name: e.target.value })} readOnly={isSent} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Email Subject *</label>
            <input className="luxury-modal-input" value={details.subject} onChange={e => setDetails({ ...details, subject: e.target.value })} placeholder="Use {{first_name}} for personalisation" readOnly={isSent} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Name *</label>
            <input className="luxury-modal-input" value={details.from_name} onChange={e => handleFromNameChange(e.target.value)} readOnly={isSent} />
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">From Email *</label>
            <input
              type="email"
              className="luxury-modal-input"
              value={details.from_email}
              onChange={e => handleFromEmailChange(e.target.value)}
              placeholder={sendingStatus?.domain ? `news@${sendingStatus.domain}` : 'you@example.com'}
              readOnly={isSent}
            />
            {sendingStatus?.domain && !isSent && (
              <p style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
                Must use your sending domain: @{sendingStatus.domain}
              </p>
            )}
          </div>
          <div className="luxury-modal-field">
            <label className="luxury-modal-label">Reply-To <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
            <input type="email" className="luxury-modal-input" value={details.reply_to} onChange={e => setDetails({ ...details, reply_to: e.target.value })} readOnly={isSent} />
          </div>
          <div style={{ marginTop: 24, display: 'flex', justifyContent: 'flex-end' }}>
            {isSent ? (
              <button className="btn btn--primary" onClick={() => setStep(REPORT_STEP)}>
                View Report →
              </button>
            ) : (
              <button className="btn btn--primary" onClick={saveDetails} disabled={saving || !details.name || !details.subject || !details.from_name || !details.from_email}>
                {saving ? 'Saving…' : 'Next: Design →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Step 1: Design ── */}
      {step === 1 && (
        <div className="camp-card">
          <h3 className="camp-card__title">Email Design</h3>

          {savedHtml ? (
            <div style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <span style={{ fontSize: 14, color: '#22c55e', fontWeight: 600 }}>✓ Email design saved</span>
                {!isSent && (
                  <button className="btn btn--secondary btn--sm" onClick={() => setEditorMode(true)}>Edit Design</button>
                )}
              </div>
              <iframe
                srcDoc={savedHtml}
                title="Email Preview"
                style={{ width: '100%', height: 400, border: '1px solid var(--glass-border)', borderRadius: 8, background: '#fff' }}
              />
            </div>
          ) : (
            <>
              <p style={{ color: 'var(--text-muted)', fontSize: 14, marginBottom: 20 }}>Choose a starting template or start from scratch.</p>
              <div className="template-gallery">
                {TEMPLATES.map(t => (
                  <div
                    key={t.id}
                    className={`template-card${selectedTemplate === t.id ? ' template-card--selected' : ''}`}
                    onClick={isSent ? undefined : () => { setSelectedTemplate(t.id); setSelectedTemplateHtml(t.html); setSelectedTemplateJson(''); }}
                    style={isSent ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                  >
                    <div className="template-card__preview" style={{ background: t.color + '22', borderBottom: `3px solid ${t.color}` }}>
                      <div style={{ width: 40, height: 40, borderRadius: 8, background: t.color, margin: '0 auto 8px' }} />
                      <div style={{ height: 6, background: t.color + '88', borderRadius: 3, marginBottom: 6 }} />
                      <div style={{ height: 4, background: t.color + '44', borderRadius: 3, marginBottom: 4 }} />
                      <div style={{ height: 4, background: t.color + '44', borderRadius: 3, width: '70%' }} />
                    </div>
                    <div className="template-card__info">
                      <div className="template-card__name">{t.name}</div>
                      <div className="template-card__desc">{t.description}</div>
                    </div>
                    {selectedTemplate === t.id && <div className="template-card__check">✓</div>}
                  </div>
                ))}
              </div>
              {savedTemplates.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <p style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 10 }}>My Saved Templates</p>
                  <div className="template-gallery">
                    {savedTemplates.map(t => (
                      <div
                        key={t.id}
                        className={`template-card${selectedTemplate === 'saved-' + t.id ? ' template-card--selected' : ''}`}
                        onClick={isSent ? undefined : async () => {
                          setSelectedTemplate('saved-' + t.id);
                          setSelectedTemplateHtml('');
                          setSelectedTemplateJson('');
                          try {
                            const res = await axios.get(
                              `${API_BASE}/workspaces/${workspaceId}/email-templates/${t.id}`,
                              { headers: headers() }
                            );
                            setSelectedTemplateHtml(res.data.content_html || '');
                            setSelectedTemplateJson(res.data.content_json ? JSON.stringify(res.data.content_json) : '');
                          } catch {}
                        }}
                        style={isSent ? { pointerEvents: 'none', opacity: 0.7 } : undefined}
                      >
                        <div className="template-card__preview" style={{ background: 'rgba(255,215,0,0.06)', borderBottom: '3px solid #ffd700', minHeight: 80, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: 6 }}>
                          <div style={{ width: 36, height: 36, borderRadius: 6, background: '#ffd700', opacity: 0.7 }} />
                          <div style={{ height: 5, background: 'rgba(255,215,0,0.5)', borderRadius: 3, width: '70%' }} />
                          <div style={{ height: 4, background: 'rgba(255,215,0,0.3)', borderRadius: 3, width: '50%' }} />
                        </div>
                        <div className="template-card__info">
                          <div className="template-card__name">{t.name}</div>
                          <div className="template-card__desc">{t.description || 'Saved template'}</div>
                        </div>
                        {selectedTemplate === 'saved-' + t.id && <div className="template-card__check">✓</div>}
                        {!isSent && (
                        <button
                          className="template-card__del"
                          title="Delete template"
                          onClick={e => { e.stopPropagation(); deleteSavedTemplate(t.id); }}
                        ><FiX /></button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(0)}>← Back</button>
            {!isSent && (
              !savedHtml ? (
                <button className="btn btn--primary" disabled={!selectedTemplate} onClick={() => setEditorMode(true)}>
                  Open Editor →
                </button>
              ) : (
                <button className="btn btn--primary" onClick={() => setStep(2)}>
                  Next: Audience →
                </button>
              )
            )}
          </div>
        </div>
      )}

      {/* ── Step 2: Audience ── */}
      {step === 2 && (
        <div className="camp-card">
          <h3 className="camp-card__title">Select Audience</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 24 }}>
            <label className="camp-radio">
              <input type="radio" checked={audienceType === 'all'} onChange={() => setAudienceType('all')} disabled={isSent} />
              <div className="camp-radio__body">
                <div className="camp-radio__title">All Contacts</div>
                <div className="camp-radio__desc">Send to every active contact in this workspace</div>
              </div>
            </label>
            <label className="camp-radio">
              <input type="radio" checked={audienceType === 'tags'} onChange={() => setAudienceType('tags')} disabled={isSent} />
              <div className="camp-radio__body">
                <div className="camp-radio__title">By Tags</div>
                <div className="camp-radio__desc">Send only to contacts with specific tags</div>
              </div>
            </label>
          </div>

          {audienceType === 'tags' && (
            <div className="luxury-modal-field">
              <label className="luxury-modal-label">Select Tags</label>
              {tags.length === 0 ? (
                <p style={{ fontSize: 13, color: 'var(--text-muted)' }}>No tags in this workspace.</p>
              ) : (
                <div className="luxury-tag-selector">
                  {tags.map(tag => (
                    <label key={tag.id} className="luxury-tag-option">
                      <input
                        type="checkbox"
                        checked={audienceTagIds.includes(tag.id)}
                        onChange={e => setAudienceTagIds(prev => e.target.checked ? [...prev, tag.id] : prev.filter(id => id !== tag.id))}
                        disabled={isSent}
                      />
                      <span className="luxury-tag-label" style={{ backgroundColor: tag.color }}>{tag.name}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 16 }}>
            <button className="btn btn--secondary" onClick={() => setStep(1)}>← Back</button>
            {!isSent && (
              <button className="btn btn--primary" onClick={saveAudience} disabled={saving || (audienceType === 'tags' && audienceTagIds.length === 0)}>
                {saving ? 'Saving…' : 'Next: Review →'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Step 3: Review & Send ── */}
      {step === 3 && campaign && (
        <div className="camp-card">
          <h3 className="camp-card__title">Review &amp; Send</h3>

          <div className="camp-review-grid">
            <div className="camp-review-row">
              <span className="camp-review-label">Campaign</span>
              <span className="camp-review-value">{details.name}</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Subject</span>
              <span className="camp-review-value">{details.subject}</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">From</span>
              <span className="camp-review-value">{details.from_name} &lt;{details.from_email}&gt;</span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Audience</span>
              <span className="camp-review-value">
                {audienceType === 'all' ? 'All active contacts' : `${audienceTagIds.length} tag(s) selected`}
              </span>
            </div>
            <div className="camp-review-row">
              <span className="camp-review-label">Email Design</span>
              <span className="camp-review-value" style={{ color: savedHtml ? '#22c55e' : '#f87171' }}>
                {savedHtml ? '✓ Ready' : '✗ Not designed yet'}
              </span>
            </div>
          </div>

          {!isSent && (
          <div style={{ marginTop: 24 }}>
            <label className="luxury-modal-label">When to send</label>
            <div style={{ display: 'flex', gap: 10, marginTop: 8, marginBottom: 16 }}>
              {['now', 'schedule'].map(t => (
                <button
                  key={t}
                  type="button"
                  className={sendType === t ? 'luxury-modal-submit' : 'luxury-modal-cancel'}
                  style={{ flex: 1 }}
                  onClick={() => setSendType(t)}
                >
                  {t === 'now' ? 'Send Now' : 'Schedule'}
                </button>
              ))}
            </div>
            {sendType === 'schedule' && (
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Schedule Date &amp; Time</label>
                <input
                  type="datetime-local"
                  className="luxury-modal-input"
                  value={scheduledAt}
                  min={new Date(Date.now() + 60000).toISOString().slice(0, 16)}
                  onChange={e => setScheduledAt(e.target.value)}
                />
              </div>
            )}
          </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn--secondary" onClick={() => setStep(2)}>← Back</button>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn--secondary"
                onClick={handleDownloadPreview}
                disabled={sending || !savedHtml}
              >
                ⬇ Download HTML preview
              </button>
              {!isSent && (
              <button
                className="btn btn--primary"
                onClick={handleSend}
                disabled={
                  sending ||
                  !savedHtml ||
                  (sendType === 'schedule' && !scheduledAt) ||
                  !sendingStatus?.verified
                }
                title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
              >
                {sending ? 'Sending…' : sendType === 'now' ? '🚀 Send Campaign' : '📅 Schedule Campaign'}
              </button>
              )}
            </div>
          </div>
        </div>
      )}

      {step === REPORT_STEP && isSent && (
        <div className="camp-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
            <h3 className="camp-card__title" style={{ margin: 0 }}>Engagement report</h3>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={handleRelaunch}
                disabled={relaunching || !sendingStatus?.verified}
                title={!sendingStatus?.verified ? 'Verify your sending domain in Email setup first' : undefined}
              >
                {relaunching ? 'Relaunching…' : '↻ Relaunch'}
              </button>
              <button type="button" className="btn btn--secondary btn--sm" onClick={loadEngagement} disabled={engagementLoading}>
                {engagementLoading ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
          </div>

          {engagementLoading && !engagement ? (
            <p style={{ color: 'var(--text-muted)' }}>Loading report…</p>
          ) : engagement ? (
            <>
              <div className="campaign-stats-row" style={{ marginBottom: 20 }}>
                {[
                  { label: 'Opens', value: engagement.summary.unique_opens, sub: `${engagement.summary.opens} total` },
                  { label: 'Clicks', value: engagement.summary.unique_clicks, sub: `${engagement.summary.clicks} total` },
                  { label: 'Spam reports', value: engagement.summary.spam_reports, color: '#f87171' },
                  { label: 'Unsubscribes', value: engagement.summary.unsubscribes, color: '#fb923c' },
                  { label: 'Bounced', value: engagement.summary.bounced, color: '#ef4444' },
                  { label: 'Complained', value: engagement.summary.complained, color: '#dc2626' },
                  { label: 'Delivered', value: engagement.summary.delivered, color: '#22c55e' },
                  { label: 'Failed', value: engagement.summary.failed, color: '#a855f7' },
                ].map(s => (
                  <div key={s.label} className="campaign-stat-card">
                    <div className="campaign-stat-card__value" style={s.color ? { color: s.color } : undefined}>{s.value}</div>
                    <div className="campaign-stat-card__label">{s.label}</div>
                    {s.sub && <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 4 }}>{s.sub}</div>}
                  </div>
                ))}
              </div>

              {engagement.events?.data?.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No engagement events yet. Opens and clicks appear when recipients interact and SES sends webhooks.</p>
              ) : (
                <div className="table-wrap">
                  <table className="camp-table">
                    <thead>
                      <tr>
                        <th>When</th>
                        <th>Email</th>
                        <th>Event</th>
                        <th>Details</th>
                      </tr>
                    </thead>
                    <tbody>
                      {engagement.events.data.map(ev => (
                        <tr key={ev.id} className="camp-row">
                          <td className="camp-cell camp-cell--muted">
                            {new Date(ev.occurred_at).toLocaleString()}
                          </td>
                          <td className="camp-cell">{ev.email}</td>
                          <td className="camp-cell">
                            <span className="camp-badge camp-badge--sent">{EVENT_LABELS[ev.event_type] || ev.event_type}</span>
                          </td>
                          <td className="camp-cell camp-cell--muted" style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {ev.link_url || ev.ip_address || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p style={{ color: 'var(--text-muted)' }}>Could not load engagement data.</p>
          )}

          <div style={{ marginTop: 24 }}>
            <button type="button" className="btn btn--secondary" onClick={() => setStep(3)}>← Back to review</button>
          </div>
        </div>
      )}

      {/* ── Save as Template Modal ── */}
      {showSaveTemplateModal && (
        <div className="luxury-modal-overlay" onClick={() => setShowSaveTemplateModal(false)}>
          <div className="luxury-modal" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div className="luxury-modal-header">
              <h3 className="luxury-modal-title">Save as Template</h3>
              <button className="luxury-modal-close" onClick={() => setShowSaveTemplateModal(false)}><FiX /></button>
            </div>
            <form onSubmit={confirmSaveTemplate} className="luxury-modal-form">
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Template Name *</label>
                <input
                  className="luxury-modal-input"
                  value={templateName}
                  onChange={e => setTemplateName(e.target.value)}
                  placeholder="e.g. Monthly Newsletter"
                  autoFocus
                  required
                />
              </div>
              <div className="luxury-modal-field">
                <label className="luxury-modal-label">Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(optional)</span></label>
                <input
                  className="luxury-modal-input"
                  value={templateDesc}
                  onChange={e => setTemplateDesc(e.target.value)}
                  placeholder="Short description of this template"
                />
              </div>
              <div className="luxury-modal-actions">
                <button type="button" className="luxury-modal-cancel" onClick={() => setShowSaveTemplateModal(false)}>Cancel</button>
                <button type="submit" className="luxury-modal-submit" disabled={templateSaving || !templateName.trim()}>
                  {templateSaving ? 'Saving…' : 'Save Template'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
