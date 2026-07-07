import React from 'react';
import { Select } from '@arco-design/web-react';
import { MERGE_TAGS } from './mergeTags';

const MERGE_TAG_SELECT_OPTIONS = Object.entries(MERGE_TAGS).map(([key, tag]) => ({
  label: tag.name,
  value: tag.value,
  extra: tag.value,
}));

function handleTagPick(event, onChange, value) {
  event.preventDefault();
  onChange(value);
}

function MergeTagPickerList({ onChange }) {
  return (
    <div className="merge-tag-picker" role="listbox" aria-label="Merge tags">
      {Object.entries(MERGE_TAGS).map(([key, tag]) => (
        <button
          key={key}
          type="button"
          className="merge-tag-picker__item"
          role="option"
          aria-selected={false}
          onMouseDown={(event) => handleTagPick(event, onChange, tag.value)}
          onClick={(event) => handleTagPick(event, onChange, tag.value)}
        >
          <span className="merge-tag-picker__label">{tag.name}</span>
          <code className="merge-tag-picker__value">{tag.value}</code>
        </button>
      ))}
    </div>
  );
}

export function renderMergeTagPicker({ onChange, isSelect, value }) {
  if (isSelect) {
    return (
      <Select
        size="small"
        placeholder="Select merge tag"
        value={value || undefined}
        options={MERGE_TAG_SELECT_OPTIONS}
        onChange={onChange}
        triggerProps={{ autoAlignPopupWidth: false }}
        style={{ minWidth: 220 }}
      />
    );
  }

  return <MergeTagPickerList onChange={onChange} />;
}

export default renderMergeTagPicker;
