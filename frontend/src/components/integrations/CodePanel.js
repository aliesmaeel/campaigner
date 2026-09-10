import React from 'react';
import { FaCopy } from 'react-icons/fa';

/**
 * Dark code panel with a header bar (file name, language, optional controls,
 * Copy), line numbers, and pre-tokenised lines so the values that belong to
 * the user can be highlighted.
 *
 * `lines` is an array of React nodes — one per line — built with the helpers
 * below so callers never hand-write markup.
 */
export default function CodePanel({ file, lang, lines, copyText, onCopy, controls }) {
  return (
    <div className="icode">
      <div className="icode__bar">
        <span className="icode__file">{file}</span>
        {lang && <span className="icode__lang">{lang}</span>}
        <span className="icode__spacer" />
        {controls}
        {copyText != null && (
          <button type="button" className="icode__btn" onClick={() => onCopy(copyText)}>
            <FaCopy /> Copy
          </button>
        )}
      </div>
      <pre className="icode__pre">
        {lines.map((content, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <span className="icode__l" key={i}>{content}</span>
        ))}
      </pre>
    </div>
  );
}

export const str = (text) => <span className="s">{text}</span>;
export const key = (text) => <span className="k">{text}</span>;
export const comment = (text) => <span className="c">{text}</span>;
/** A value that belongs to the user (their key, their URL). `warn` = still a placeholder. */
export const token = (text, warn = false) => (
  <span className={`tok${warn ? ' tok--warn' : ''}`}>{text}</span>
);
