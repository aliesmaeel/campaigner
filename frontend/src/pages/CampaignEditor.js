import React, { useState, useEffect, useRef } from 'react';
import { API_BASE } from '../config';
import axios from 'axios';
import { useParams, useNavigate } from 'react-router-dom';
import { FiX, FiChevronLeft, FiChevronRight, FiGrid, FiLayers } from 'react-icons/fi';
import grapesjs from 'grapesjs';
import gjsNewsletter from 'grapesjs-preset-newsletter';
import 'grapesjs/dist/css/grapes.min.css';
import Layout from '../components/Layout';
import SendingDomainBanner from '../components/SendingDomainBanner';
import { suggestedFromEmail } from '../utils/suggestedFromEmail';

// ─── Pre-built templates ────────────────────────────────────────────────────
const EMAIL_MOBILE_MEDIA_CSS = `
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
  .em-text-row__col{display:block!important;width:100%!important;}
  .em-text-body.em-text-half{display:block!important;width:100%!important;}
  .em-text-body{display:block!important;width:100%!important;max-width:100%!important;margin-left:0!important;margin-right:0!important;}
  .em-text-slot{width:100%!important;}
  table{max-width:100%!important;}
  table[width]{width:100%!important;max-width:100%!important;}
  .em-wrap table{width:100%!important;max-width:100%!important;}
  img,.em-img{max-width:100%!important;height:auto!important;}
}`;

const EMAIL_CORE_CSS = `
body{background-color:#ffffff!important;}
table[data-gjs-highlightable]{background-color:#ffffff;}
img{display:block!important;max-width:100%!important;height:auto!important;border:0;}
.em-img{width:100%!important;max-width:600px!important;height:auto!important;}
.em-text-body{display:inline-block!important;max-width:100%!important;box-sizing:border-box!important;margin-top:0!important;margin-right:0!important;margin-bottom:0!important;vertical-align:top!important;}
.em-text-body.em-text-half{display:inline-block!important;width:50%!important;vertical-align:top!important;box-sizing:border-box!important;}
.em-text-slot{width:100%!important;}
.em-merge-tag{display:inline!important;background:rgba(99,102,241,0.12)!important;border:1px dashed #6366f1!important;border-radius:3px!important;padding:0 3px!important;font-family:Consolas,Monaco,monospace!important;font-size:0.92em!important;color:#4338ca!important;white-space:nowrap!important;}
.em-foot,.em-foot *{visibility:visible!important;}
.em-foot{min-height:72px!important;}
`;

const EMAIL_BASE_CSS = `${EMAIL_CORE_CSS}${EMAIL_MOBILE_MEDIA_CSS}`;

const RESPONSIVE_CSS = `<style type="text/css">
  img{display:block!important;max-width:100%!important;height:auto!important;border:0;}
  .em-img{width:100%!important;max-width:600px!important;height:auto!important;}
  ${EMAIL_MOBILE_MEDIA_CSS}
</style>`;

const UNSUBSCRIBE_FOOTER_ROW = `
      <tr><td class="em-foot" style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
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

/** Strip saved document / template preamble before GrapesJS setComponents. */
function prepareHtmlForEditor(html) {
  if (!html) return '';
  let out = html.trim().replace(/^<!DOCTYPE[^>]*>/i, '');
  out = stripDocumentWrapper(out);
  out = out.replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, '').trim();
  out = out.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '').trim();
  return out;
}

/** Canvas CSS: mobile @media rules only in mobile device preview (600px desktop matches max-width:600px). */
function getEmailCanvasCss(editor) {
  const core = EMAIL_CORE_CSS.trim();
  const deviceName = String(editor?.getDevice?.() || '').toLowerCase();
  if (deviceName.includes('mobile')) {
    return core + EMAIL_MOBILE_MEDIA_CSS;
  }
  return core;
}

function injectEmailCanvasStyles(editor) {
  const attach = () => {
    try {
      const frame = editor.Canvas?.getFrameEl?.();
      const doc = frame?.contentDocument;
      if (!doc) return;
      const css = getEmailCanvasCss(editor);
      let style = doc.getElementById('em-editor-base-css');
      if (!style) {
        style = doc.createElement('style');
        style.id = 'em-editor-base-css';
        doc.head.appendChild(style);
      }
      if (style.textContent !== css) {
        style.textContent = css;
      }
    } catch {
      /* frame not ready */
    }
  };
  editor.on('frame:load', attach);
  editor.on('change:device', attach);
  editor.onReady(attach);
}

function hasUsableProjectJson(json) {
  if (!json || json === 'null' || json === 'undefined') return false;
  try {
    const data = typeof json === 'string' ? JSON.parse(json) : json;
    const children = data?.pages?.[0]?.frames?.[0]?.component?.components;
    return Array.isArray(children) && children.length > 0;
  } catch {
    return false;
  }
}

function editorHtmlHasUnsubscribeFooter(html) {
  return html.includes('{{unsubscribe_url}}') || html.includes('em-foot');
}

function findEmailCardTable(wrapper) {
  if (!wrapper?.onAll) return null;
  let cardTable = null;
  wrapper.onAll((cmp) => {
    if (cardTable) return;
    const cls = cmp.getAttributes?.()?.class || '';
    if (!cls.includes('em-body')) return;
    let node = cmp;
    while (node?.get) {
      if (node.get('tagName') === 'table') {
        cardTable = node;
        break;
      }
      node = node.parent?.();
    }
  });
  return cardTable;
}

function ensureEditorUnsubscribeFooter(editor) {
  try {
    const wrapper = getEditorWrapper(editor);
    if (!wrapper) return;
    if (editorHtmlHasUnsubscribeFooter(editor.getHtml())) return;

    const cardTable = findEmailCardTable(wrapper);
    if (cardTable) {
      cardTable.append(UNSUBSCRIBE_FOOTER_ROW);
      return;
    }
    wrapper.append(UNSUBSCRIBE_FOOTER_BLOCK);
  } catch {
    /* editor not ready */
  }
}

const CANVAS_FRAME_TOP_GAP = 16;

function syncCanvasFrameHeight(editor) {
  try {
    const frame = editor.Canvas?.getFrameEl?.();
    const doc = frame?.contentDocument;
    if (!frame || !doc?.body) return;

    const height = Math.ceil(Math.max(
      doc.body.scrollHeight,
      doc.documentElement.scrollHeight,
      480,
    ));
    frame.style.height = `${height}px`;
    const frameWrap = frame.closest?.('.gjs-frame-wrapper');
    if (frameWrap) frameWrap.style.height = `${height}px`;

    const framesEl = editor.Canvas?.getElement?.()?.querySelector('.gjs-cv-canvas__frames');
    if (framesEl) {
      framesEl.style.minHeight = `${height + CANVAS_FRAME_TOP_GAP}px`;
    }
  } catch {
    /* ignore */
  } finally {
    syncCanvasPixelRulers(editor);
  }
}

/** Keep email preview anchored to the top and horizontally centered on desktop. */
function anchorCanvasViewTop(editor) {
  try {
    const canvasEl = editor.Canvas?.getElement?.()?.querySelector('.gjs-cv-canvas');
    if (canvasEl) {
      canvasEl.scrollTop = 0;
      canvasEl.scrollLeft = 0;
    }

    const frameModel = editor.getCurrentFrameModel?.();
    if (frameModel && frameModel.get('y') !== 0) {
      frameModel.set('y', 0, { silent: true });
    }

    const frameWrap = editor.Canvas?.getElement?.()?.querySelector('.gjs-frame-wrapper');
    if (frameWrap) {
      frameWrap.style.top = `${CANVAS_FRAME_TOP_GAP}px`;
      // GrapesJS sets left:0px inline — clear it so CSS margin:auto can center the frame.
      frameWrap.style.removeProperty('left');
      frameWrap.style.right = '0';
    }

    const coords = editor.Canvas?.getCoords?.();
    if (coords && (coords.y !== 0 || coords.x !== 0)) {
      editor.Canvas.setCoords(0, 0);
    }
  } catch {
    /* ignore */
  }
}

/** Scroll the selected layer into view without collapsing the tree. */
function syncLayerTreeOnCanvasSelect(editor, component) {
  const lm = editor.LayerManager;
  if (!lm || !isGjsComponent(component)) return;

  const scrollLayers = lm.getConfig?.()?.scrollLayers;
  const layerEl = component.viewLayer?.el;
  if (layerEl && scrollLayers) {
    layerEl.scrollIntoView(scrollLayers);
  }
}

/** Canvas clicks scroll the selected layer into view; layer-panel clicks keep the tree as-is. */
function setupLayerTreeRevealOnSelect(editor) {
  const onSelected = (cmp, opts) => {
    if (opts?.fromLayers) return;
    requestAnimationFrame(() => {
      const selected = editor.getSelected() || cmp;
      if (selected) syncLayerTreeOnCanvasSelect(editor, selected);
    });
  };

  editor.on('component:selected', onSelected);
  return () => editor.off('component:selected', onSelected);
}

function readLayerBackgroundPickerValue(cmp) {
  const raw = readComponentBackground(cmp);
  if (!raw || raw === 'transparent' || raw === 'none') return '#ffffff';
  return toColorInputValue(raw);
}

function normalizeLegacyBackgroundShorthand(cmp) {
  if (!cmp?.getStyle || !cmp.addStyle) return;
  const style = cmp.getStyle() || {};
  const bg = style.background;
  if (!bg) return;

  if (/gradient\s*\(/i.test(String(bg))) {
    const additions = {};
    if (!style['background-image']) additions['background-image'] = bg;
    const colorMatch = String(bg).match(/#([0-9a-f]{3,8})|rgba?\([^)]+\)/i);
    if (!style['background-color'] && colorMatch) {
      additions['background-color'] = colorMatch[0];
    }
    cmp.removeStyle('background');
    if (Object.keys(additions).length) cmp.addStyle(additions);
    return;
  }

  if (/url\s*\(/i.test(String(bg))) {
    if (!style['background-image']) {
      cmp.removeStyle('background');
      cmp.addStyle({ 'background-image': bg });
    }
    return;
  }

  if (!style['background-color']) {
    cmp.removeStyle('background');
    cmp.addStyle({ 'background-color': bg });
  }
}

function normalizeSectionBackgroundStyle(cmp) {
  if (!cmp?.getStyle || !cmp.removeStyle) return;
  const style = cmp.getStyle() || {};
  const hasColor = style['background-color'] && style['background-color'] !== 'transparent';
  const hasImage = style['background-image'] && style['background-image'] !== 'none';
  if (!hasColor && !hasImage) return;

  if (style.background) {
    cmp.removeStyle('background');
  }

  syncComponentBackgroundToView(cmp);
}

const SECTION_BACKGROUND_STYLE_PROPS = [
  'background-color',
  'background-image',
  'background',
  'background-repeat',
  'background-size',
  'background-position',
];

function sectionInlineStyleString(cmp, importantBackground = false) {
  if (!importantBackground) {
    return cmp.styleToString?.({ inline: true }) ?? '';
  }
  return cmp.styleToString?.({
    inline: true,
    important: SECTION_BACKGROUND_STYLE_PROPS,
  }) ?? cmp.styleToString?.({ inline: true }) ?? '';
}

function syncComponentBackgroundToView(cmp, { importantBackground = false } = {}) {
  if (!cmp?.getStyle) return;
  const view = cmp.view || cmp.getView?.();
  if (!view) return;

  const styleStr = isEmailSectionComponent(cmp)
    ? sectionInlineStyleString(cmp, importantBackground)
    : (cmp.styleToString?.({ inline: true }) ?? '');

  if (view.setAttribute) {
    if (styleStr) view.setAttribute('style', styleStr);
    else view.setAttribute('style', '');
    return;
  }

  const el = view.el;
  if (!el) return;
  if (styleStr) el.style.cssText = styleStr;
  else el.removeAttribute('style');
}

function clearComponentCssRules(editor, cmp) {
  const cc = editor?.CssComposer;
  if (!cc || !cmp?.getId) return;
  const id = cmp.getId();
  if (!id) return;
  try {
    const rule = cc.getIdRule(id);
    if (rule) cc.remove(rule);
  } catch {
    /* rule missing */
  }
  if (cmp.rule) {
    try {
      cc.remove(cmp.rule);
    } catch {
      /* already removed */
    }
    cmp.rule = null;
  }
}

function applySectionStyleSync(editor, cmp, opts = {}) {
  if (!cmp || !isEmailSectionComponent(cmp)) return;
  normalizeLegacyBackgroundShorthand(cmp);
  normalizeSectionBackgroundStyle(cmp);
  clearComponentCssRules(editor, cmp);
  const style = cmp.getStyle?.() || {};
  if (Object.keys(style).length) {
    cmp.setStyle({ ...style }, { inline: true, noEvent: true });
  }
  syncComponentBackgroundToView(cmp, { importantBackground: !!opts.importantBackground });
}

function applyUserSectionBackgroundSync(editor, cmp) {
  applySectionStyleSync(editor, cmp, { importantBackground: true });
}

function migrateCssRulesToInlineStyles(editor) {
  const cc = editor.CssComposer;
  const wrapper = getEditorWrapper(editor);
  if (!cc || !wrapper) return;

  wrapper.onAll((cmp) => {
    const id = cmp.getId?.();
    if (!id) return;
    let rule;
    try {
      rule = cc.getIdRule(id);
    } catch {
      return;
    }
    if (!rule) return;
    const ruleStyle = rule.getStyle?.() || {};
    if (!Object.keys(ruleStyle).length) return;
    const merged = { ...(cmp.getStyle?.() || {}), ...ruleStyle };
    cmp.setStyle(merged);
    try {
      cc.remove?.(rule);
    } catch {
      rule.remove?.();
    }
  });
}

function isEmailSectionComponent(cmp) {
  return isEmHeadCell(cmp) || isEmBadgeCell(cmp) || isEmFootCell(cmp) || isEmBodyCell(cmp)
    || isEmWrapTable(cmp) || isEmCardTable(cmp);
}

function normalizeSectionBackgroundStyles(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;
  wrapper.onAll((cmp) => applySectionStyleSync(editor, cmp));
}

function applyLayerBackgroundColor(editor, cmp, color) {
  if (!cmp?.addStyle || !color) return;
  if (cmp.removeStyle) cmp.removeStyle('background');
  cmp.addStyle({ 'background-color': color });
  applyUserSectionBackgroundSync(editor, cmp);
  if (isEmWrapTable(cmp)) syncPageBackgroundPreview(editor);
}

function readComponentBackgroundImage(cmp) {
  const style = cmp?.getStyle?.() || {};
  const raw = style['background-image'] || '';
  if (!raw || raw === 'none') return '';
  const match = String(raw).match(/url\(["']?([^"')]+)["']?\)/i);
  return match ? match[1] : '';
}

function applyLayerBackgroundImage(editor, cmp, url) {
  if (!cmp?.addStyle) return;
  const trimmed = String(url || '').trim();
  const style = cmp.getStyle?.() || {};
  if (cmp.removeStyle && style.background && !style['background-image']) {
    cmp.removeStyle('background');
  }
  if (trimmed) {
    cmp.addStyle({
      'background-image': `url('${trimmed.replace(/'/g, "\\'")}')`,
      'background-repeat': style['background-repeat'] || 'no-repeat',
      'background-size': style['background-size'] || 'cover',
      'background-position': style['background-position'] || 'center center',
    });
  } else if (cmp.removeStyle) {
    cmp.removeStyle('background-image');
  } else {
    cmp.addStyle({ 'background-image': 'none' });
  }
  applyUserSectionBackgroundSync(editor, cmp);
  if (isEmWrapTable(cmp)) syncPageBackgroundPreview(editor);
}

function supportsLayerBackgroundImage(cmp) {
  return isEmWrapTable(cmp) || isEmHeadCell(cmp) || isEmBadgeCell(cmp)
    || isEmFootCell(cmp) || isEmBodyCell(cmp) || isEmCardTable(cmp);
}

function applyPageBackgroundStylesToElement(el, style) {
  if (!el || !style) return;
  const image = style['background-image'];
  const hasImage = image && image !== 'none';
  if (hasImage) {
    if (style['background-color']) el.style.backgroundColor = style['background-color'];
    else el.style.removeProperty('background-color');
    el.style.backgroundImage = image;
    el.style.backgroundRepeat = style['background-repeat'] || 'no-repeat';
    el.style.backgroundSize = style['background-size'] || 'cover';
    el.style.backgroundPosition = style['background-position'] || 'center center';
    el.style.removeProperty('background');
    return;
  }
  if (style['background-color']) {
    el.style.backgroundColor = style['background-color'];
    el.style.removeProperty('background-image');
    el.style.removeProperty('background');
    return;
  }
  if (style.background) {
    el.style.background = style.background;
  }
}

