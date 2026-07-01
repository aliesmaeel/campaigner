import React from 'react';
import { FaPaintBrush } from 'react-icons/fa';

export default function SavedTemplatePreview({ html }) {
  if (!html?.trim()) {
    return (
      <div className="template-card__preview template-card__preview--placeholder" aria-hidden>
        <FaPaintBrush />
      </div>
    );
  }

  return (
    <div className="template-card__preview template-card__preview--html">
      <iframe srcDoc={html} title="Email template preview" tabIndex={-1} />
    </div>
  );
}
