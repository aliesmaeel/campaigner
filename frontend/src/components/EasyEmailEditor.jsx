import React, { useMemo, useRef, useState, useCallback, useLayoutEffect, useEffect } from 'react';
import { EmailEditor, EmailEditorProvider } from 'easy-email-editor';
import { StandardLayout } from 'easy-email-extensions';
import 'easy-email-editor/lib/style.css';
import 'easy-email-extensions/lib/style.css';
import '@arco-themes/react-easy-email-theme/css/arco.css';

import {
  resolveInitialEditorData,
  exportEmailFromValues,
  appendUnsubscribeSection,
  insertImageIntoContent,
  contentHasUnsubscribe,
} from '../email-editor/emailExport';
import { EMAIL_EDITOR_CATEGORIES } from '../email-editor/emailEditorCategories';
import { EMAIL_FONT_LIST } from '../email-editor/emailFonts';
import EmailFontLoader from '../email-editor/EmailFontLoader';
import { EMAIL_EDITOR_TOOLBAR } from '../email-editor/emailEditorToolbar';
import { uploadEmailImageBlob } from '../email-editor/emailAssets';
import { MERGE_TAGS, mergeTagGenerate } from '../email-editor/mergeTags';
import { renderMergeTagPicker } from '../email-editor/mergeTagPicker';
import { SOCIAL_ICONS } from '../email-editor/socialDefaults';
import '../email-editor/mobileAttributePanels';
import { syncEmailStyles } from '../email-editor/emailStyles';
import { enhancePreviewHtml } from '../email-editor/previewStyles';
import MobilePreviewActivator from '../email-editor/MobilePreviewActivator';
import EmailEditorPanelResizer from '../email-editor/EmailEditorPanelResizer';
import ImageGalleryModal from './ImageGalleryModal';
import ImportHtmlModal from './ImportHtmlModal';

function EmailStylesSync({ formApi }) {
  const syncingRef = useRef(false);

  useEffect(() => {
    if (!formApi) return undefined;

    const runSync = (content) => {
      if (!content || syncingRef.current) return;
      const { content: synced, changed } = syncEmailStyles(content);
      if (!changed) return;
      syncingRef.current = true;
      formApi.change('content', synced);
      queueMicrotask(() => {
        syncingRef.current = false;
      });
    };

    runSync(formApi.getState().values?.content);

    return formApi.subscribe(
      (state) => runSync(state.values?.content),
      { values: true },
    );
  }, [formApi]);

  return null;
}