function createLayerBackgroundBalloon(editor) {
  let panel = null;
  let colorInput = null;
  let imageInput = null;
  let imageRow = null;
  let activeCmp = null;
  let activeAnchor = null;
  let suppressRefresh = false;

  const close = () => {
    if (!panel) return;
    panel.hidden = true;
    activeCmp = null;
    activeAnchor = null;
  };

  const position = () => {
    if (!panel || panel.hidden || !activeAnchor) return;
    const rect = activeAnchor.getBoundingClientRect();
    panel.hidden = false;
    const panelRect = panel.getBoundingClientRect();
    let top = rect.bottom + 6;
    let left = rect.left;
    left = Math.min(Math.max(8, left), window.innerWidth - panelRect.width - 8);
    if (top + panelRect.height > window.innerHeight - 8) {
      top = Math.max(8, rect.top - panelRect.height - 6);
    }
    panel.style.top = `${top}px`;
    panel.style.left = `${left}px`;
  };

  const refresh = () => {
    if (!colorInput || !activeCmp) return;
    colorInput.value = readLayerBackgroundPickerValue(activeCmp);
    if (imageInput && imageRow) {
      const showImage = supportsLayerBackgroundImage(activeCmp);
      imageRow.hidden = !showImage;
      imageInput.value = showImage ? readComponentBackgroundImage(activeCmp) : '';
    }
    position();
  };

  const open = (cmp, anchorEl) => {
    if (!panel || !cmp || !anchorEl) return;
    activeCmp = cmp;
    activeAnchor = anchorEl;
    refresh();
    panel.hidden = false;
    position();
    colorInput?.focus?.();
  };

  const ensurePanel = () => {
    if (panel) return panel;
    panel = document.createElement('div');
    panel.id = 'gjs-layer-bg-balloon';
    panel.className = 'gjs-layer-bg-balloon';
    panel.hidden = true;
    panel.innerHTML = `
      <div class="gjs-layer-bg-balloon__head">
        <span>Background</span>
        <button type="button" class="gjs-layer-bg-balloon__close" aria-label="Close">×</button>
      </div>
      <div class="gjs-layer-bg-balloon__body">
        <label class="gjs-layer-bg-balloon__row">
          <span>Color</span>
          <input type="color" class="gjs-layer-bg-balloon__color" data-field="color" />
        </label>
        <label class="gjs-layer-bg-balloon__row gjs-layer-bg-balloon__row--image">
          <span>Image URL</span>
          <input type="url" class="gjs-layer-bg-balloon__input" data-field="image" placeholder="https://..." />
        </label>
      </div>
    `;
    document.body.appendChild(panel);

    colorInput = panel.querySelector('[data-field="color"]');
    imageInput = panel.querySelector('[data-field="image"]');
    imageRow = panel.querySelector('.gjs-layer-bg-balloon__row--image');

    panel.querySelector('.gjs-layer-bg-balloon__close')?.addEventListener('click', close);

    colorInput?.addEventListener('input', () => {
      if (!activeCmp || suppressRefresh) return;
      applyLayerBackgroundColor(editor, activeCmp, colorInput.value);
      activeCmp.viewLayer?.syncLayerBgSwatch?.();
    });

    imageInput?.addEventListener('change', () => {
      if (!activeCmp || suppressRefresh) return;
      applyLayerBackgroundImage(editor, activeCmp, imageInput.value);
    });

    const onDocPointerDown = (event) => {
      if (panel.hidden) return;
      const target = event.target;
      if (panel.contains(target) || target?.closest?.('[data-layer-bg-swatch]')) return;
      close();
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') close();
    };

    document.addEventListener('mousedown', onDocPointerDown, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', position);
    window.addEventListener('scroll', position, true);

    panel.__cleanup = () => {
      document.removeEventListener('mousedown', onDocPointerDown, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
      panel.remove();
      panel = null;
    };

    return panel;
  };

  ensurePanel();

  const onStyleUpdate = (cmp) => {
    if (!activeCmp || cmp !== activeCmp || panel?.hidden) return;
    suppressRefresh = true;
    try {
      refresh();
    } finally {
      suppressRefresh = false;
    }
  };

  editor.on('component:styleUpdate', onStyleUpdate);

  return {
    open,
    close,
    destroy: () => {
      editor.off('component:styleUpdate', onStyleUpdate);
      panel?.__cleanup?.();
      close();
    },
  };
}

function setAllLayersOpen(editor, open) {
  const lm = editor?.LayerManager;
  const wrapper = editor?.getWrapper?.();
  if (!lm || !wrapper) return;

  const walk = (cmp) => {
    if (!isGjsComponent(cmp)) return;
    if (lm.getComponents(cmp).length) {
      lm.setOpen(cmp, open);
    }
    cmp.components().forEach(walk);
  };
  walk(wrapper);

  const opened = lm.model?.get?.('opened');
  if (!opened) return;
  if (open) {
    const markOpened = (cmp) => {
      if (!isGjsComponent(cmp)) return;
      if (lm.getComponents(cmp).length) {
        opened[cmp.cid] = cmp;
      }
      cmp.components().forEach(markOpened);
    };
    markOpened(wrapper);
  } else {
    Object.keys(opened).forEach((cid) => {
      opened[cid].set('open', false);
      delete opened[cid];
    });
  }
}

function buildEmailLayerManagerConfig(openLayerBgBalloon) {
  const LAYER_BG_SWATCH_HTML = '<button type="button" class="gjs-layer-bg-swatch" data-layer-bg-swatch="1" title="Background color" aria-label="Background color"></button>';

  return {
    appendTo: '#gjs-layers-panel',
    onRender() {
      this.syncLayerBgSwatch?.();
    },
    extend: {
      template(model) {
        const html = this.constructor.__super__.template.call(this, model);
        if (html.includes('data-layer-bg-swatch')) return html;
        return html.replace(
          /(<div class="[^"]*layer-item-left">)/,
          `$1${LAYER_BG_SWATCH_HTML}`,
        );
      },
      initComponent() {
        this.constructor.__super__.initComponent.apply(this, arguments);
        this.listenTo(this.model, 'change:style', this.syncLayerBgSwatch);
        this.listenTo(this.model, 'change:style:background-color', this.syncLayerBgSwatch);
        this.listenTo(this.model, 'change:style:background-image', this.syncLayerBgSwatch);
      },
      events() {
        const parentEvents = this.constructor.__super__.events.call(this);
        return {
          ...parentEvents,
          'click [data-layer-bg-swatch]': 'handleLayerBgSwatchClick',
        };
      },
      handleLayerBgSwatchClick(event) {
        event.stopPropagation();
        event.preventDefault();
        const open = openLayerBgBalloon || this.em?.__openLayerBgBalloon;
        open?.(this.model, event.currentTarget);
      },
      syncLayerBgSwatch() {
        const layerEl = this.el;
        if (!layerEl) return;
        const swatch = layerEl.querySelector('[data-layer-bg-swatch]');
        if (!swatch) return;
        const color = readLayerBackgroundPickerValue(this.model);
        swatch.style.backgroundColor = color;
      },
      __render() {
        this.constructor.__super__.__render.apply(this, arguments);
        this.syncLayerBgSwatch();
      },
      render() {
        const result = this.constructor.__super__.render.apply(this, arguments);
        this.syncLayerBgSwatch();
        return result;
      },
    },
  };
}

function setupLayerPanelEnhancements(editor) {
  const balloon = createLayerBackgroundBalloon(editor);
  editor.__openLayerBgBalloon = balloon.open;
  editor.__closeLayerBgBalloon = balloon.close;

  const onStyleUpdate = (cmp) => {
    cmp?.viewLayer?.syncLayerBgSwatch?.();
  };

  editor.on('component:styleUpdate', onStyleUpdate);

  return () => {
    editor.off('component:styleUpdate', onStyleUpdate);
    delete editor.__openLayerBgBalloon;
    delete editor.__closeLayerBgBalloon;
    balloon.destroy();
  };
}

/** Styles/layers live in our side panels — drop GrapesJS's built-in 15% right rail. */
function setupGrapesEditorLayout(editor) {
  const apply = () => {
    try {
      const mount = editor.getContainer?.()?.closest?.('.gjs-canvas-mount') || editor.getContainer?.();
      const editorCont = mount?.querySelector?.('.gjs-editor-cont');
      if (editorCont) {
        editorCont.style.setProperty('--gjs-left-width', '0px');
      }
      mount?.querySelectorAll?.('.gjs-pn-views, .gjs-pn-views-container').forEach((el) => {
        el.style.display = 'none';
      });
      anchorCanvasViewTop(editor);
    } catch {
      /* ignore */
    }
  };

  const onDeviceChange = () => requestAnimationFrame(apply);

  editor.onReady(apply);
  editor.on('change:device', onDeviceChange);
  setTimeout(apply, 300);

  return () => {
    editor.off('change:device', onDeviceChange);
  };
}

function setupCanvasDeviceSwitchStabilizer(editor) {
  let timerId = null;
  const stabilize = () => {
    anchorCanvasViewTop(editor);
    syncCanvasFrameHeight(editor);
    requestAnimationFrame(() => syncCanvasPixelRulers(editor));
  };

  const scheduleStabilize = () => {
    if (timerId) clearTimeout(timerId);
    requestAnimationFrame(stabilize);
    // GrapesJS animates frame width/height for ~350ms on device change.
    timerId = setTimeout(stabilize, 380);
  };

  editor.on('change:device', scheduleStabilize);

  return () => {
    if (timerId) clearTimeout(timerId);
    editor.off('change:device', scheduleStabilize);
  };
}

function setupCanvasAutoHeight(editor) {
  const sync = () => requestAnimationFrame(() => syncCanvasFrameHeight(editor));
  editor.on('load', sync);
  editor.onReady(sync);
  editor.on('frame:load', sync);
  editor.on('component:add', sync);
  editor.on('component:remove', sync);
  editor.on('component:update', sync);
  editor.on('component:styleUpdate', sync);
  return sync;
}

function normalizeDefaultGrayTableBackgrounds(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;
  wrapper.onAll((cmp) => {
    if (cmp.get?.('tagName') !== 'table') return;
    const style = cmp.getStyle?.() || {};
    const bg = style['background-color'] || style.background || '';
    if (!isDefaultGrayPageBackground(bg)) return;
    cmp.removeStyle?.('background');
    cmp.addStyle({ 'background-color': '#ffffff' });
  });
}

function normalizeEmailSectionCells(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;
  wrapper.onAll((cmp) => {
    if (isEmHeadCell(cmp)) {
      cmp.set('name', 'Header');
      if (!cmp.getClasses?.()?.includes('em-head')) cmp.addClass('em-head');
    } else if (isEmBadgeCell(cmp)) {
      cmp.set('name', 'Highlight');
      if (!cmp.getClasses?.()?.includes('em-badge')) cmp.addClass('em-badge');
    } else if (isEmFootCell(cmp)) {
      cmp.set('name', 'Unsubscribe footer');
      if (!cmp.getClasses?.()?.includes('em-foot')) cmp.addClass('em-foot');
    } else if (isEmBodyCell(cmp)) {
      cmp.set('name', 'Body');
      if (!cmp.getClasses?.()?.includes('em-body')) cmp.addClass('em-body');
    } else if (isEmWrapTable(cmp)) {
      cmp.set('name', 'Page background');
    } else if (isEmCardTable(cmp)) {
      cmp.set('name', 'Email card');
    }
    if (isEmailSectionComponent(cmp)) {
      applySectionStyleSync(editor, cmp);
    }
  });
}

function finalizeEditorContent(editor) {
  ensureEditorUnsubscribeFooter(editor);
  normalizeUnsubscribeFooters(editor);
  migrateCssRulesToInlineStyles(editor);
  normalizeEmailWrapTables(editor);
  normalizeDefaultGrayTableBackgrounds(editor);
  normalizeSectionBackgroundStyles(editor);
  normalizeEmailSectionCells(editor);
  migrateEditorTextToSlots(editor);
  anchorCanvasViewTop(editor);
  syncCanvasFrameHeight(editor);
}

function findPageBackgroundTable(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return null;
  let wrap = null;
  wrapper.onAll((cmp) => {
    if (wrap || !isEmWrapTable(cmp)) return;
    wrap = cmp;
  });
  return wrap;
}

function readComponentBackground(cmp) {
  const style = cmp?.getStyle?.() || {};
  const raw = style['background-color'] || style.background || '';
  if (raw && raw !== 'transparent' && raw !== 'none') return raw;

  const viewEl = cmp?.view?.el;
  if (viewEl?.ownerDocument) {
    try {
      const computed = viewEl.ownerDocument.defaultView?.getComputedStyle(viewEl);
      const bg = computed?.backgroundColor;
      if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
    } catch {
      /* frame not ready */
    }
  }
  return raw;
}

function syncPageBackgroundPreview(editor) {
  const wrap = findPageBackgroundTable(editor);
  const lm = editor.LayerManager;
  const canvasEl = editor.Canvas?.getElement?.()?.querySelector('.gjs-cv-canvas');
  const whiteFallback = { 'background-color': '#ffffff' };
  const style = wrap && lm?.isVisible?.(wrap) !== false
    ? (wrap.getStyle?.() || {})
    : whiteFallback;

  applyPageBackgroundStylesToElement(canvasEl, style);
  try {
    const doc = editor.Canvas?.getFrameEl?.()?.contentDocument;
    applyPageBackgroundStylesToElement(doc?.body, style);
  } catch {
    /* frame not ready */
  }
  if (wrap) applyPageBackgroundStylesToElement(wrap.view?.el, wrap.getStyle?.() || {});
}

function isDefaultGrayPageBackground(value) {
  if (!value) return false;
  const v = String(value).replace(/\s+/g, '').toLowerCase();
  return v === '#f9f9f9' || v === 'rgb(249,249,249)' || v === 'rgba(249,249,249,1)';
}

function normalizeEmailWrapTables(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;

  let wrap = findPageBackgroundTable(editor);
  if (!wrap) {
    wrapper.components?.().forEach((child) => {
      if (wrap || child.get?.('tagName') !== 'table') return;
      child.addClass?.('em-wrap');
      wrap = child;
    });
  }
  if (!wrap) return;

  wrap.set('name', 'Page background');
  if (!wrap.getClasses?.()?.includes('em-wrap')) {
    wrap.addClass('em-wrap');
  }
  wrap.addStyle({
    width: '100%',
    'min-height': '100%',
  });
  syncPageBackgroundPreview(editor);
}

function normalizeUnsubscribeFooters(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;
  wrapper.onAll((cmp) => {
    if (!isEmFootCell(cmp)) return;
    if (!cmp.getClasses?.()?.includes('em-foot')) {
      cmp.addClass('em-foot');
    }
    cmp.set('name', 'Unsubscribe footer');
    const style = cmp.getStyle?.() || {};
    if (!style.background && !style['background-color']) {
      cmp.addStyle({ 'background-color': EM_FOOT_DEFAULT_STYLE['background-color'] });
    }
    applySectionStyleSync(editor, cmp);
  });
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

/** Restore plain merge tags for save/send (legacy wrapped tags). */
function stripMergeTagWrappers(html) {
  if (!html) return html;
  let out = html;
  out = out.replace(
    /<span[^>]*class="[^"]*em-merge-tag[^"]*"[^>]*data-merge="(\{\{[^}]+\}\})"[^>]*>\s*\1\s*<\/span>/gi,
    '$1',
  );
  out = out.replace(
    /<span[^>]*class="[^"]*em-merge-tag[^"]*"[^>]*>(\{\{(?:name|email|first_name|last_name)\}\})<\/span>/gi,
    '$1',
  );
  out = out.replace(
    /<a\b[^>]*>\s*(\{\{(?:name|email)\}\})\s*<\/a>/gi,
    '$1',
  );
  out = out.replace(/\{\{\s*(name|email|first_name|last_name)\s*\}\}/gi, (_, key) => `{{${key.toLowerCase()}}}`);
  return out;
}

const MERGE_TAG_LINK_ICON = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3.9,12C3.9,10.29 5.29,8.9 7,8.9H11V7H7A5,5 0 0,0 2,12A5,5 0 0,0 7,17H11V15.1H7C5.29,15.1 3.9,13.71 3.9,12M8,13H16V11H8V13M17,7H13V8.9H17C18.71,8.9 20.1,10.29 20.1,12C20.1,13.71 18.71,15.1 17,15.1H13V17H17A5,5 0 0,0 22,12A5,5 0 0,0 17,7Z"/></svg>';

function registerMergeTagBlocks(editor) {
  editor.BlockManager.add('merge-unsubscribe', {
    label: 'Unsubscribe link',
    category: 'Merge Tags',
    media: MERGE_TAG_LINK_ICON,
    activate: false,
    content: {
      type: 'link',
      content: 'Unsubscribe',
      attributes: { href: '{{unsubscribe_url}}' },
      style: {
        color: '#6b7280',
        'text-decoration': 'underline',
        display: 'inline',
      },
    },
  });
}

const EMAIL_CANVAS_RESIZE = {
  tl: 1, tc: 1, tr: 1,
  cl: 1, cr: 1,
  bl: 1, bc: 1, br: 1,
  minDim: 20,
};

const EMAIL_TEXT_RESIZE = { ...EMAIL_CANVAS_RESIZE, ratioDefault: 0 };
const EMAIL_IMAGE_RESIZE = { ...EMAIL_CANVAS_RESIZE, ratioDefault: 1 };

const TEXT_RESIZE_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote']);

function shouldEnableCanvasResize(component) {
  if (!component?.get) return false;
  if (isEmTextSlot(component)) return false;
  if (isEmTextBody(component)) return true;
  const type = component.get('type');
  if (type === 'wrapper' || type === 'table' || type === 'row' || type === 'cell' || type === 'tbody' || type === 'thead') {
    return false;
  }
  if (type === 'text' || type === 'link' || type === 'image') return true;
  return TEXT_RESIZE_TAGS.has((component.get('tagName') || '').toLowerCase());
}

function applyCanvasResizeToComponent(component) {
  if (!shouldEnableCanvasResize(component)) return;
  const resize = component.is('image') ? EMAIL_IMAGE_RESIZE : EMAIL_TEXT_RESIZE;
  component.set('resizable', resize);
}

function setupCanvasResize(editor) {
  ['text', 'link'].forEach((typeName) => {
    editor.DomComponents.addType(typeName, {
      extend: typeName,
      model: {
        defaults: {
          resizable: EMAIL_TEXT_RESIZE,
        },
      },
    });
  });

  editor.on('component:add', applyCanvasResizeToComponent);

  const scanAll = () => {
    const wrapper = editor.getWrapper?.();
    if (!wrapper) return;
    const walk = (cmp) => {
      applyCanvasResizeToComponent(cmp);
      cmp.components?.().forEach(walk);
    };
    walk(wrapper);
  };

  editor.on('load', scanAll);
  editor.onReady(scanAll);
}

const CONFIG_TOOLBAR_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12,15.5A3.5,3.5 0 0,1 8.5,12A3.5,3.5 0 0,1 12,8.5A3.5,3.5 0 0,1 15.5,12A3.5,3.5 0 0,1 12,15.5M19.43,12.97C19.47,12.65 19.5,12.33 19.5,12C19.5,11.67 19.47,11.34 19.43,11L21.54,9.37C21.73,9.22 21.78,8.95 21.66,8.73L19.66,5.27C19.54,5.05 19.27,4.96 19.05,5.05L16.56,6.05C16.04,5.66 15.5,5.32 14.87,5.07L14.5,2.42C14.46,2.18 14.25,2 14,2H10C9.75,2 9.54,2.18 9.5,2.42L9.13,5.07C8.5,5.32 7.96,5.66 7.44,6.05L4.95,5.05C4.73,4.96 4.46,5.05 4.34,5.27L2.34,8.73C2.21,8.95 2.27,9.22 2.46,9.37L4.57,11C4.53,11.34 4.5,11.67 4.5,12C4.5,12.33 4.53,12.65 4.57,12.97L2.46,14.63C2.27,14.78 2.21,15.05 2.34,15.27L4.34,18.73C4.46,18.95 4.73,19.03 4.95,18.95L7.44,17.94C7.96,18.34 8.5,18.68 9.13,18.93L9.5,21.58C9.54,21.82 9.75,22 10,22H14C14.25,22 14.46,21.82 14.5,21.58L14.87,18.93C15.5,18.67 16.04,18.34 16.56,17.94L19.05,18.95C19.27,19.03 19.54,18.95 19.66,18.73L21.66,15.27C21.78,15.05 21.73,14.78 21.54,14.63L19.43,12.97Z"/></svg>';

const TOOLBAR_MOVE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M13,6V11H18V7.75L22.25,12L18,16.25V13H13V18H16.25L12,22.25L7.75,18H11V13H6V16.25L1.75,12L6,7.75V11H11V6H7.75L12,1.75L16.25,6H13Z"/></svg>';

const TOOLBAR_COPY_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19,21H8V7H19M19,5H8A2,2 0 0,0 6,7V21A2,2 0 0,0 8,23H19A2,2 0 0,0 21,21V7A2,2 0 0,0 19,5M16,1H4A2,2 0 0,0 2,3V17H4V3H16V1Z"/></svg>';

const TOOLBAR_DELETE_ICON = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M19,4H15.5L14.5,3H9.5L8.5,4H5V6H19M6,19A2,2 0 0,0 8,21H16A2,2 0 0,0 18,19V7H6V19Z"/></svg>';

const STANDARD_TOOLBAR_ITEMS = [
  {
    attributes: { class: 'gjs-no-touch-actions', draggable: true, title: 'Drag to move' },
    command: 'tlb-move',
    label: TOOLBAR_MOVE_ICON,
  },
  {
    attributes: { title: 'Copy' },
    command: 'tlb-clone',
    label: TOOLBAR_COPY_ICON,
  },
  {
    attributes: { title: 'Delete' },
    command: 'tlb-delete',
    label: TOOLBAR_DELETE_ICON,
  },
];

const CONFIG_TOOLBAR_ITEM = {
  attributes: { class: 'em-tlb-config', title: 'Style options' },
  label: CONFIG_TOOLBAR_ICON,
  command: 'em-open-config',
};

function buildComponentToolbar(existingToolbar) {
  const items = Array.isArray(existingToolbar) ? [...existingToolbar] : [];
  const hasCoreActions = items.some((item) => (
    item?.command === 'tlb-move' || item?.command === 'tlb-clone' || item?.command === 'tlb-delete'
  ));
  const base = hasCoreActions
    ? items.filter((item) => item?.command !== 'em-open-config')
    : [...STANDARD_TOOLBAR_ITEMS];
  if (!base.some((item) => item?.command === 'em-open-config')) {
    base.push(CONFIG_TOOLBAR_ITEM);
  }
  return base;
}

function getTypeModelDefaults(editor, typeName) {
  return { ...(editor.DomComponents.getType(typeName)?.model?.prototype?.defaults || {}) };
}

function getConfigStyleTarget(cmp) {
  if (!isGjsComponent(cmp)) return null;
  if (cmp.is('image')) return cmp;
  const body = getEmTextBody(cmp);
  if (isGjsComponent(body)) return body;
  if (cmp.is('text') || cmp.is('link')) return cmp;
  return null;
}

function isConfigSupported(cmp) {
  return !!getConfigStyleTarget(cmp);
}

function readStyleValue(cmp, prop) {
  const style = cmp?.getStyle?.() || {};
  const val = style[prop];
  return val == null ? '' : String(val);
}

function parseStylePxNumber(value) {
  if (value == null || value === '' || value === 'auto') return '';
  const m = String(value).trim().match(/^([\d.]+)\s*px$/i);
  if (m) return m[1];
  const n = parseFloat(String(value).replace(/px$/i, ''));
  return Number.isFinite(n) ? String(Math.round(n)) : '';
}

function applyStylePx(target, prop, pxValue) {
  if (!target?.addStyle) return;
  const n = String(pxValue ?? '').trim();
  target.addStyle({ [prop]: n ? `${n}px` : '' });
}

function applyTextAlign(target, align) {
  if (!target?.addStyle) return;
  const slot = getEmTextSlot(target);

  if (target.is('image')) {
    target.addStyle({
      display: 'block',
      'margin-left': align === 'center' ? 'auto' : '0',
      'margin-right': align === 'center' ? 'auto' : '0',
    });
    return;
  }

  if (isEmTextBody(target) && slot) {
    slot.addStyle({ 'text-align': align });
    target.addStyle({
      display: 'inline-block',
      'text-align': align,
      'margin-left': '0',
      'margin-right': '0',
    });
    return;
  }

  const style = {
    'text-align': align,
    display: 'block',
    width: '100%',
    'margin-left': '0',
    'margin-right': '0',
  };
  if (align === 'center') {
    style['margin-left'] = 'auto';
    style['margin-right'] = 'auto';
  } else if (align === 'right') {
    style['margin-left'] = 'auto';
    style['margin-right'] = '0';
  }
  target.addStyle(style);
}

function readTextAlign(target) {
  if (!target?.getStyle) return 'left';
  if (target.is('image')) {
    const ml = readStyleValue(target, 'margin-left');
    const mr = readStyleValue(target, 'margin-right');
    if (ml === 'auto' && mr === 'auto') return 'center';
    return 'left';
  }
  const slot = getEmTextSlot(target);
  const align = readStyleValue(slot || target, 'text-align') || readStyleValue(target, 'text-align');
  return align || 'left';
}

function setupSelectionConfigToolbar(editor) {
  let panel = null;
  let activeTarget = null;
  let fields = null;
  let suppressConfigStop = false;
  let suppressStyleRefresh = false;

  const hidePanelUi = () => {
    if (panel) panel.hidden = true;
    activeTarget = null;
  };

  const closeConfigPanel = () => {
    hidePanelUi();
    if (suppressConfigStop) return;
    if (editor.Commands.isActive?.('em-open-config')) {
      suppressConfigStop = true;
      try {
        editor.Commands.stop('em-open-config');
      } finally {
        suppressConfigStop = false;
      }
    }
  };

  const positionPanel = () => {
    if (!panel || panel.hidden) return;
    const host = document.getElementById('gjs-canvas-ruler-host');
    const rect = getSelectionBoxRect(editor);
    if (!host || !rect) return;
    const hostRect = host.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, rect.left - hostRect.left),
      hostRect.width - panel.offsetWidth - 8,
    );
    const top = Math.min(
      Math.max(8, rect.bottom - hostRect.top + 8),
      hostRect.height - panel.offsetHeight - 8,
    );
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  };

  const refreshPanel = (cmp) => {
    if (!fields || !cmp) return;
    const target = getConfigStyleTarget(cmp);
    if (!target) return;
    activeTarget = target;

    const align = readTextAlign(target);
    fields.alignBtns.forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.align === align);
    });
    fields.widthInput.value = parseStylePxNumber(readStyleValue(target, 'width'));
    const heightRaw = target.is('image')
      ? readStyleValue(target, 'height')
      : readStyleValue(target, 'min-height') || readStyleValue(target, 'line-height');
    fields.heightInput.value = parseStylePxNumber(heightRaw);
    fields.colorInput.value = toColorInputValue(readStyleValue(target, 'color'));
    fields.heightRow.style.display = target.is('link') ? 'none' : '';
    positionPanel();
  };

  const ensurePanel = () => {
    const host = document.getElementById('gjs-canvas-ruler-host');
    if (!host) return null;
    if (panel) return panel;

    panel = document.createElement('div');
    panel.id = 'gjs-selection-config';
    panel.className = 'gjs-selection-config';
    panel.hidden = true;
    panel.innerHTML = `
      <div class="gjs-selection-config__head">
        <span>Style</span>
        <button type="button" class="gjs-selection-config__close" aria-label="Close">×</button>
      </div>
      <div class="gjs-selection-config__body">
        <label class="gjs-selection-config__row">
          <span>Align</span>
          <span class="gjs-selection-config__align-group">
            <button type="button" class="gjs-selection-config__align" data-align="left" title="Align left">L</button>
            <button type="button" class="gjs-selection-config__align" data-align="center" title="Center">C</button>
            <button type="button" class="gjs-selection-config__align" data-align="right" title="Align right">R</button>
          </span>
        </label>
        <label class="gjs-selection-config__row">
          <span>Width</span>
          <span class="gjs-selection-config__number-wrap">
            <input type="number" min="0" step="1" class="gjs-selection-config__input gjs-selection-config__input--number" data-field="width" placeholder="auto" />
            <span class="gjs-selection-config__unit">px</span>
          </span>
        </label>
        <label class="gjs-selection-config__row gjs-selection-config__row--height">
          <span>Height</span>
          <span class="gjs-selection-config__number-wrap">
            <input type="number" min="0" step="1" class="gjs-selection-config__input gjs-selection-config__input--number" data-field="height" placeholder="auto" />
            <span class="gjs-selection-config__unit">px</span>
          </span>
        </label>
        <label class="gjs-selection-config__row">
          <span>Color</span>
          <input type="color" class="gjs-selection-config__color" data-field="color" />
        </label>
      </div>
    `;
    host.appendChild(panel);

    const alignBtns = [...panel.querySelectorAll('.gjs-selection-config__align')];
    const widthInput = panel.querySelector('[data-field="width"]');
    const heightInput = panel.querySelector('[data-field="height"]');
    const colorInput = panel.querySelector('[data-field="color"]');
    const heightRow = panel.querySelector('.gjs-selection-config__row--height');

    fields = { alignBtns, widthInput, heightInput, colorInput, heightRow };

    panel.querySelector('.gjs-selection-config__close')?.addEventListener('click', closeConfigPanel);

    alignBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!activeTarget) return;
        suppressStyleRefresh = true;
        try {
          applyTextAlign(activeTarget, btn.dataset.align);
        } finally {
          suppressStyleRefresh = false;
        }
        refreshPanel(editor.getSelected());
      });
    });

    widthInput.addEventListener('change', () => {
      if (!activeTarget) return;
      suppressStyleRefresh = true;
      try {
        applyStylePx(activeTarget, 'width', widthInput.value);
      } finally {
        suppressStyleRefresh = false;
      }
    });

    heightInput.addEventListener('change', () => {
      if (!activeTarget) return;
      suppressStyleRefresh = true;
      try {
        if (activeTarget.is('image')) {
          applyStylePx(activeTarget, 'height', heightInput.value);
        } else {
          applyStylePx(activeTarget, 'min-height', heightInput.value);
          if (heightInput.value) {
            activeTarget.addStyle({ 'line-height': `${heightInput.value}px` });
          } else {
            activeTarget.addStyle({ 'line-height': '' });
          }
        }
      } finally {
        suppressStyleRefresh = false;
      }
    });

    colorInput.addEventListener('input', () => {
      if (!activeTarget) return;
      suppressStyleRefresh = true;
      try {
        activeTarget.addStyle({ color: colorInput.value });
      } finally {
        suppressStyleRefresh = false;
      }
    });

    return panel;
  };

  const showPanel = (cmp) => {
    if (!isConfigSupported(cmp)) return;
    ensurePanel();
    if (!panel) return;
    panel.hidden = false;
    refreshPanel(cmp);
  };

  editor.Commands.add('em-open-config', {
    run(ed) {
      const cmp = ed.getSelected();
      if (!isConfigSupported(cmp)) return;
      if (!panel?.hidden && activeTarget && getConfigStyleTarget(cmp) === activeTarget) {
        closeConfigPanel();
        return;
      }
      showPanel(cmp);
    },
    stop() {
      hidePanelUi();
    },
  });

  ['text', 'link', 'image'].forEach((typeName) => {
    const current = getTypeModelDefaults(editor, typeName);
    editor.DomComponents.addType(typeName, {
      extend: typeName,
      model: {
        defaults: {
          ...current,
          copyable: current.copyable !== false,
          removable: current.removable !== false,
          draggable: current.draggable !== false,
          toolbar: buildComponentToolbar(current.toolbar),
        },
      },
    });
  });

  const ensureComponentToolbar = (cmp) => {
    if (!isGjsComponent(cmp)) return;
    if (!cmp.is('text') && !cmp.is('link') && !cmp.is('image')) return;
    const raw = cmp.get('toolbar');
    let items = [];
    if (raw?.models) {
      items = raw.models.map((m) => m.toJSON?.() || m.attributes || m);
    } else if (Array.isArray(raw)) {
      items = raw;
    }
    const hasCore = items.some((item) => (
      item?.command === 'tlb-move' || item?.command === 'tlb-clone' || item?.command === 'tlb-delete'
    ));
    if (!hasCore) {
      cmp.set('toolbar', buildComponentToolbar(items));
    }
  };

  editor.on('component:selected', (cmp) => {
    ensureComponentToolbar(cmp);
    if (!panel || panel.hidden) return;
    if (isConfigSupported(cmp)) refreshPanel(cmp);
    else closeConfigPanel();
  });
  editor.on('component:deselected', closeConfigPanel);
  editor.on('component:styleUpdate', () => {
    if (suppressStyleRefresh || !panel || panel.hidden || !activeTarget) return;
    refreshPanel(editor.getSelected());
  });
  editor.on('change:canvasOffset', positionPanel);
  window.addEventListener('resize', positionPanel);

  return () => {
    hidePanelUi();
    window.removeEventListener('resize', positionPanel);
    panel?.remove();
    panel = null;
    fields = null;
    editor.Commands.remove?.('em-open-config');
  };
}

