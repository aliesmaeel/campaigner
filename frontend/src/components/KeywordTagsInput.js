import React, { useState } from 'react';
import { FaTimes } from 'react-icons/fa';

export function parseKeywords(value = '') {
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function joinKeywords(tags = []) {
  return tags.join(', ');
}

function KeywordTagsInput({ value = '', onChange, placeholder = 'Add keyword and press Enter', disabled = false }) {
  const tags = parseKeywords(value);
  const [draft, setDraft] = useState('');

  const updateTags = (nextTags) => {
    onChange(joinKeywords(nextTags));
  };

  const addTag = (raw) => {
    const next = raw.trim();
    if (!next) return;
    const exists = tags.some((tag) => tag.toLowerCase() === next.toLowerCase());
    if (exists) {
      setDraft('');
      return;
    }
    updateTags([...tags, next]);
    setDraft('');
  };

  const removeTag = (index) => {
    updateTags(tags.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      addTag(draft);
      return;
    }
    if (e.key === 'Backspace' && draft === '' && tags.length > 0) {
      removeTag(tags.length - 1);
    }
  };

  const handleBlur = () => {
    if (draft.trim()) addTag(draft);
  };

  return (
    <div className={`keyword-tags-input${disabled ? ' keyword-tags-input--disabled' : ''}`}>
      {tags.map((tag, index) => (
        <span key={`${tag}-${index}`} className="keyword-tags-input__tag">
          {tag}
          <button
            type="button"
            className="keyword-tags-input__remove"
            onClick={() => removeTag(index)}
            disabled={disabled}
            aria-label={`Remove ${tag}`}
          >
            <FaTimes />
          </button>
        </span>
      ))}
      <input
        type="text"
        className="keyword-tags-input__field"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
        placeholder={tags.length === 0 ? placeholder : 'Add another…'}
        disabled={disabled}
      />
    </div>
  );
}

export default KeywordTagsInput;
