import React from 'react';
import TextIconToolbarButton from './TextIconToolbarButton';

export function createTextIconToolbarSuffix() {
  return (execCommand) => (
    <>
      <div className="easy-email-extensions-divider" />
      <TextIconToolbarButton onInsert={(html) => execCommand('insertHTML', html)} />
    </>
  );
}

export const EMAIL_EDITOR_TOOLBAR = {
  suffix: createTextIconToolbarSuffix(),
};