function toColorInputValue(cssColor) {
  if (!cssColor) return '#ffffff';
  const trimmed = String(cssColor).trim();
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) {
    if (trimmed.length === 4) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    return trimmed.slice(0, 7);
  }
  const rgbMatch = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    const toHex = (n) => Math.max(0, Math.min(255, Math.round(Number(n)))).toString(16).padStart(2, '0');
    return `#${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  return '#ffffff';
}

const EM_TEXT_BODY_STYLE = {
  display: 'inline-block',
  'max-width': '100%',
  margin: '0',
  color: '#374151',
  'font-size': '16px',
  'line-height': '1.7',
  'text-align': 'left',
};

function cssPropsToInline(props) {
  return Object.entries(props)
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => `${key}:${value}`)
    .join(';');
}

/** Single paragraph text block — no div/span wrapper. */
function emTextSlotHtml(text, {
  slotClass = '',
  slotStyle = {},
  bodyStyle = {},
} = {}) {
  const classes = ['em-text-body', slotClass].filter(Boolean).join(' ');
  const inline = cssPropsToInline({ ...EM_TEXT_BODY_STYLE, ...slotStyle, ...bodyStyle });
  return `<p class="${classes}" style="${inline}">${text}</p>`;
}

function isLegacyEmTextSlot(cmp) {
  return cmp?.get?.('tagName') === 'div' && cmp?.getClasses?.()?.includes('em-text-slot');
}

function isEmTextSlot(cmp) {
  return isLegacyEmTextSlot(cmp) || cmp?.get?.('type') === 'em-text-slot';
}

function isEmTextBody(cmp) {
  if (!cmp?.get) return false;
  if (cmp.get('type') === 'em-text-body') return true;
  if (cmp.getClasses?.()?.includes('em-text-body')) return true;
  return cmp.get('tagName') === 'span' && isLegacyEmTextSlot(cmp.parent?.());
}

function getEmTextSlot(cmp) {
  if (!cmp?.get) return null;
  if (isEmTextSlot(cmp)) return cmp;
  if (isEmTextBody(cmp)) return cmp;
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmTextSlot(parent) || isEmTextBody(parent)) return parent;
    parent = parent.parent?.();
  }
  return null;
}

function getEmTextBody(cmp) {
  if (!cmp?.get) return null;
  if (isEmTextBody(cmp)) return cmp;
  if (isLegacyEmTextSlot(cmp)) {
    return cmp.find?.('.em-text-body')?.[0] || cmp.components?.()?.at(0) || null;
  }
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmTextBody(parent)) return parent;
    if (parent.get('type') === 'wrapper') break;
    parent = parent.parent?.();
  }
  const slot = getEmTextSlot(cmp);
  return slot && isEmTextBody(slot) ? slot : null;
}

function componentHasUnsubscribeLink(cmp) {
  if (!cmp?.get) return false;
  let found = false;
  const visit = (node) => {
    if (found || !node?.get) return;
    if (node.is?.('link')) {
      const href = String(node.getAttributes?.()?.href || '');
      const content = String(node.get('content') || '');
      if (href.includes('unsubscribe') || /\bUnsubscribe\b/i.test(content)) {
        found = true;
        return;
      }
    }
    const content = node.get('content');
    if (typeof content === 'string' && content.includes('{{unsubscribe_url}}')) {
      found = true;
      return;
    }
    node.components?.().forEach(visit);
  };
  visit(cmp);
  return found;
}

function isEmFootCell(cmp) {
  if (!cmp?.get) return false;
  if (cmp.get('type') === 'em-foot') return true;
  if (cmp.getClasses?.()?.includes('em-foot')) return true;
  if (cmp.get('tagName') === 'td' && componentHasUnsubscribeLink(cmp)) return true;
  return false;
}

function getEmFootCell(cmp) {
  if (!cmp?.get) return null;
  if (isEmFootCell(cmp)) return cmp;
  if (cmp.get('tagName') === 'tr') {
    let footChild = null;
    cmp.components?.().forEach((child) => {
      if (!footChild && isEmFootCell(child)) footChild = child;
    });
    if (footChild) return footChild;
  }
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmFootCell(parent)) return parent;
    if (parent.get('type') === 'wrapper') break;
    parent = parent.parent?.();
  }
  return null;
}

function isEmWrapTable(cmp) {
  if (!cmp?.get || cmp.get('tagName') !== 'table') return false;
  if (cmp.get('type') === 'em-wrap') return true;
  return cmp.getClasses?.()?.includes('em-wrap');
}

function getEmWrapTable(cmp) {
  if (!cmp?.get) return null;
  let node = cmp;
  while (node?.get) {
    if (isEmWrapTable(node)) return node;
    if (node.get('type') === 'wrapper') break;
    node = node.parent?.();
  }
  return null;
}

function isEmBodyCell(cmp) {
  if (!cmp?.get) return false;
  if (cmp.get('type') === 'em-body') return true;
  return cmp.getClasses?.()?.includes('em-body');
}

function isEmHeadCell(cmp) {
  if (!cmp?.get) return false;
  if (cmp.get('type') === 'em-head') return true;
  return cmp.getClasses?.()?.includes('em-head');
}

function getEmHeadCell(cmp) {
  if (!cmp?.get) return null;
  if (isEmHeadCell(cmp)) return cmp;
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmHeadCell(parent)) return parent;
    if (isEmBodyCell(parent) || isEmFootCell(parent) || parent.get('type') === 'wrapper') break;
    parent = parent.parent?.();
  }
  return null;
}

function getEmBadgeCell(cmp) {
  if (!cmp?.get) return null;
  if (isEmBadgeCell(cmp)) return cmp;
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmBadgeCell(parent)) return parent;
    if (isEmHeadCell(parent) || isEmBodyCell(parent) || isEmFootCell(parent) || parent.get('type') === 'wrapper') break;
    parent = parent.parent?.();
  }
  return null;
}

function isEmBadgeCell(cmp) {
  if (!cmp?.get) return false;
  if (cmp.get('type') === 'em-badge') return true;
  return cmp.getClasses?.()?.includes('em-badge');
}

function getEmBodyCell(cmp) {
  if (!cmp?.get) return null;
  if (isEmBodyCell(cmp)) return cmp;
  let parent = cmp.parent?.();
  while (parent?.get) {
    if (isEmBodyCell(parent)) return parent;
    if (isEmFootCell(parent) || parent.get('type') === 'wrapper') break;
    parent = parent.parent?.();
  }
  return null;
}

function isEmCardTable(cmp) {
  if (!cmp?.get || cmp.get('tagName') !== 'table') return false;
  if (isEmWrapTable(cmp)) return false;
  if (cmp.get('type') === 'em-card') return true;
  if (!getEmWrapTable(cmp)) return false;
  return !!cmp.find?.('.em-body')?.[0];
}

function getEmCardTable(cmp) {
  if (!cmp?.get) return null;
  if (isEmCardTable(cmp)) return cmp;
  const body = getEmBodyCell(cmp);
  if (body) {
    let node = body.parent?.();
    while (node?.get) {
      if (isEmCardTable(node)) return node;
      if (isEmWrapTable(node) || node.get('type') === 'wrapper') break;
      node = node.parent?.();
    }
  }
  let node = cmp;
  while (node?.get) {
    if (isEmCardTable(node)) return node;
    if (node.get('type') === 'wrapper') break;
    node = node.parent?.();
  }
  return null;
}

function isInsideEmCard(cmp) {
  return !!getEmCardTable(cmp) && !isEmCardTable(cmp);
}

function isInsideEmFoot(cmp) {
  return !!getEmFootCell(cmp) && !isEmFootCell(cmp);
}

function shouldWrapAsEmText(cmp) {
  if (!cmp?.get || isEmTextBody(cmp) || getEmTextSlot(cmp) || isInsideEmFoot(cmp)) return false;
  const tag = (cmp.get('tagName') || '').toLowerCase();
  if (cmp.is('link')) return false;
  if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') return false;
  if (tag === 'p' && (cmp.is('text') || cmp.get('type') === 'text')) return true;
  return cmp.is('text') && tag === 'span' && !isEmTextBody(cmp);
}

function wrapComponentInTextSlot(cmp) {
  if (!shouldWrapAsEmText(cmp)) return cmp;
  const parent = cmp.parent?.();
  if (!parent) return cmp;

  const index = cmp.index();
  const oldStyle = { ...(cmp.getStyle?.() || {}) };
  const bodyStyle = {
    ...EM_TEXT_BODY_STYLE,
    color: oldStyle.color || EM_TEXT_BODY_STYLE.color,
    'font-size': oldStyle['font-size'] || EM_TEXT_BODY_STYLE['font-size'],
    'line-height': oldStyle['line-height'] || EM_TEXT_BODY_STYLE['line-height'],
    'margin-left': oldStyle['margin-left'] || '0',
    display: 'inline-block',
  };

  const added = parent.components().add(
    emTextSlotHtml(cmp.get('content') || '', { bodyStyle }),
    { at: index },
  );
  cmp.remove();
  const slot = Array.isArray(added) ? added[0] : added;
  const body = slot?.find?.('.em-text-body')?.[0] || slot?.components?.()?.at(0);
  return body || slot || cmp;
}

function getEditorWrapper(editor) {
  if (!editor) return null;
  try {
    return editor.getWrapper?.() || editor.DomComponents?.getWrapper?.() || null;
  } catch {
    return null;
  }
}

function migrateLegacyDivTextSlots(editor) {
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;

  const legacySlots = [];
  const walk = (cmp) => {
    if (isLegacyEmTextSlot(cmp)) legacySlots.push(cmp);
    cmp.components?.().forEach(walk);
  };
  walk(wrapper);

  legacySlots.forEach((slot) => {
    if (!slot?.get) return;
    const body = getEmTextBody(slot);
    const parent = slot.parent?.();
    if (!parent || !body) return;

    const index = slot.index();
    const content = body.get('content') || '';
    const extraClasses = [
      ...(slot.getClasses?.() || []),
      ...(body.getClasses?.() || []),
    ].filter((cls) => cls !== 'em-text-slot' && cls !== 'em-text-body');
    const bodyStyle = { ...(slot.getStyle?.() || {}), ...(body.getStyle?.() || {}) };

    slot.remove();
    parent.components().add(
      emTextSlotHtml(content, { slotClass: extraClasses.join(' '), bodyStyle }),
      { at: index },
    );
  });
}

function migrateEditorTextToSlots(editor) {
  migrateLegacyDivTextSlots(editor);
  const wrapper = getEditorWrapper(editor);
  if (!wrapper) return;
  const candidates = [];
  const walk = (cmp) => {
    if (shouldWrapAsEmText(cmp)) candidates.push(cmp);
    cmp.components?.().forEach(walk);
  };
  walk(wrapper);
  candidates.forEach((cmp) => {
    if (cmp?.get && shouldWrapAsEmText(cmp)) wrapComponentInTextSlot(cmp);
  });
}

function scheduleTextSlotMigration(editor) {
  let done = false;
  const run = () => {
    if (done) return;
    const wrapper = getEditorWrapper(editor);
    if (!wrapper) return;
    done = true;
    finalizeEditorContent(editor);
  };
  editor.onReady(run);
  editor.on('load', run);
}

function registerEmTextComponents(editor, { isContentReady = () => true } = {}) {
  editor.DomComponents.addType('em-text-body', {
    extend: 'text',
    model: {
      defaults: {
        tagName: 'p',
        classes: ['em-text-body'],
        resizable: EMAIL_TEXT_RESIZE,
        draggable: true,
        droppable: false,
        editable: true,
      },
    },
  });

  const ensureTextBodyResize = (cmp) => {
    if (!isEmTextBody(cmp)) return;
    cmp.set({
      resizable: EMAIL_TEXT_RESIZE,
      droppable: false,
      editable: true,
    });
  };

  editor.on('component:add', (cmp) => {
    if (isLegacyEmTextSlot(cmp)) {
      cmp.set({ droppable: false, resizable: false, highlightable: true });
    }
    ensureTextBodyResize(cmp);
    if (isEmTextBody(cmp)) return;
    if (!isContentReady()) return;
    if (shouldWrapAsEmText(cmp)) {
      requestAnimationFrame(() => {
        if (cmp?.get && shouldWrapAsEmText(cmp)) wrapComponentInTextSlot(cmp);
      });
    }
  });

  editor.on('component:selected', (cmp, opts) => {
    ensureTextBodyResize(cmp);
    if (opts?.fromLayers) return;
    if (isLegacyEmTextSlot(cmp)) {
      const body = getEmTextBody(cmp);
      if (body && editor.getSelected() === cmp) {
        requestAnimationFrame(() => editor.select(body));
      }
    }
  });
}

const EM_SECTION_STYLABLE = [
  'background-color',
  'background-image',
  'background-repeat',
  'background-size',
  'background-position',
  'background',
  'padding',
  'text-align',
  'border',
  'border-top',
  'border-radius',
];

const EM_FOOT_DEFAULT_STYLE = {
  'background-color': '',
  padding: '20px 40px',
  'text-align': 'center',
  'border-top': '1px solid #e5e7eb',
};

const EM_BODY_DEFAULT_STYLE = {
  padding: '40px',
};

const EM_HEAD_DEFAULT_STYLE = {
  'background-color': '#1d4ed8',
  padding: '24px 40px',
  'text-align': 'center',
};

const EM_BADGE_DEFAULT_STYLE = {
  'background-color': '#f5f3ff',
  padding: '28px 40px',
  'text-align': 'center',
};

const EM_WRAP_DEFAULT_STYLE = {
  'background-color': '#ffffff',
  padding: '32px 16px',
  'font-family': 'Arial,sans-serif',
  width: '100%',
  'min-height': '100%',
};

const EMAIL_STYLE_MANAGER_SECTORS = [
  {
    name: 'Background',
    open: true,
    properties: [
      'background-color',
      'background-image',
      'background-repeat',
      'background-size',
      'background-position',
      'background',
    ],
  },
  {
    name: 'Dimension',
    open: false,
    properties: ['width', 'height', 'max-width', 'min-height', 'margin', 'padding'],
  },
  {
    name: 'Typography',
    open: false,
    properties: [
      'font-family',
      'font-size',
      'font-weight',
      'letter-spacing',
      'color',
      'line-height',
      'text-align',
      'text-shadow',
    ],
  },
  {
    name: 'Decorations',
    open: false,
    properties: ['border-radius', 'border', 'box-shadow'],
  },
  {
    name: 'Extra',
    open: false,
    properties: ['opacity', 'transition', 'transform'],
  },
];

const EM_CARD_DEFAULT_STYLE = {
  'background-color': '#ffffff',
  'max-width': '600px',
  'border-radius': '8px',
};

const EM_SECTION_INTERACTION = {
  selectable: true,
  hoverable: true,
  highlightable: true,
};

function registerEmailSectionComponents(editor) {
  editor.DomComponents.addType('em-foot', {
    extend: 'cell',
    isComponent: (el) => {
      if (el.tagName !== 'TD') return false;
      return (el.getAttribute('class') || '').split(/\s+/).includes('em-foot');
    },
    model: {
      defaults: {
        type: 'em-foot',
        name: 'Unsubscribe footer',
        stylable: EM_SECTION_STYLABLE,
        style: EM_FOOT_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  editor.DomComponents.addType('em-body', {
    extend: 'cell',
    isComponent: (el) => {
      if (el.tagName !== 'TD') return false;
      return (el.getAttribute('class') || '').split(/\s+/).includes('em-body');
    },
    model: {
      defaults: {
        type: 'em-body',
        name: 'Body',
        stylable: EM_SECTION_STYLABLE,
        style: EM_BODY_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  editor.DomComponents.addType('em-head', {
    extend: 'cell',
    isComponent: (el) => {
      if (el.tagName !== 'TD') return false;
      return (el.getAttribute('class') || '').split(/\s+/).includes('em-head');
    },
    model: {
      defaults: {
        type: 'em-head',
        name: 'Header',
        stylable: EM_SECTION_STYLABLE,
        style: EM_HEAD_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  editor.DomComponents.addType('em-badge', {
    extend: 'cell',
    isComponent: (el) => {
      if (el.tagName !== 'TD') return false;
      return (el.getAttribute('class') || '').split(/\s+/).includes('em-badge');
    },
    model: {
      defaults: {
        type: 'em-badge',
        name: 'Highlight',
        stylable: EM_SECTION_STYLABLE,
        style: EM_BADGE_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  editor.DomComponents.addType('em-wrap', {
    extend: 'table',
    isComponent: (el) => {
      if (el.tagName !== 'TABLE') return false;
      return (el.getAttribute('class') || '').split(/\s+/).includes('em-wrap');
    },
    model: {
      defaults: {
        type: 'em-wrap',
        name: 'Page background',
        stylable: EM_SECTION_STYLABLE,
        style: EM_WRAP_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  editor.DomComponents.addType('em-card', {
    extend: 'table',
    isComponent: (el) => {
      if (el.tagName !== 'TABLE') return false;
      if ((el.getAttribute('class') || '').split(/\s+/).includes('em-wrap')) return false;
      return !!el.querySelector?.('.em-body');
    },
    model: {
      defaults: {
        type: 'em-card',
        name: 'Email card',
        stylable: EM_SECTION_STYLABLE,
        style: EM_CARD_DEFAULT_STYLE,
        ...EM_SECTION_INTERACTION,
      },
    },
  });

  const openBackgroundSector = () => {
    editor.StyleManager?.getSectors?.()?.forEach((sector) => {
      if (sector.getName?.() === 'Background') {
        sector.set('open', true);
      }
    });
  };

  editor.on('component:styleUpdate', (cmp) => {
    if (isEmWrapTable(cmp)) syncPageBackgroundPreview(editor);
    applySectionStyleSync(editor, cmp);
  });

  const styleProps = ['background-color', 'background', 'background-image'];
  styleProps.forEach((prop) => {
    editor.on(`component:styleUpdate:${prop}`, (cmp) => {
      if (isEmWrapTable(cmp)) syncPageBackgroundPreview(editor);
      applySectionStyleSync(editor, cmp);
    });
  });

  editor.on('style:property:update', () => {
    const cmp = editor.getSelected();
    if (!cmp || !isEmailSectionComponent(cmp)) return;
    requestAnimationFrame(() => applyUserSectionBackgroundSync(editor, cmp));
  });

  const syncStyleableBackground = (cmp) => {
    if (!cmp || !isEmailSectionComponent(cmp)) return;
    requestAnimationFrame(() => applyUserSectionBackgroundSync(editor, cmp));
  };
  editor.on('styleable:change:background-color', syncStyleableBackground);
  editor.on('styleable:change:background', syncStyleableBackground);
  editor.on('styleable:change:background-image', syncStyleableBackground);

  const isEditableContent = (cmp) => {
    if (!isGjsComponent(cmp)) return false;
    if (cmp.is('text') || cmp.is('link') || cmp.is('image')) return true;
    if (isEmTextBody(cmp) || getEmTextSlot(cmp)) return true;
    return false;
  };

  editor.on('component:selected', (cmp, opts) => {
    if (editor.RichTextEditor?.isActive?.()) return;
    if (opts?.fromLayers) {
      if (isEmHeadCell(cmp) || isEmBadgeCell(cmp) || isEmFootCell(cmp) || isEmBodyCell(cmp) || isEmWrapTable(cmp) || isEmCardTable(cmp)) {
        openBackgroundSector();
        applySectionStyleSync(editor, cmp);
      }
      return;
    }

    const foot = getEmFootCell(cmp);
    if (foot && !isEmFootCell(cmp) && editor.getSelected() === cmp) {
      requestAnimationFrame(() => editor.select(foot));
      return;
    }

    const head = getEmHeadCell(cmp);
    if (head && !isEmHeadCell(cmp) && !isEditableContent(cmp) && editor.getSelected() === cmp) {
      requestAnimationFrame(() => editor.select(head));
      return;
    }

    const badge = getEmBadgeCell(cmp);
    if (badge && !isEmBadgeCell(cmp) && !isEditableContent(cmp) && editor.getSelected() === cmp) {
      requestAnimationFrame(() => editor.select(badge));
      return;
    }

    const wrap = getEmWrapTable(cmp);
    if (wrap && !isInsideEmCard(cmp) && !isEmWrapTable(cmp) && editor.getSelected() === cmp) {
      requestAnimationFrame(() => editor.select(wrap));
      return;
    }

    const body = getEmBodyCell(cmp);
    if (
      body
      && !isEmBodyCell(cmp)
      && !isEditableContent(cmp)
      && !getEmFootCell(cmp)
      && editor.getSelected() === cmp
    ) {
      requestAnimationFrame(() => editor.select(body));
      return;
    }

    if (isEmHeadCell(cmp) || isEmBadgeCell(cmp) || isEmFootCell(cmp) || isEmBodyCell(cmp) || isEmWrapTable(cmp) || isEmCardTable(cmp)) {
      openBackgroundSector();
      applySectionStyleSync(editor, cmp);
    }
  });
}

function resolveHorizontalDragTarget(cmp) {
  if (!isGjsComponent(cmp)) return null;
  if (cmp.is('image')) return cmp;
  const body = getEmTextBody(cmp);
  if (isGjsComponent(body)) return body;
  if (cmp.is('text') || cmp.is('link')) return cmp;
  return null;
}

const CANVAS_RULER_SIZE = 22;
const CANVAS_RULER_STEP = 50;
const CANVAS_RULER_LABEL_EVERY = 100;
const ALIGN_SNAP_THRESHOLD = 6;
const ALIGN_GUIDE_SHOW_THRESHOLD = 28;

/** Component currently being dragged — crosshairs render from ruler sync while set. */
let dragCrosshairComponent = null;
let dragCrosshairRaf = null;

/** Locked ruler anchor — left ruler stays fixed; bottom ruler width/left lock on first layout. */
let cachedRulerGeometry = null;

const FIXED_RULER_LEFT = 0;

function resetRulerGeometryCache() {
  cachedRulerGeometry = null;
}

function lockRulerGeometryFromLayout(layout) {
  if (!layout || layout.frameWidth < 200) return null;
  cachedRulerGeometry = {
    frameLeft: layout.frameLeft,
    frameTop: layout.frameTop,
    frameWidth: layout.frameWidth,
    frameHeight: layout.frameHeight,
    rulerLeft: FIXED_RULER_LEFT,
    rulerBottom: layout.rulerBottom,
  };
  return cachedRulerGeometry;
}

function resolveStaticRulerGeometry(editor, layout) {
  if (!layout) return null;
  if (!cachedRulerGeometry) {
    return lockRulerGeometryFromLayout(layout);
  }
  // Left ruler stays fixed; bottom ruler tracks the live frame position/width.
  cachedRulerGeometry.rulerLeft = FIXED_RULER_LEFT;
  cachedRulerGeometry.rulerBottom = layout.rulerBottom;
  cachedRulerGeometry.frameTop = layout.frameTop;
  cachedRulerGeometry.frameLeft = layout.frameLeft;
  cachedRulerGeometry.frameWidth = layout.frameWidth;
  cachedRulerGeometry.frameHeight = Math.max(
    0,
    layout.rulerBottom - cachedRulerGeometry.frameTop,
  );
  return cachedRulerGeometry;
}

function getStaticFrameViewportRect(layout, staticR) {
  const { hostRect } = layout;
  return {
    left: hostRect.left + staticR.frameLeft,
    top: hostRect.top + staticR.frameTop,
    right: hostRect.left + staticR.frameLeft + staticR.frameWidth,
    bottom: hostRect.top + staticR.frameTop + staticR.frameHeight,
  };
}

function buildCanvasRulerTicks(lengthPx, vertical) {
  const parts = [];
  for (let px = 0; px <= lengthPx; px += 10) {
    const major = px % CANVAS_RULER_LABEL_EVERY === 0;
    const medium = !major && px % CANVAS_RULER_STEP === 0;
    const kind = major ? 'major' : medium ? 'medium' : 'minor';
    const label = major ? `<span class="gjs-ruler-label">${px}</span>` : '';
    const pos = vertical ? `top:${px}px` : `left:${px}px`;
    parts.push(`<div class="gjs-ruler-mark gjs-ruler-mark--${kind}" style="${pos}">${label}</div>`);
  }
  return parts.join('');
}

function getRulerLayout(editor) {
  const host = document.getElementById('gjs-canvas-ruler-host');
  const canvasRoot = editor.Canvas?.getElement?.();
  const frameWrap = canvasRoot?.querySelector('.gjs-frame-wrapper');
  const canvasEl = canvasRoot?.querySelector('.gjs-cv-canvas');
  if (!host || !frameWrap) return null;

  const hostRect = host.getBoundingClientRect();
  const frameRect = frameWrap.getBoundingClientRect();
  const frameWidth = Math.max(0, Math.round(frameWrap.offsetWidth));
  const frameLeft = frameRect.left - hostRect.left;
  const frameTop = frameRect.top - hostRect.top;

  // Anchor bottom ruler to the host's bottom strip (padding) — always visible, no zoom needed.
  const rulerBottom = host.clientHeight - CANVAS_RULER_SIZE;
  const frameHeight = Math.max(0, Math.round(rulerBottom - frameTop));

  return {
    host,
    hostRect,
    frameWrap,
    frameRect,
    canvasEl,
    frameLeft,
    frameTop,
    frameWidth,
    frameHeight,
    rulerLeft: FIXED_RULER_LEFT,
    rulerBottom,
  };
}

function syncCanvasPixelRulers(editor) {
  const layout = getRulerLayout(editor);
  const rulers = layout?.host.querySelector('.gjs-pixel-rulers');
  const staticR = resolveStaticRulerGeometry(editor, layout);
  if (!layout || !rulers || !staticR) return;

  const {
    frameLeft: staticFrameLeft,
    frameTop: staticFrameTop,
    frameWidth: staticFrameWidth,
    frameHeight: staticFrameHeight,
    rulerLeft,
    rulerBottom,
  } = staticR;

  const setBox = (el, box) => {
    if (!el) return;
    el.style.left = `${box.left}px`;
    el.style.top = `${box.top}px`;
    el.style.width = `${box.width}px`;
    el.style.height = `${box.height}px`;
  };

  setBox(rulers.querySelector('.gjs-ruler-corner--bl'), {
    left: rulerLeft,
    top: rulerBottom,
    width: CANVAS_RULER_SIZE,
    height: CANVAS_RULER_SIZE,
  });
  setBox(rulers.querySelector('.gjs-ruler--left'), {
    left: rulerLeft,
    top: staticFrameTop,
    width: CANVAS_RULER_SIZE,
    height: staticFrameHeight,
  });
  setBox(rulers.querySelector('.gjs-ruler--bottom'), {
    left: staticFrameLeft,
    top: rulerBottom,
    width: staticFrameWidth,
    height: CANVAS_RULER_SIZE,
  });

  const bottomTrack = rulers.querySelector('.gjs-ruler-track--bottom');
  const leftTrack = rulers.querySelector('.gjs-ruler-track--left');

  if (bottomTrack && bottomTrack.dataset.len !== String(staticFrameWidth)) {
    bottomTrack.dataset.len = staticFrameWidth;
    bottomTrack.innerHTML = buildCanvasRulerTicks(staticFrameWidth, false);
  }
  if (leftTrack && leftTrack.dataset.len !== String(staticFrameHeight)) {
    leftTrack.dataset.len = staticFrameHeight;
    leftTrack.innerHTML = buildCanvasRulerTicks(staticFrameHeight, true);
  }

  syncSelectionGuides(editor, layout, staticR, rulers);
}

function paintDragCrosshairs(editor, cmp) {
  const component = resolveEditorComponent(editor, cmp);
  if (!component || component.get('type') === 'wrapper') return false;

  dragCrosshairComponent = component;
  const layout = getRulerLayout(editor);
  const rulers = layout?.host?.querySelector('.gjs-pixel-rulers')
    || document.getElementById('gjs-canvas-ruler-host')?.querySelector('.gjs-pixel-rulers');
  const staticR = resolveStaticRulerGeometry(editor, layout);
  const metrics = getElementCrosshairMetrics(editor, component);
  if (!rulers || !metrics || !staticR) return false;

  renderDragCrosshairGuides(rulers, metrics, staticR);
  return true;
}

function hideDragCrosshairs() {
  dragCrosshairComponent = null;
  clearDragCrosshairGuides();
}

function getSelectionBoxRect(editor) {
  const canvasRoot = editor.Canvas?.getElement?.();
  const resizer = canvasRoot?.querySelector('.gjs-resizer-c');
  if (resizer && resizer.offsetWidth > 0 && resizer.offsetHeight > 0) {
    return resizer.getBoundingClientRect();
  }
  const selected = editor.getSelected();
  const viewEl = selected?.getView?.()?.el;
  return viewEl?.getBoundingClientRect?.() || null;
}

function getSelectionMetrics(editor, layout, staticR) {
  const selected = editor.getSelected();
  if (!selected || selected.get('type') === 'wrapper' || !layout || !staticR) return null;

  const elRect = getSelectionBoxRect(editor);
  if (!elRect || elRect.width <= 0 || elRect.height <= 0) return null;

  const frameRect = getStaticFrameViewportRect(layout, staticR);
  const clipLeft = Math.max(elRect.left, frameRect.left);
  const clipTop = Math.max(elRect.top, frameRect.top);
  const clipRight = Math.min(elRect.right, frameRect.right);
  const clipBottom = Math.min(elRect.bottom, frameRect.bottom);
  if (clipRight <= clipLeft || clipBottom <= clipTop) return null;

  const { hostRect } = layout;
  const left = clipLeft - hostRect.left;
  const top = clipTop - hostRect.top;
  const right = clipRight - hostRect.left;
  const bottom = clipBottom - hostRect.top;

  return {
    left,
    top,
    right,
    bottom,
    width: Math.round(clipRight - clipLeft),
    height: Math.round(clipBottom - clipTop),
    relLeft: Math.round(clipLeft - frameRect.left),
    relTop: Math.round(clipTop - frameRect.top),
  };
}

function syncSelectionGuides(editor, layout, staticR, rulers) {
  let guides = rulers.querySelector('.gjs-dev-guides');
  if (!guides) {
    guides = document.createElement('div');
    guides.className = 'gjs-dev-guides';
    rulers.appendChild(guides);
  }

  if (dragCrosshairComponent) {
    guides.innerHTML = '';
    return;
  }

  const metrics = getSelectionMetrics(editor, layout, staticR);
  if (!metrics) {
    guides.innerHTML = '';
    return;
  }

  const {
    left, top, right, bottom, width, height, relLeft, relTop,
  } = metrics;
  const {
    rulerLeft, rulerBottom,
  } = staticR;
  const bottomRulerMid = rulerBottom + CANVAS_RULER_SIZE / 2;
  const leftRulerMid = rulerLeft + CANVAS_RULER_SIZE / 2;
  const toRulerLeft = Math.max(1, left - rulerLeft);
  const toBottomRuler = Math.max(1, bottomRulerMid - bottom);

  guides.innerHTML = `
    <div class="gjs-dev-line gjs-dev-line--h" style="left:${rulerLeft}px;top:${top}px;width:${toRulerLeft}px"></div>
    <div class="gjs-dev-line gjs-dev-line--h" style="left:${rulerLeft}px;top:${bottom}px;width:${toRulerLeft}px"></div>
    <div class="gjs-dev-line gjs-dev-line--v" style="left:${left}px;top:${bottom}px;height:${toBottomRuler}px"></div>
    <div class="gjs-dev-line gjs-dev-line--v" style="left:${right}px;top:${bottom}px;height:${toBottomRuler}px"></div>
    <div class="gjs-dev-highlight gjs-dev-highlight--left" style="left:${rulerLeft}px;top:${top}px;height:${Math.max(1, bottom - top)}px"></div>
    <div class="gjs-dev-highlight gjs-dev-highlight--bottom" style="left:${left}px;top:${rulerBottom}px;width:${Math.max(1, right - left)}px"></div>
    <span class="gjs-dev-label gjs-dev-label--left" style="left:${leftRulerMid}px;top:${(top + bottom) / 2}px">${height}px</span>
    <span class="gjs-dev-label gjs-dev-label--bottom" style="left:${(left + right) / 2}px;top:${bottomRulerMid}px">${width}px</span>
    <span class="gjs-dev-label gjs-dev-label--pos" style="left:${left}px;top:${Math.max(4, top - 16)}px">${relLeft}, ${relTop}</span>
  `;
}

function getElementCrosshairMetrics(editor, cmp) {
  const component = resolveEditorComponent(editor, cmp);
  if (!component || component.get('type') === 'wrapper') return null;

  const dragTarget = resolveHorizontalDragTarget(component) || component;
  const layout = getRulerLayout(editor);
  const staticR = resolveStaticRulerGeometry(editor, layout);
  if (!layout || !staticR) return null;

  const viewEl = dragTarget.getView?.()?.el;
  const canvasRoot = editor.Canvas?.getElement?.();
  const candidates = [
    getSelectionBoxRect(editor),
    canvasRoot?.querySelector('.gjs-resizer-c')?.getBoundingClientRect?.(),
    canvasRoot?.querySelector('.gjs-highlighter-sel')?.getBoundingClientRect?.(),
    viewEl?.getBoundingClientRect?.(),
  ].filter(Boolean);

  let elRect = null;
  for (const rect of candidates) {
    if (rect.width > 0 && rect.height > 0) {
      elRect = rect;
      break;
    }
  }
  if (!elRect) return null;

  const frameRect = getStaticFrameViewportRect(layout, staticR);
  const clipLeft = Math.max(elRect.left, frameRect.left);
  const clipTop = Math.max(elRect.top, frameRect.top);
  const clipRight = Math.min(elRect.right, frameRect.right);
  const clipBottom = Math.min(elRect.bottom, frameRect.bottom);
  if (clipRight <= clipLeft || clipBottom <= clipTop) return null;

  const { hostRect } = layout;
  const left = clipLeft - hostRect.left;
  const top = clipTop - hostRect.top;
  const right = clipRight - hostRect.left;
  const bottom = clipBottom - hostRect.top;

  return {
    centerX: (left + right) / 2,
    centerY: (top + bottom) / 2,
    relCenterX: Math.round((clipLeft + clipRight) / 2 - frameRect.left),
    relCenterY: Math.round((clipTop + clipBottom) / 2 - frameRect.top),
  };
}

function getDragCrosshairLayer(rulers) {
  if (!rulers) return null;
  let layer = rulers.querySelector('.gjs-drag-crosshairs');
  if (!layer) {
    layer = document.createElement('div');
    layer.className = 'gjs-drag-crosshairs';
    rulers.appendChild(layer);
  }
  return layer;
}

function renderDragCrosshairGuides(rulers, metrics, staticR) {
  if (!rulers || !metrics || !staticR) return;

  const guides = getDragCrosshairLayer(rulers);
  if (!guides) return;

  const {
    centerX, centerY, relCenterX, relCenterY,
  } = metrics;
  const { rulerLeft, rulerBottom, frameLeft, frameWidth } = staticR;
  const frameRight = frameLeft + frameWidth;
  const bottomRulerMid = rulerBottom + CANVAS_RULER_SIZE / 2;
  const leftRulerMid = rulerLeft + CANVAS_RULER_SIZE / 2;
  const hLineWidth = Math.max(1, frameRight - rulerLeft);
  const vLineHeight = Math.max(1, bottomRulerMid - centerY);

  guides.innerHTML = `
    <div class="gjs-dev-line gjs-dev-line--h gjs-dev-line--center" style="left:${rulerLeft}px;top:${centerY}px;width:${hLineWidth}px"></div>
    <div class="gjs-dev-line gjs-dev-line--v gjs-dev-line--center" style="left:${centerX}px;top:${centerY}px;height:${vLineHeight}px"></div>
    <div class="gjs-dev-highlight gjs-dev-highlight--left" style="left:${rulerLeft}px;top:${centerY}px;width:${CANVAS_RULER_SIZE}px;height:2px;transform:translateY(-0.5px)"></div>
    <div class="gjs-dev-highlight gjs-dev-highlight--bottom" style="left:${centerX}px;top:${rulerBottom}px;width:2px;height:${CANVAS_RULER_SIZE}px;transform:translateX(-0.5px)"></div>
    <span class="gjs-dev-label gjs-dev-label--left" style="left:${leftRulerMid}px;top:${centerY}px">${relCenterY}px</span>
    <span class="gjs-dev-label gjs-dev-label--bottom" style="left:${centerX}px;top:${bottomRulerMid}px">${relCenterX}px</span>
  `;
}

function clearDragCrosshairGuides() {
  const layer = document.getElementById('gjs-canvas-ruler-host')?.querySelector('.gjs-drag-crosshairs');
  if (layer) layer.innerHTML = '';
}

function startDragCrosshairLoop(editor, getTarget) {
  if (dragCrosshairRaf) return;
  const tick = () => {
    const target = typeof getTarget === 'function' ? getTarget() : dragCrosshairComponent;
    if (!target) {
      dragCrosshairRaf = null;
      return;
    }
    paintDragCrosshairs(editor, target);
    dragCrosshairRaf = requestAnimationFrame(tick);
  };
  dragCrosshairRaf = requestAnimationFrame(tick);
}

function stopDragCrosshairLoop() {
  if (dragCrosshairRaf) cancelAnimationFrame(dragCrosshairRaf);
  dragCrosshairRaf = null;
}

function setupCanvasPixelRulers(editor) {
  let rafId = null;
  let resizeGuideRaf = null;
  let resizingComponent = null;

  const scheduleSync = () => {
    if (rafId) cancelAnimationFrame(rafId);
    rafId = requestAnimationFrame(() => {
      rafId = null;
      syncCanvasPixelRulers(editor);
    });
  };

  const stopResizeGuideLoop = () => {
    if (resizeGuideRaf) cancelAnimationFrame(resizeGuideRaf);
    resizeGuideRaf = null;
  };

  const startResizeGuideLoop = () => {
    if (resizeGuideRaf) return;
    const tick = () => {
      if (!resizingComponent) {
        resizeGuideRaf = null;
        return;
      }
      syncCanvasPixelRulers(editor);
      resizeGuideRaf = requestAnimationFrame(tick);
    };
    resizeGuideRaf = requestAnimationFrame(tick);
  };

  const onResizeStart = (payload) => {
    const cmp = payload?.component || resolveEditorComponent(editor, payload);
    if (!isGjsComponent(cmp) || cmp.get('type') === 'wrapper') return;
    resizingComponent = cmp;
    startResizeGuideLoop();
    scheduleSync();
  };

  const onResizeEnd = () => {
    resizingComponent = null;
    stopResizeGuideLoop();
    scheduleSync();
  };

  const attach = () => {
    const host = document.getElementById('gjs-canvas-ruler-host');
    if (!host || host.querySelector('.gjs-pixel-rulers')) return;

    const rulers = document.createElement('div');
    rulers.className = 'gjs-pixel-rulers';
    rulers.innerHTML = `
      <div class="gjs-ruler-corner gjs-ruler-corner--bl"></div>
      <div class="gjs-ruler gjs-ruler--left"><div class="gjs-ruler-track gjs-ruler-track--v gjs-ruler-track--left"></div></div>
      <div class="gjs-ruler gjs-ruler--bottom"><div class="gjs-ruler-track gjs-ruler-track--h gjs-ruler-track--bottom"></div></div>
      <div class="gjs-dev-guides"></div>
      <div class="gjs-drag-crosshairs"></div>
      <div class="gjs-align-guides"></div>
    `;
    host.appendChild(rulers);
    scheduleSync();
  };

  const rulerEvents = [
    'canvas:scroll',
    'change:canvasOffset',
    'frame:load',
    'change:device',
    'component:add',
    'component:remove',
    'component:update',
    'component:styleUpdate',
    'component:selected',
    'component:deselected',
    'component:resize:move',
    'component:resize:update',
    'undo',
    'redo',
  ];
  const onFrameLoad = () => {
    const frameLayout = getRulerLayout(editor);
    if (frameLayout && !cachedRulerGeometry) {
      lockRulerGeometryFromLayout(frameLayout);
    }
    scheduleSync();
  };
  const onSelected = () => {
    scheduleSync();
    requestAnimationFrame(() => scheduleSync());
  };

  editor.on('frame:load', onFrameLoad);
  rulerEvents.forEach((ev) => {
    if (ev !== 'frame:load') editor.on(ev, scheduleSync);
  });
  editor.on('component:selected', onSelected);
  editor.on('component:resize:start', onResizeStart);
  editor.on('component:resize:end', onResizeEnd);
  window.addEventListener('resize', scheduleSync);

  let canvasScrollEl = null;
  const onCanvasScroll = () => scheduleSync();
  const attachCanvasScroll = () => {
    const next = editor.Canvas?.getElement?.()?.querySelector('.gjs-cv-canvas');
    if (next === canvasScrollEl) return;
    canvasScrollEl?.removeEventListener('scroll', onCanvasScroll);
    canvasScrollEl = next;
    canvasScrollEl?.addEventListener('scroll', onCanvasScroll, { passive: true });
  };

  editor.onReady(() => {
    attach();
    attachCanvasScroll();
  });
  editor.on('load', () => {
    attach();
    attachCanvasScroll();
  });
  editor.on('frame:load', attachCanvasScroll);
  setTimeout(scheduleSync, 300);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    resizingComponent = null;
    stopResizeGuideLoop();
    canvasScrollEl?.removeEventListener('scroll', onCanvasScroll);
    window.removeEventListener('resize', scheduleSync);
    rulerEvents.forEach((ev) => {
      if (ev !== 'frame:load') editor.off(ev, scheduleSync);
    });
    editor.off('frame:load', onFrameLoad);
    editor.off('component:selected', onSelected);
    editor.off('component:resize:start', onResizeStart);
    editor.off('component:resize:end', onResizeEnd);
    resetRulerGeometryCache();
  };
}

function isGjsComponent(cmp) {
  return !!(cmp && typeof cmp.get === 'function' && typeof cmp.is === 'function');
}

function resolveEditorComponent(editor, payload, ...extra) {
  if (isGjsComponent(payload)) return payload;
  if (isGjsComponent(extra[0])) return extra[0];
  if (payload?.sourceModel && isGjsComponent(payload.sourceModel)) return payload.sourceModel;
  if (payload?.srcModel && isGjsComponent(payload.srcModel)) return payload.srcModel;
  if (payload?.modelToDrop && isGjsComponent(payload.modelToDrop)) return payload.modelToDrop;
  if (payload?.targetModel && isGjsComponent(payload.targetModel)) return payload.targetModel;
  if (payload?.model && isGjsComponent(payload.model)) return payload.model;
  if (payload && typeof payload === 'object' && payload.tagName) {
    const fromEl = editor?.getSelected?.();
    if (isGjsComponent(fromEl)) return fromEl;
  }
  if (!payload) {
    const selected = editor.getSelected?.();
    return isGjsComponent(selected) ? selected : null;
  }
  const selected = editor.getSelected?.();
  return isGjsComponent(selected) ? selected : null;
}

function parseMarginPx(value) {
  if (value == null || value === '' || value === 'auto') return 0;
  const n = parseFloat(String(value).replace('px', ''));
  return Number.isFinite(n) ? n : 0;
}

function getComponentAlignMetrics(editor, cmp) {
  const component = resolveEditorComponent(editor, cmp);
  if (!component || typeof component.get !== 'function') return null;
  if (component.get('type') === 'wrapper') return null;
  const dragTarget = resolveHorizontalDragTarget(component) || component;
  const layout = getRulerLayout(editor);
  const staticR = resolveStaticRulerGeometry(editor, layout);
  if (!layout || !staticR) return null;

  const viewEl = dragTarget.getView?.()?.el;
  if (!viewEl) return null;

  const elRect = viewEl.getBoundingClientRect();
  const frameRect = getStaticFrameViewportRect(layout, staticR);
  const clipLeft = Math.max(elRect.left, frameRect.left);
  const clipRight = Math.min(elRect.right, frameRect.right);
  const clipTop = Math.max(elRect.top, frameRect.top);
  const clipBottom = Math.min(elRect.bottom, frameRect.bottom);
  if (clipRight <= clipLeft || clipBottom <= clipTop) return null;

  const width = clipRight - clipLeft;
  const relLeft = clipLeft - frameRect.left;
  const relCenterX = relLeft + width / 2;
  const frameCenterX = staticR.frameWidth / 2;

  return {
    component,
    staticR,
    width,
    relCenterX,
    frameCenterX,
    delta: Math.abs(relCenterX - frameCenterX),
  };
}

function isHorizontallyMovable(cmp) {
  return !!resolveHorizontalDragTarget(cmp);
}

function shouldSnapComponentToCenter(cmp) {
  return isHorizontallyMovable(cmp);
}

function getHorizontalOffset(cmp) {
  const target = resolveHorizontalDragTarget(cmp) || cmp;
  const style = target?.getStyle?.() || {};
  const fromModel = parseMarginPx(style['margin-left']);
  if (fromModel > 0) return fromModel;
  const el = target?.getView?.()?.el;
  if (el?.ownerDocument) {
    try {
      const computed = el.ownerDocument.defaultView?.getComputedStyle(el);
      return parseMarginPx(computed?.marginLeft);
    } catch {
      /* frame not ready */
    }
  }
  return fromModel;
}

function applyHorizontalOffset(cmp, px) {
  const target = resolveHorizontalDragTarget(cmp);
  if (!target?.addStyle) return;
  const offset = Math.max(0, Math.round(px));

  if (isEmTextBody(target)) {
    target.addStyle({
      display: 'inline-block',
      'margin-top': '0',
      'margin-right': '0',
      'margin-bottom': '0',
      'margin-left': `${offset}px`,
      'max-width': '100%',
      'box-sizing': 'border-box',
    });
  } else if (target.is('image')) {
    target.addStyle({
      display: 'block',
      'margin-top': '0',
      'margin-right': 'auto',
      'margin-bottom': '0',
      'margin-left': `${offset}px`,
    });
  } else {
    target.addStyle({
      display: 'inline-block',
      'margin-top': '0',
      'margin-right': '0',
      'margin-bottom': '0',
      'margin-left': `${offset}px`,
    });
  }

  const el = target.getView?.()?.el;
  if (el) el.style.setProperty('margin-left', `${offset}px`, 'important');
}

function snapComponentToCenter(cmp, metrics) {
  if (!cmp?.get || !metrics) return;

  const target = resolveHorizontalDragTarget(cmp) || cmp;
  const slot = getEmTextSlot(target);
  const { staticR, width } = metrics;
  const isWide = width >= staticR.frameWidth * 0.85;

  if (target.is('image')) {
    target.addStyle({
      display: 'block',
      'margin-left': 'auto',
      'margin-right': 'auto',
      'margin-top': '0',
      'margin-bottom': '0',
    });
    return;
  }

  if (isEmTextBody(target) && slot) {
    if (isWide) {
      slot.addStyle({ 'text-align': 'center' });
      target.addStyle({
        display: 'inline-block',
        'margin-left': '0',
        'margin-right': '0',
      });
      return;
    }
    slot.addStyle({ 'text-align': 'left' });
    target.addStyle({
      display: 'inline-block',
      'margin-left': 'auto',
      'margin-right': 'auto',
    });
    return;
  }

  if (target.is('text') || target.is('link')) {
    if (isWide) {
      target.addStyle({
        display: 'block',
        'text-align': 'center',
        'margin-left': '0',
        'margin-right': '0',
      });
      return;
    }
    target.addStyle({
      display: 'inline-block',
      'margin-left': 'auto',
      'margin-right': 'auto',
      'text-align': 'left',
    });
  }
}

function renderCenterAlignGuide(layer, metrics) {
  if (!layer) return;
  if (!metrics || metrics.delta > ALIGN_GUIDE_SHOW_THRESHOLD) {
    layer.innerHTML = '';
    return;
  }

  const { staticR, frameCenterX, delta } = metrics;
  const centerX = staticR.frameLeft + frameCenterX;
  const top = staticR.frameTop;
  const height = staticR.rulerBottom + CANVAS_RULER_SIZE / 2 - top;
  const snapped = delta <= ALIGN_SNAP_THRESHOLD;

  layer.innerHTML = `
    <div class="gjs-align-guide gjs-align-guide--center-v${snapped ? ' gjs-align-guide--snapped' : ''}" style="left:${centerX}px;top:${top}px;height:${height}px"></div>
    ${snapped ? `<span class="gjs-align-guide-label" style="left:${centerX}px;top:${top + 6}px">center</span>` : ''}
  `;
}

function setupCenterAlignGuides(editor) {
  let dragActive = false;
  let pointerDown = false;
  let activeComponent = null;
  let hDrag = null;
  let frameListeners = null;
  let windowDragListeners = false;
  let sorterDragDepth = 0;

  const getCrosshairTarget = () => (
    isGjsComponent(activeComponent) ? activeComponent : dragCrosshairComponent
  );

  const getAlignLayer = () => {
    const host = document.getElementById('gjs-canvas-ruler-host');
    return host?.querySelector('.gjs-align-guides');
  };

  const ensureAlignLayer = () => {
    const rulers = document.getElementById('gjs-canvas-ruler-host')?.querySelector('.gjs-pixel-rulers');
    if (!rulers) return;
    if (!rulers.querySelector('.gjs-align-guides')) {
      const layer = document.createElement('div');
      layer.className = 'gjs-align-guides';
      rulers.appendChild(layer);
    }
  };

  const clearGuide = () => {
    const layer = getAlignLayer();
    if (layer) layer.innerHTML = '';
  };

  const resolveTarget = (payload, ...extra) => {
    const resolved = resolveEditorComponent(editor, payload, ...extra);
    if (isGjsComponent(resolved)) {
      activeComponent = resolved;
      return resolved;
    }
    return isGjsComponent(activeComponent) ? activeComponent : null;
  };

  const updateGuide = (payload, ...extra) => {
    if (!dragActive && !pointerDown && !dragCrosshairComponent) {
      clearGuide();
      return null;
    }
    const target = resolveTarget(payload, ...extra);
    if (!target) {
      clearGuide();
      return null;
    }

    if (isHorizontallyMovable(target)) {
      const metrics = getComponentAlignMetrics(editor, target);
      ensureAlignLayer();
      renderCenterAlignGuide(getAlignLayer(), metrics);
      return metrics;
    }

    clearGuide();
    return null;
  };

  const stopDragTrack = (payload, ...extra) => {
    if (!dragActive && !pointerDown && !hDrag && !dragCrosshairComponent) return;

    dragActive = false;

    const target = resolveTarget(payload, ...extra) || resolveTarget(hDrag?.cmp);
    const metrics = target && isHorizontallyMovable(target)
      ? getComponentAlignMetrics(editor, target)
      : null;
    if (target && metrics && metrics.delta <= ALIGN_SNAP_THRESHOLD && shouldSnapComponentToCenter(target)) {
      snapComponentToCenter(target, metrics);
    }

    hDrag = null;
    activeComponent = null;
    pointerDown = false;
    clearGuide();
    hideDragCrosshairs();
    stopDragCrosshairLoop();
    syncCanvasPixelRulers(editor);
  };

  const startDragTrack = (payload, ...extra) => {
    const target = resolveTarget(payload, ...extra);
    if (!target || target.get('type') === 'wrapper') return;
    dragActive = true;
    paintDragCrosshairs(editor, target);
    startDragCrosshairLoop(editor, getCrosshairTarget);
    updateGuide(target);
  };

  const detachWindowDragListeners = () => {
    if (!windowDragListeners) return;
    window.removeEventListener('mousemove', onWindowMouseMove, true);
    window.removeEventListener('mouseup', onWindowMouseUp, true);
    windowDragListeners = false;
  };

  const cancelPendingHorizontalDrag = () => {
    detachWindowDragListeners();
    hDrag = null;
  };

  const onWindowMouseMove = (e) => {
    if (!hDrag) return;
    const dx = e.clientX - hDrag.startX;
    const dy = e.clientY - hDrag.startY;
    if (!hDrag.moved) {
      if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
      const isTextOrImage = isHorizontallyMovable(hDrag.cmp);
      const horizontalIntent = e.altKey || Math.abs(dx) >= Math.abs(dy) || (isTextOrImage && Math.abs(dx) >= 3);
      if (!horizontalIntent) {
        cancelPendingHorizontalDrag();
        return;
      }
      hDrag.moved = true;
      pointerDown = true;
      cancelCanvasSorterDrag();
      startDragTrack(hDrag.cmp);
      paintDragCrosshairs(editor, hDrag.cmp);
      updateGuide(hDrag.cmp);
      e.preventDefault();
    }

    if (!hDrag.moved) return;

    const layout = getRulerLayout(editor);
    const staticR = resolveStaticRulerGeometry(editor, layout);
    const maxMargin = staticR ? Math.max(0, staticR.frameWidth - 20) : 580;
    const newOffset = Math.max(0, Math.min(maxMargin, hDrag.startOffset + dx));
    applyHorizontalOffset(hDrag.cmp, newOffset);
    paintDragCrosshairs(editor, hDrag.cmp);
    updateGuide(hDrag.cmp);
    e.preventDefault();
  };

  const onWindowMouseUp = () => {
    detachWindowDragListeners();
    if (hDrag) {
      if (hDrag.moved) {
        stopDragTrack(hDrag.cmp);
      }
      hDrag = null;
      return;
    }
    if (pointerDown || dragActive) {
      stopDragTrack();
    }
  };

  const cancelCanvasSorterDrag = () => {
    try {
      const canvasView = editor.Canvas?.getCanvasView?.();
      canvasView?.sorter?.cancelDrag?.();
    } catch {
      /* ignore */
    }
  };

  const beginHorizontalDrag = (cmp, clientX, clientY) => {
    const dragTarget = resolveHorizontalDragTarget(cmp);
    if (!dragTarget) return;
    hDrag = {
      cmp: dragTarget,
      startX: clientX,
      startY: clientY,
      startOffset: getHorizontalOffset(dragTarget),
      moved: false,
    };
    activeComponent = dragTarget;
    detachWindowDragListeners();
    window.addEventListener('mousemove', onWindowMouseMove, true);
    window.addEventListener('mouseup', onWindowMouseUp, true);
    windowDragListeners = true;
  };

  const onFrameMouseDown = (e) => {
    if (e.button !== 0) return;
    if (editor.RichTextEditor?.isActive?.()) return;
    if (e.target?.closest?.('.gjs-resizer-h, .gjs-resizer-c, .gjs-resizer')) return;

    const selected = editor.getSelected();
    if (!selected || selected.get('type') === 'wrapper') return;
    const viewEl = selected.getView?.()?.el;
    if (!viewEl?.contains(e.target)) return;

    const dragTarget = resolveHorizontalDragTarget(selected);
    if (dragTarget) {
      beginHorizontalDrag(selected, e.clientX, e.clientY);
      return;
    }
    startDragTrack(selected);
    const onUp = () => {
      window.removeEventListener('mouseup', onUp, true);
      if (sorterDragDepth === 0 && !pointerDown && !hDrag) {
        stopDragTrack();
      }
    };
    window.addEventListener('mouseup', onUp, true);
  };

  const attachFrameListeners = () => {
    detachFrameListeners();
    const frame = editor.Canvas?.getFrameEl?.();
    const doc = frame?.contentDocument;
    if (!doc) return;
    doc.addEventListener('mousedown', onFrameMouseDown, true);
    frameListeners = { doc };
  };

  const detachFrameListeners = () => {
    if (!frameListeners?.doc) return;
    frameListeners.doc.removeEventListener('mousedown', onFrameMouseDown, true);
    frameListeners = null;
  };

  const dragStarts = ['sorter:drag:start'];
  const dragEnds = ['sorter:drag:end'];
  const dragMoves = ['sorter:drag'];

  const onDragStart = (payload, model) => {
    sorterDragDepth += 1;
    startDragTrack(payload, model);
  };
  const onDragEnd = () => {
    if (sorterDragDepth <= 0) return;
    sorterDragDepth -= 1;
    if (hDrag || pointerDown || sorterDragDepth > 0) return;
    stopDragTrack();
  };
  const onDragMove = (payload, model) => {
    const target = resolveTarget(payload, model);
    if (target) paintDragCrosshairs(editor, target);
    updateGuide(payload, model);
  };
  const onStyleUpdate = () => {
    if (pointerDown || dragActive || dragCrosshairComponent) {
      const target = getCrosshairTarget();
      if (target) paintDragCrosshairs(editor, target);
      updateGuide(activeComponent);
    }
  };

  const onResizeMove = (payload) => {
    const cmp = payload?.component || resolveEditorComponent(editor, payload);
    if (!isGjsComponent(cmp)) return;
    scheduleSyncCanvasGuides(editor, cmp);
  };

  const onResizeEnd = () => {
    scheduleSyncCanvasGuides(editor, editor.getSelected());
  };

  function scheduleSyncCanvasGuides(ed, cmp) {
    requestAnimationFrame(() => {
      syncCanvasPixelRulers(ed);
      if (isHorizontallyMovable(cmp)) {
        ensureAlignLayer();
        renderCenterAlignGuide(getAlignLayer(), getComponentAlignMetrics(ed, cmp));
      }
    });
  }

  dragStarts.forEach((ev) => editor.on(ev, onDragStart));
  dragEnds.forEach((ev) => editor.on(ev, onDragEnd));
  dragMoves.forEach((ev) => editor.on(ev, onDragMove));
  editor.on('component:styleUpdate', onStyleUpdate);
  editor.on('component:resize:move', onResizeMove);
  editor.on('component:resize:update', onResizeMove);
  editor.on('component:resize:end', onResizeEnd);
  editor.on('component:resize:start', cancelPendingHorizontalDrag);
  editor.on('frame:load', attachFrameListeners);

  const cleanup = () => {
    dragActive = false;
    pointerDown = false;
    activeComponent = null;
    hDrag = null;
    clearGuide();
    hideDragCrosshairs();
    stopDragCrosshairLoop();
    dragStarts.forEach((ev) => editor.off(ev, onDragStart));
    dragEnds.forEach((ev) => editor.off(ev, onDragEnd));
    dragMoves.forEach((ev) => editor.off(ev, onDragMove));
    editor.off('component:styleUpdate', onStyleUpdate);
    editor.off('component:resize:move', onResizeMove);
    editor.off('component:resize:update', onResizeMove);
    editor.off('component:resize:end', onResizeEnd);
    editor.off('component:resize:start', cancelPendingHorizontalDrag);
    editor.off('frame:load', attachFrameListeners);
    detachWindowDragListeners();
    detachFrameListeners();
    clearGuide();
    hideDragCrosshairs();
    stopDragCrosshairLoop();
  };

  editor.onReady(() => {
    ensureAlignLayer();
    attachFrameListeners();
  });
  editor.on('load', () => {
    ensureAlignLayer();
    attachFrameListeners();
  });

  return cleanup;
}

const TEXT_BLOCK_ICON = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M18.5,4L19.66,8.35L18.7,8.61C18.25,7.74 17.79,6.87 17.26,6.43C16.73,6 16.11,6 15.5,6H13V16.5C13,17 13,17.5 13.33,17.75C13.67,18 14.33,18 15,18V19H9V18C9.67,18 10.33,18 10.67,17.75C11,17.5 11,17 11,16.5V6H8.5C7.89,6 7.27,6 6.74,6.43C6.21,6.87 5.75,7.74 5.3,8.61L4.34,8.35L5.5,4H18.5Z"/></svg>';

const TEXT_ROW_2_ICON = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3,11H11V3H3M13,11H21V3H13M3,21H11V13H3M13,21H21V13H13"/></svg>';

const TEXT_ROW_2_BLOCK = `
<table class="em-text-row" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="width:100%;">
  <tr>
    <td class="em-text-row__col" style="width:50%;vertical-align:top;padding:10px;">
      ${emTextSlotHtml('Text left')}
    </td>
    <td class="em-text-row__col" style="width:50%;vertical-align:top;padding:10px;">
      ${emTextSlotHtml('Text right')}
    </td>
  </tr>