export default function EasyEmailEditor({
  initialHtml,
  initialJson,
  subject: initialSubject = '',
  subTitle: initialSubTitle = '',
  onSave,
  onSaveTemplate,
  saveLabel = 'Save Design',
  workspaceId,
  onBack,
  backLabel = '← Back',
  toolbarTitle,
  backDisabled = false,
  onImportDesign,
  onDownload,
  downloadingPdf = false,
  readOnly = false,
}) {
  const formApiRef = useRef(null);
  const frameRef = useRef(null);
  const [frameHeight, setFrameHeight] = useState(0);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const { data: initialData, legacyMode } = useMemo(
    () => {
      const resolved = resolveInitialEditorData({
        html: initialHtml,
        json: initialJson,
        subject: initialSubject,
        subTitle: initialSubTitle,
      });
      const { content } = syncEmailStyles(resolved.data.content);
      return {
        ...resolved,
        data: { ...resolved.data, content },
      };
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return undefined;

    const measure = () => {
      const next = Math.floor(el.getBoundingClientRect().height);
      if (next > 0) {
        setFrameHeight((prev) => (prev === next ? prev : next));
      }
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [legacyMode]);

  const handleUploadImage = useCallback(async (blob) => {
    if (!workspaceId) throw new Error('No workspace');
    return uploadEmailImageBlob(blob, workspaceId);
  }, [workspaceId]);

  const onBeforePreview = useCallback((html) => {
    const form = formApiRef.current;
    const content = form?.getState?.()?.values?.content;
    return enhancePreviewHtml(html, content);
  }, []);

  const collectExport = () => {
    const form = formApiRef.current;
    if (!form) return null;
    const values = form.getState().values;
    return exportEmailFromValues({
      ...values,
      subject: values.subject || initialSubject || '',
    });
  };

  const handleSave = () => {
    const exported = collectExport();
    if (!exported) return;
    onSave(exported);
  };

  const handleDownload = (format) => {
    const exported = collectExport();
    if (!exported || !onDownload) return;
    onDownload(format, exported);
  };

  const handleSaveTemplate = () => {
    const exported = collectExport();
    if (!exported || !onSaveTemplate) return;
    onSaveTemplate(exported);
  };

  const appendUnsubscribeFooter = () => {
    const form = formApiRef.current;
    if (!form) return;
    const values = form.getState().values;
    if (contentHasUnsubscribe(values)) return;
    form.change('content', appendUnsubscribeSection(values.content));
  };

  const handleGallerySelect = (src) => {
    const form = formApiRef.current;
    if (!form) return;
    const values = form.getState().values;
    form.change('content', insertImageIntoContent(values.content, src));
    setGalleryOpen(false);
  };

  return (
    <div className="easy-email-shell">
      {legacyMode && (
        <div className="email-editor-legacy-banner">
          This design was created in the previous editor. Block editing starts fresh — save when you are done to store the new format.
        </div>
      )}

      <div className="email-editor-toolbar">
        <div className="email-editor-toolbar__left">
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
            <span className="email-editor-toolbar__title">{toolbarTitle}</span>
          )}
          {!readOnly && (
          <button
            type="button"
            className="email-editor-toolbar__action"
            onClick={appendUnsubscribeFooter}
            title="Add footer with {{unsubscribe_url}}"
          >
            + Unsubscribe footer
          </button>
          )}
          {workspaceId && !readOnly && (
            <button
              type="button"
              className="email-editor-toolbar__action"
              onClick={() => setGalleryOpen(true)}
              title="Open image gallery"
            >
              Image Gallery
            </button>
          )}
          {onImportDesign && !readOnly && (
            <button
              type="button"
              className="email-editor-toolbar__action"
              onClick={() => setImportOpen(true)}
              title="Import HTML or MJML"
            >
              Import HTML
            </button>
          )}
          {onDownload && (
            <>
              <button
                type="button"
                className="email-editor-toolbar__action"
                onClick={() => handleDownload('html')}
                title="Download the current design as an .html file"
              >
                ⬇ HTML
              </button>
              <button
                type="button"
                className="email-editor-toolbar__action"
                onClick={() => handleDownload('pdf')}
                disabled={downloadingPdf}
                title="Download the current design as a PDF"
              >
                {downloadingPdf ? 'Generating PDF…' : '⬇ PDF'}
              </button>
            </>
          )}
        </div>
        <div className="email-editor-toolbar__right">
          {!readOnly && onSaveTemplate && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              title="Save this design as a reusable template"
              onClick={handleSaveTemplate}
            >
              Save as Template
            </button>
          )}
          {!readOnly && onSave && (
          <button type="button" className="btn btn--primary btn--sm" onClick={handleSave}>
            {saveLabel}
          </button>
          )}
        </div>
      </div>

      <div className="easy-email-editor-frame" ref={frameRef}>
        {frameHeight > 0 && (
        <EmailEditorProvider
          data={initialData}
          height={`${frameHeight}px`}
          onUploadImage={workspaceId ? handleUploadImage : undefined}
          onBeforePreview={onBeforePreview}
          mergeTags={MERGE_TAGS}
          mergeTagGenerate={mergeTagGenerate}
          renderMergeTagContent={renderMergeTagPicker}
          socialIcons={SOCIAL_ICONS}
          fontList={EMAIL_FONT_LIST}
          enabledMergeTagsBadge
          toolbar={EMAIL_EDITOR_TOOLBAR}
          dashed={false}
          autoComplete
        >
          {(formState, formApi) => {
            formApiRef.current = formApi;
            return (
              <>
                <EmailStylesSync formApi={formApi} />
                <EmailFontLoader />
                <MobilePreviewActivator />
                <EmailEditorPanelResizer containerRef={frameRef} />
                <StandardLayout
                  categories={EMAIL_EDITOR_CATEGORIES}
                  showSourceCode
                  showBlockLayer
                  compact
                >
                  <EmailEditor />
                </StandardLayout>
              </>
            );
          }}
        </EmailEditorProvider>
        )}
      </div>

      {galleryOpen && workspaceId && (
        <ImageGalleryModal
          workspaceId={workspaceId}
          onClose={() => setGalleryOpen(false)}
          onSelect={handleGallerySelect}
        />
      )}

      {onImportDesign && (
        <ImportHtmlModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          subject={initialSubject}
          subTitle={initialSubTitle}
          onImport={(template) => {
            setImportOpen(false);
            onImportDesign(template);
          }}
        />
      )}
    </div>
  );
}
