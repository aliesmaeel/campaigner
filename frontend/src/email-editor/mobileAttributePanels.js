import React from 'react';
import { BlockAttributeConfigurationManager } from 'easy-email-extensions';
import { BasicType, AdvancedType } from 'easy-email-core';
import MobileSettingsPanel from './MobileSettingsPanel';
import { MOBILE_SUPPORTED_TYPES } from './mobileStyles';

import './imageAttributePanel';

let registered = false;

function wrapPanelWithMobile(DefaultPanel) {
  function PanelWithMobile() {
    return (
      <>
        <DefaultPanel />
        <MobileSettingsPanel />
      </>
    );
  }
  return PanelWithMobile;
}

export function registerMobileAttributePanels() {
  if (registered) return;

  const updates = {};
  MOBILE_SUPPORTED_TYPES.forEach((blockType) => {
    const DefaultPanel = BlockAttributeConfigurationManager.get(blockType);
    if (DefaultPanel) {
      updates[blockType] = wrapPanelWithMobile(DefaultPanel);
    }
  });

  if (Object.keys(updates).length) {
    BlockAttributeConfigurationManager.add(updates);
  }

  registered = true;
}

registerMobileAttributePanels();

export default registerMobileAttributePanels;