</table>
`;

function registerTextLayoutBlocks(editor) {
  editor.BlockManager.add('text-row-2', {
    label: '2 texts side by side',
    media: TEXT_ROW_2_ICON,
    content: TEXT_ROW_2_BLOCK,
  });

  editor.BlockManager.add('text-half', {
    label: 'Half-width text',
    media: TEXT_BLOCK_ICON,
    content: emTextSlotHtml('Text here', {
      slotClass: 'em-text-half',
      bodyStyle: { padding: '10px' },
    }),
  });

  const textBlock = editor.BlockManager.get('text');
  if (textBlock) {
    textBlock.set('content', emTextSlotHtml('Write your email content here.'));
  }

  editor.BlockManager.render();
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

async function fetchEmailGalleryAssets(workspaceId) {
  const token = localStorage.getItem('token');
  const res = await axios.get(
    `${API_BASE}/workspaces/${workspaceId}/email-assets`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return res.data?.data || [];
}

async function deleteEmailGalleryAsset(workspaceId, assetId) {
  const token = localStorage.getItem('token');
  await axios.delete(
    `${API_BASE}/workspaces/${workspaceId}/email-assets/${encodeURIComponent(assetId)}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
}

function syncGalleryAssets(editor, workspaceId) {
  if (!editor || !workspaceId) return Promise.resolve();

  return fetchEmailGalleryAssets(workspaceId)
    .then((assets) => {
      const am = editor.AssetManager;
      const existing = new Set(
        am.getAll().map((asset) => asset.getSrc?.() || asset.get?.('src')),
      );

      assets.forEach((asset) => {
        if (asset?.src && !existing.has(asset.src)) {
          am.add(asset);
          existing.add(asset.src);
        }
      });

      if (am.isOpen?.()) {
        am.render();
      }
    })
    .catch((err) => {
      console.error('Failed to load image gallery', err);
    });
}

