import React from 'react';
import { Space } from '@arco-design/web-react';
import { useFocusIdx, useBlock } from 'easy-email-editor';
import { BasicType, AdvancedType } from 'easy-email-core';
import {
  AttributesPanelWrapper,
  SwitchField,
  SelectField,
  TextField,
  InputWithUnitField,
} from 'easy-email-extensions';
import { MOBILE_ALIGN_OPTIONS, MOBILE_SUPPORTED_TYPES } from './mobileStyles';

const TEXT_TYPES = new Set([BasicType.TEXT, AdvancedType.TEXT]);
const IMAGE_TYPES = new Set([BasicType.IMAGE, AdvancedType.IMAGE]);
const BUTTON_TYPES = new Set([BasicType.BUTTON, AdvancedType.BUTTON]);
const PADDING_TYPES = new Set([
  BasicType.TEXT,
  AdvancedType.TEXT,
  BasicType.IMAGE,
  AdvancedType.IMAGE,
  BasicType.BUTTON,
  AdvancedType.BUTTON,
  BasicType.SECTION,
  AdvancedType.SECTION,
  BasicType.COLUMN,
  AdvancedType.COLUMN,
  BasicType.HERO,
  AdvancedType.HERO,
  BasicType.DIVIDER,
  AdvancedType.DIVIDER,
  BasicType.SPACER,
  AdvancedType.SPACER,
]);

const mobileBooleanAdapter = {
  format: (val) => val === 'true' || val === true,
  parse: (val) => (val ? 'true' : undefined),
};

export default function MobileSettingsPanel() {
  const { focusIdx } = useFocusIdx();
  const { focusBlock } = useBlock();
  const type = focusBlock?.type;

  if (!type || !MOBILE_SUPPORTED_TYPES.has(type)) return null;

  const base = `${focusIdx}.attributes`;

  return (
    <AttributesPanelWrapper style={{ padding: '0 16px 16px', borderTop: '1px solid rgba(0,0,0,0.08)' }}>
      <div style={{ margin: '12px 0 8px', fontSize: 13, fontWeight: 600, color: 'var(--color-text-1)' }}>
        Mobile
      </div>
      <Space direction="vertical" size="mini" style={{ width: '100%' }}>
        <SwitchField
          label="Hide on mobile"
          name={`${base}.mobile-hide`}
          config={mobileBooleanAdapter}
        />

        {PADDING_TYPES.has(type) && (
          <TextField
            label="Padding (mobile)"
            name={`${base}.mobile-padding`}
            placeholder="e.g. 10px 15px"
          />
        )}

        {TEXT_TYPES.has(type) && (
          <>
            <InputWithUnitField
              label="Font size (mobile)"
              name={`${base}.mobile-font-size`}
              unitOptions="px"
            />
            <TextField
              label="Line height (mobile)"
              name={`${base}.mobile-line-height`}
              placeholder="e.g. 1.5 or 150%"
            />
            <SelectField
              label="Align (mobile)"
              name={`${base}.mobile-align`}
              options={MOBILE_ALIGN_OPTIONS}
            />
          </>
        )}

        {IMAGE_TYPES.has(type) && (
          <>
            <SwitchField
              label="Full width on mobile"
              name={`${base}.mobile-fluid`}
              config={mobileBooleanAdapter}
            />
            <InputWithUnitField
              label="Width (mobile)"
              name={`${base}.mobile-width`}
              unitOptions="percent"
            />
            <SelectField
              label="Align (mobile)"
              name={`${base}.mobile-align`}
              options={MOBILE_ALIGN_OPTIONS}
            />
          </>
        )}

        {BUTTON_TYPES.has(type) && (
          <>
            <InputWithUnitField
              label="Font size (mobile)"
              name={`${base}.mobile-font-size`}
              unitOptions="px"
            />
            <InputWithUnitField
              label="Width (mobile)"
              name={`${base}.mobile-width`}
              unitOptions="percent"
            />
            <TextField
              label="Inner padding (mobile)"
              name={`${base}.mobile-inner-padding`}
              placeholder="e.g. 12px 24px"
            />
            <SelectField
              label="Align (mobile)"
              name={`${base}.mobile-align`}
              options={MOBILE_ALIGN_OPTIONS}
            />
          </>
        )}
      </Space>
      <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--color-text-3)', lineHeight: 1.4 }}>
        Uses the page mobile breakpoint (Page settings). Preview in the mobile tab to check.
      </p>
    </AttributesPanelWrapper>
  );
}
