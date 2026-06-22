import React from 'react';
import { useFocusIdx } from 'easy-email-editor';
import { BasicType, AdvancedType } from 'easy-email-core';
import {
  AttributesPanelWrapper,
  BlockAttributeConfigurationManager,
  SelectField,
} from 'easy-email-extensions';
import { IMAGE_FIT_OPTIONS } from './imageFit';

let registered = false;

export function registerImageAttributePanel() {
  if (registered) return;

  const DefaultImagePanel = BlockAttributeConfigurationManager.get(AdvancedType.IMAGE);
  if (!DefaultImagePanel) return;

  function ImageAttributePanelWithFit() {
    const { focusIdx } = useFocusIdx();

    return (
      <>
        <DefaultImagePanel />
        <AttributesPanelWrapper style={{ padding: '0 16px 16px' }}>
          <SelectField
            label="Image fit"
            name={`${focusIdx}.attributes.object-fit`}
            options={IMAGE_FIT_OPTIONS}
            helpText="Cover and Contain work best when height is set under Dimension."
          />
        </AttributesPanelWrapper>
      </>
    );
  }

  BlockAttributeConfigurationManager.add({
    [BasicType.IMAGE]: ImageAttributePanelWithFit,
    [AdvancedType.IMAGE]: ImageAttributePanelWithFit,
  });

  registered = true;
}

registerImageAttributePanel();

export default registerImageAttributePanel;