function openImageGallery(editor, workspaceId) {
  if (!editor || !workspaceId) return;

  syncGalleryAssets(editor, workspaceId).finally(() => {
    editor.AssetManager.open({
      types: ['image'],
      select(asset, complete) {
        applyImageToCanvas(editor, asset.getSrc());
        if (complete) editor.AssetManager.close();
      },
    });
  });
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
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background-color:#ffffff;padding:40px 8px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-body" style="padding:40px;">
          ${emTextSlotHtml('Write your email content here.')}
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
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background-color:#f3f4f6;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background-color:#1d4ed8;padding:24px 40px;text-align:center;">
        <h1 class="em-title" style="margin:0;color:#ffffff;font-size:26px;font-weight:700;">Your Company</h1>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;">
        <h2 style="margin:0 0 16px;color:#111827;font-size:22px;">Hello {{name}} 👋</h2>
        <p style="margin:0 0 20px;color:#4b5563;font-size:15px;line-height:1.7;">Welcome to our latest newsletter. Here's what we've been working on this month and some exciting updates we want to share with you.</p>
        <p style="margin:0 0 28px;color:#4b5563;font-size:15px;line-height:1.7;">We're thrilled to announce some major improvements to our platform that will make your experience even better.</p>
        <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
          <a class="em-btn" href="#" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;padding:13px 32px;border-radius:6px;font-size:15px;font-weight:600;">Read More →</a>
        </td></tr></table>
      </td></tr>
      <tr><td class="em-foot" style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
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
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background-color:#fffbeb;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background-color:#f59e0b;background-image:linear-gradient(135deg,#f59e0b,#d97706);padding:48px 40px;text-align:center;">
        <p style="margin:0 0 8px;color:#fffbeb;font-size:14px;font-weight:600;text-transform:uppercase;letter-spacing:2px;">Limited Time Offer</p>
        <h1 class="em-title" style="margin:0 0 12px;color:#ffffff;font-size:48px;font-weight:800;line-height:1;">50% OFF</h1>
        <p style="margin:0;color:#fef3c7;font-size:17px;">Everything in our store — this weekend only</p>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;text-align:center;">
        <p style="margin:0 0 8px;color:#374151;font-size:16px;">Hi {{name}},</p>
        <p style="margin:0 0 28px;color:#6b7280;font-size:15px;line-height:1.7;">Don't miss out on our biggest sale of the year. Use the code below at checkout to claim your discount.</p>
        <div class="em-code" style="background:#fffbeb;border:2px dashed #f59e0b;border-radius:8px;padding:16px 32px;display:inline-block;margin-bottom:28px;">
          <span style="color:#d97706;font-size:22px;font-weight:800;letter-spacing:4px;">SAVE50</span>
        </div><br>
        <a class="em-btn" href="#" style="display:inline-block;background:#d97706;color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:6px;font-size:16px;font-weight:700;">Shop Now →</a>
      </td></tr>
      <tr><td class="em-foot" style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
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
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background-color:#f0fdf4;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-head" style="background-color:#059669;padding:36px 40px;text-align:center;">
        <div style="width:64px;height:64px;background:#ffffff;border-radius:50%;display:inline-block;line-height:64px;margin-bottom:16px;font-size:28px;">👋</div>
        <h1 class="em-title" style="margin:0;color:#ffffff;font-size:26px;font-weight:700;">Welcome aboard!</h1>
      </td></tr>
      <tr><td class="em-body" style="padding:40px;">
        <p style="margin:0 0 20px;color:#111827;font-size:17px;font-weight:600;">Hi {{name}}, we're so glad you're here.</p>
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
      <tr><td class="em-foot" style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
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
<table class="em-wrap" width="100%" cellpadding="0" cellspacing="0" style="font-family:Arial,sans-serif;background-color:#faf5ff;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr><td class="em-body" style="padding:40px 40px 0;text-align:center;">
        <span style="display:inline-block;background:#ede9fe;color:#7c3aed;font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:2px;padding:6px 16px;border-radius:20px;">Announcement</span>
        <h1 class="em-title" style="margin:20px 0 16px;color:#111827;font-size:28px;font-weight:800;line-height:1.3;">We're launching something big</h1>
        <p style="margin:0 0 32px;color:#6b7280;font-size:16px;line-height:1.7;">Hi {{name}}, after months of hard work, we're excited to share what we've been building.</p>
      </td></tr>
      <tr><td class="em-badge" style="background-color:#f5f3ff;padding:28px 40px;text-align:center;">
        <p style="margin:0 0 8px;color:#5b21b6;font-size:14px;font-weight:600;">KEY HIGHLIGHTS</p>
        <p style="margin:0;color:#374151;font-size:15px;line-height:1.8;">✦ Feature one — describe it briefly<br>✦ Feature two — describe it briefly<br>✦ Feature three — describe it briefly</p>
      </td></tr>
      <tr><td class="em-body" style="padding:32px 40px;text-align:center;">
        <p style="margin:0 0 24px;color:#4b5563;font-size:15px;line-height:1.7;">Ready to experience it? Click below to be among the first to try it.</p>
        <a class="em-btn" href="#" style="display:inline-block;background:#7c3aed;color:#ffffff;text-decoration:none;padding:13px 36px;border-radius:6px;font-size:15px;font-weight:600;">Learn More →</a>
      </td></tr>
      <tr><td class="em-foot" style="background-color:#f9fafb;padding:20px 40px;text-align:center;border-top:1px solid #e5e7eb;">
            <p style="margin:0;color:#9ca3af;font-size:12px;">You are receiving this email because you subscribed to our list.<br><a href="{{unsubscribe_url}}" style="color:#6b7280;text-decoration:underline;">Unsubscribe</a></p>
          </td></tr>
        </table>
      </td></tr>
    </table>`,
  },
];

// ─── Merge tag blocks use GrapesJS BlockManager (same drag-drop as Link block) ─

const SIDE_PANEL_MIN_WIDTH = 160;
const SIDE_PANEL_MAX_WIDTH = 480;
const SIDE_PANEL_DEFAULT_WIDTH = 200;

function clampSidePanelWidth(width) {
  return Math.min(SIDE_PANEL_MAX_WIDTH, Math.max(SIDE_PANEL_MIN_WIDTH, width));
}

function readStoredPanelWidth(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return SIDE_PANEL_DEFAULT_WIDTH;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampSidePanelWidth(parsed) : SIDE_PANEL_DEFAULT_WIDTH;
  } catch {
    return SIDE_PANEL_DEFAULT_WIDTH;
  }
}

// ─── GrapesJS Editor Component ───────────────────────────────────────────────
function EmailEditor({
  initialHtml,
  initialJson,
  onSave,
  onSaveTemplate,
  saveLabel = 'Save Design',
  workspaceId,
  onBack,
  backLabel = '← Back',
  toolbarTitle,
  backDisabled = false,
}) {
  const containerRef = useRef(null);
  const editorRef    = useRef(null);
  const panelWidthsRef = useRef({ left: SIDE_PANEL_DEFAULT_WIDTH, right: SIDE_PANEL_DEFAULT_WIDTH });
  const resizeSessionRef = useRef(null);
  const [leftPanelOpen, setLeftPanelOpen] = useState(true);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [leftPanelWidth, setLeftPanelWidth] = useState(() => readStoredPanelWidth('gjs-left-panel-width'));
  const [rightPanelWidth, setRightPanelWidth] = useState(() => readStoredPanelWidth('gjs-right-panel-width'));
  const [resizingPanel, setResizingPanel] = useState(null);

  panelWidthsRef.current = { left: leftPanelWidth, right: rightPanelWidth };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return undefined;
    const timer = setTimeout(() => {
      editor.refresh?.();
      window.dispatchEvent(new Event('resize'));
    }, resizingPanel ? 0 : 280);
    return () => clearTimeout(timer);
  }, [leftPanelOpen, rightPanelOpen, leftPanelWidth, rightPanelWidth, resizingPanel]);

  const startPanelResize = (side, event) => {
    event.preventDefault();
    resizeSessionRef.current = {
      side,
      startX: event.clientX,
      startWidth: side === 'left' ? leftPanelWidth : rightPanelWidth,
    };
    setResizingPanel(side);
  };

  useEffect(() => {
    if (!resizingPanel) return undefined;

    let rafId = null;
    const onMove = (event) => {
      const session = resizeSessionRef.current;
      if (!session) return;
      const delta = event.clientX - session.startX;
      const nextWidth = clampSidePanelWidth(
        session.side === 'left'
          ? session.startWidth + delta
          : session.startWidth - delta,
      );
      if (session.side === 'left') {
        setLeftPanelWidth(nextWidth);
      } else {
        setRightPanelWidth(nextWidth);
      }
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
    };

    const onUp = () => {
      const session = resizeSessionRef.current;
      if (session?.side === 'left') {
        localStorage.setItem('gjs-left-panel-width', String(panelWidthsRef.current.left));
      } else if (session?.side === 'right') {
        localStorage.setItem('gjs-right-panel-width', String(panelWidthsRef.current.right));
      }
      resizeSessionRef.current = null;
      setResizingPanel(null);
    };

    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingPanel]);

  useEffect(() => {
    if (!containerRef.current || editorRef.current) return;

    const uploadConfig = workspaceId ? {
      assetManager: {
        autoAdd: 1,
        multiUpload: true,
        uploadText: 'Drop images here or click to upload to your gallery',
        uploadFile: (ev) => {
          const files = ev.dataTransfer ? ev.dataTransfer.files : ev.target.files;
          if (!files?.length) return;
          const uploads = Array.from(files).map((file) => uploadEmailImageFile(file, workspaceId));
          return Promise.all(uploads)
            .then((assets) => {
              const valid = assets.filter((asset) => asset?.src);
              if (!valid.length) throw new Error('Upload returned no image URLs');
              valid.forEach((asset) => editor.AssetManager.add(asset));
              applyImageToCanvas(editor, valid[0].src);
              return valid;
            })
            .catch((err) => {
              console.error('Image upload failed', err);
              window.alert(err.response?.data?.message || 'Image upload failed. Please try again.');
            });
        },
      },
    } : {};

    let contentReady = false;

    const editor = grapesjs.init({
      container: containerRef.current,
      height: '100%',
      width: 'auto',
      storageManager: false,
      avoidInlineStyle: false,
      canvasCss: 'body { background-color: #ffffff; } table[data-gjs-highlightable] { background-color: #ffffff; }',
      plugins: [gjsNewsletter],
      pluginsOpts: {
        [gjsNewsletter]: {
          block: (id) => {
            if (id === 'image') return { content: IMAGE_BLOCK_CONTENT };
            if (id === 'text') return { content: emTextSlotHtml('Write your email content here.') };
            return {};
          },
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
      styleManager: {
        appendTo: '#gjs-styles-panel',
        sectors: EMAIL_STYLE_MANAGER_SECTORS,
      },
      layerManager: buildEmailLayerManagerConfig(),
      traitManager: { appendTo: '#gjs-traits-panel' },
      ...uploadConfig,
    });

    registerMergeTagBlocks(editor);
    registerEmTextComponents(editor, { isContentReady: () => contentReady });
    registerEmailSectionComponents(editor);
    registerTextLayoutBlocks(editor);
    setupCanvasResize(editor);
    setupCanvasAutoHeight(editor);
    const removeGrapesLayout = setupGrapesEditorLayout(editor);
    const removeDeviceSwitchStabilizer = setupCanvasDeviceSwitchStabilizer(editor);
    const removePixelRulers = setupCanvasPixelRulers(editor);
    const removeCenterAlignGuides = setupCenterAlignGuides(editor);

    editor.DomComponents.addType('image', {
      extend: 'image',
      model: {
        defaults: {
          attributes: { class: 'em-img', alt: '' },
          resizable: EMAIL_IMAGE_RESIZE,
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

    const removeSelectionConfig = setupSelectionConfigToolbar(editor);
    const removeLayerTreeReveal = setupLayerTreeRevealOnSelect(editor);
    const removeLayerPanelEnhancements = setupLayerPanelEnhancements(editor);

    if (hasUsableProjectJson(initialJson)) {
      try { editor.loadProjectData(JSON.parse(initialJson)); } catch {}
    } else if (initialHtml) {
      editor.setComponents(prepareHtmlForEditor(initialHtml));
    }

    contentReady = true;
    scheduleTextSlotMigration(editor);
    injectEmailCanvasStyles(editor);
    requestAnimationFrame(() => finalizeEditorContent(editor));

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
      editor.on('asset:open', () => syncGalleryAssets(editor, workspaceId));
      editor.on('asset:remove', (asset) => {
        const id = asset.get?.('id');
        if (!id) return;
        deleteEmailGalleryAsset(workspaceId, id).catch((err) => {
          console.error('Failed to delete gallery image', err);
        });
      });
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
      editor.onReady(() => {
        scanExistingImages();
        syncGalleryAssets(editor, workspaceId);
      });

      const scanTimer = setTimeout(scanExistingImages, 500);

      editorRef.current = editor;
      return () => {
        clearTimeout(scanTimer);
        removeGrapesLayout();
        removeDeviceSwitchStabilizer();
        removePixelRulers();
        removeCenterAlignGuides();
        removeSelectionConfig();
        removeLayerTreeReveal();
        removeLayerPanelEnhancements();
        if (editorRef.current) {
          editorRef.current.destroy();
          editorRef.current = null;
        }
      };
    }

    editorRef.current = editor;
    return () => {
      removeGrapesLayout();
      removeDeviceSwitchStabilizer();
      removePixelRulers();
      removeCenterAlignGuides();
      removeSelectionConfig();
      removeLayerTreeReveal();
      removeLayerPanelEnhancements();
      if (editorRef.current) {
        editorRef.current.destroy();
        editorRef.current = null;
      }
    };
  }, [workspaceId, initialHtml, initialJson]);

  const buildHtmlFromEditor = () => {
    const e = editorRef.current;
    const css = EMAIL_BASE_CSS.trim() + e.getCss({ onlyMatched: false });
    const body = normalizeEmailImages(
      stripMergeTagWrappers(
        ensureUnsubscribeLinksInHtml(
          ensureUnsubscribeFooterInHtml(stripDocumentWrapper(e.getHtml())),
        ),
      ),
    );
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body>${body}</body></html>`;
  };

  const handleSave = () => {
    if (!editorRef.current) return;
    onSave({ html: buildHtmlFromEditor(), json: JSON.stringify(editorRef.current.getProjectData()) });
  };

  const appendUnsubscribeFooter = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.getHtml();
    if (html.includes('{{unsubscribe_url}}')) return;
    editorRef.current.addComponents(UNSUBSCRIBE_FOOTER_BLOCK);
    requestAnimationFrame(() => normalizeUnsubscribeFooters(editorRef.current));
  };

  const selectPageBackground = () => {
    const editor = editorRef.current;
    if (!editor) return;
    normalizeEmailWrapTables(editor);
    const wrap = findPageBackgroundTable(editor);
    if (!wrap) {
      window.alert('No page background layer found.');
      return;
    }
    setRightPanelOpen(true);
    editor.select(wrap);
    wrap.view?.el?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
  };

  const handleExpandAllLayers = () => setAllLayersOpen(editorRef.current, true);
  const handleCollapseAllLayers = () => setAllLayersOpen(editorRef.current, false);


  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Editor toolbar */}
      <div className="gjs-toolbar-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {onBack && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={onBack}
              disabled={backDisabled}
            >
              {backLabel}
            </button>
          )}
          {toolbarTitle && (
            <span style={{ color: 'var(--text-muted)', fontSize: 14, marginRight: 4 }}>
              {toolbarTitle}
            </span>
          )}
          <button type="button" className="gjs-merge-btn" onClick={appendUnsubscribeFooter} title="Add footer with {{unsubscribe_url}}">
            + Unsubscribe footer
          </button>
          <button
            type="button"
            className="gjs-merge-btn"
            onClick={selectPageBackground}
            title="Select page background and edit color in Styles panel"
          >
            Page background
          </button>
          {workspaceId && (
            <button
              type="button"
              className="gjs-merge-btn gjs-gallery-btn"
              onClick={() => openImageGallery(editorRef.current, workspaceId)}
              title="Open image gallery"
            >
              Image Gallery
            </button>
          )}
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
      <div className={`gjs-editor-layout${resizingPanel ? ' gjs-editor-layout--resizing' : ''}`}>
        {!leftPanelOpen && (
          <div className="gjs-side-panel-rail">
            <button
              type="button"
              className="gjs-side-panel-rail__btn"
              onClick={() => setLeftPanelOpen(true)}
              title="Show blocks"
              aria-label="Show blocks panel"
            >
              <FiGrid size={16} />
              <span>Blocks</span>
            </button>
          </div>
        )}

        {/* Blocks sidebar */}
        <div
          className={`gjs-side-panel-wrap gjs-side-panel-wrap--left${leftPanelOpen ? '' : ' gjs-side-panel-wrap--collapsed'}`}
          style={leftPanelOpen ? { width: leftPanelWidth } : undefined}
        >
          <div className="gjs-side-panel">
            <div className="gjs-side-panel__head">
              <div className="gjs-side-panel__title">Blocks</div>
              <button
                type="button"
                className="gjs-side-panel__toggle"
                onClick={() => setLeftPanelOpen(false)}
                title="Hide blocks"
                aria-label="Hide blocks panel"
              >
                <FiChevronLeft size={16} />
              </button>
            </div>
            <div id="gjs-blocks-panel" style={{ overflow: 'auto', flex: 1 }} />
          </div>
          {leftPanelOpen && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize blocks panel"
              className="gjs-panel-resizer gjs-panel-resizer--left"
              onMouseDown={(event) => startPanelResize('left', event)}
            />
          )}
        </div>

        {/* Canvas + pixel rulers (host must not clip overflow) */}
        <div id="gjs-canvas-ruler-host" className="gjs-canvas-ruler-host">
          <div ref={containerRef} className="gjs-canvas-mount" />
        </div>

        {/* Right panels */}
        <div
          className={`gjs-side-panel-wrap gjs-side-panel-wrap--right${rightPanelOpen ? '' : ' gjs-side-panel-wrap--collapsed'}`}
          style={rightPanelOpen ? { width: rightPanelWidth } : undefined}
        >
          {rightPanelOpen && (
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize layers panel"
              className="gjs-panel-resizer gjs-panel-resizer--right"
              onMouseDown={(event) => startPanelResize('right', event)}
            />
          )}
          <div className="gjs-side-panel gjs-side-panel--right">
            <div className="gjs-side-panel__head">
              <div className="gjs-side-panel__title">Layers &amp; Styles</div>
              <button
                type="button"
                className="gjs-side-panel__toggle"
                onClick={() => setRightPanelOpen(false)}
                title="Hide layers and styles"
                aria-label="Hide layers and styles panel"
              >
                <FiChevronRight size={16} />
              </button>
            </div>
            <div className="gjs-layers-section">
              <div className="gjs-layers-section__head">
                <div className="gjs-side-panel__subtitle gjs-layers-section__title">Layers</div>
                <div className="gjs-layers-toolbar">
                  <button
                    type="button"
                    className="gjs-layers-toolbar__btn"
                    onClick={handleExpandAllLayers}
                    title="Expand all layers"
                  >
                    Expand all
                  </button>
                  <button
                    type="button"
                    className="gjs-layers-toolbar__btn"
                    onClick={handleCollapseAllLayers}
                    title="Collapse all layers"
                  >
                    Collapse all
                  </button>
                </div>
              </div>
              <div id="gjs-layers-panel" className="gjs-layers-panel" />
            </div>
            <div className="gjs-side-panel__subtitle">Styles</div>
            <div id="gjs-styles-panel" style={{ overflow: 'auto', flex: 1 }} />
            <div id="gjs-traits-panel" />
          </div>
        </div>

        {!rightPanelOpen && (
          <div className="gjs-side-panel-rail gjs-side-panel-rail--right">
            <button
              type="button"
              className="gjs-side-panel-rail__btn"
              onClick={() => setRightPanelOpen(true)}
              title="Show layers and styles"
              aria-label="Show layers and styles panel"
            >
              <FiLayers size={16} />
              <span>Layers</span>
            </button>
          </div>
        )}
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
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <EmailEditor
            initialHtml={savedHtml || selectedTemplateHtml}
            initialJson={savedJson || selectedTemplateJson || null}
            onSave={handleDesignSave}
            onSaveTemplate={handleSaveTemplate}
            workspaceId={workspaceId}
            onBack={() => setEditorMode(false)}
            backLabel="← Back"
            toolbarTitle={details.name}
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
            <input className="luxury-modal-input" value={details.subject} onChange={e => setDetails({ ...details, subject: e.target.value })} placeholder="Use {{name}} or {{email}} for personalisation" readOnly={isSent} />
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
