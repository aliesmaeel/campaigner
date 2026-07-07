import React, { useMemo, useState } from 'react';
import { Collapse, Grid, Space } from '@arco-design/web-react';
import { useFocusIdx, useBlock, useEditorProps } from 'easy-email-editor';
import { BasicType, AdvancedType } from 'easy-email-core';
import {
  Align,
  AttributesPanelWrapper,
  BlockAttributeConfigurationManager,
  ClassName,
  Color,
  ColorPickerField,
  ContainerBackgroundColor,
  EditGridTabField,
  FontFamily,
  FontSize,
  FontStyle,
  FontWeight,
  ImageUploaderField,
  InputWithUnitField,
  LineHeight,
  Padding,
  RadioGroupField,
  TextDecoration,
  TextField,
} from 'easy-email-extensions';

const { Item: CollapseItem } = Collapse;

const MODE_OPTIONS = [
  { value: 'vertical', label: 'vertical' },
  { value: 'horizontal', label: 'horizontal' },
];

let registered = false;

function SocialElementWithBackground({ index }) {
  const { focusIdx } = useFocusIdx();
  const { onUploadImage, socialIcons } = useEditorProps();
  const base = `${focusIdx}.data.value.elements.[${index}]`;

  const autoCompleteOptions = useMemo(() => {
    if (!socialIcons) return undefined;
    return socialIcons.map((icon) => ({
      label: icon.content,
      value: icon.image,
    }));
  }, [socialIcons]);

  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <ImageUploaderField
        label="Image"
        autoCompleteOptions={autoCompleteOptions}
        labelHidden
        name={`${base}.src`}
        uploadHandler={onUploadImage}
      />
      <ColorPickerField
        label="Background color"
        name={`${base}.background-color`}
      />
      <Grid.Row>
        <Grid.Col span={11}>
          <TextField
            label="Content"
            name={`${base}.content`}
            quickchange
          />
        </Grid.Col>
        <Grid.Col offset={1} span={11}>
          <TextField
            label="Link"
            name={`${base}.href`}
          />
        </Grid.Col>
      </Grid.Row>
    </Space>
  );
}

function SocialAttributePanel() {
  const { focusIdx } = useFocusIdx();
  const { focusBlock } = useBlock();
  const [activeKeys, setActiveKeys] = useState(['0', '1', '2', '3', '4']);
  const value = focusBlock?.data?.value;
  if (!value) return null;

  return (
    <AttributesPanelWrapper style={{ padding: 0 }}>
      <Collapse activeKey={activeKeys} onChange={setActiveKeys}>
        <CollapseItem name="1" header="Setting">
          <Space direction="vertical" style={{ width: '100%' }}>
            <RadioGroupField
              label="Mode"
              name={`${focusIdx}.attributes.mode`}
              options={MODE_OPTIONS}
            />
            <Align />
          </Space>
        </CollapseItem>

        <CollapseItem name="3" header="Typography">
          <Space direction="vertical" style={{ width: '100%' }}>
            <Grid.Row>
              <Grid.Col span={11}><FontFamily /></Grid.Col>
              <Grid.Col offset={1} span={11}><FontSize /></Grid.Col>
            </Grid.Row>
            <Grid.Row>
              <Grid.Col span={11}><FontWeight /></Grid.Col>
              <Grid.Col offset={1} span={11}><LineHeight /></Grid.Col>
            </Grid.Row>
            <Grid.Row>
              <Grid.Col span={11}><Color /></Grid.Col>
              <Grid.Col offset={1} span={11}>
                <ContainerBackgroundColor title="Background color" />
              </Grid.Col>
            </Grid.Row>
            <Grid.Row>
              <Grid.Col span={11}><TextDecoration /></Grid.Col>
              <Grid.Col offset={1} span={11}><FontStyle /></Grid.Col>
            </Grid.Row>
          </Space>
        </CollapseItem>

        <CollapseItem name="2" header="Social item" contentStyle={{ padding: 10 }}>
          <EditGridTabField
            tabPosition="top"
            name={`${focusIdx}.data.value.elements`}
            label=""
            labelHidden
            renderItem={(item, index) => (
              <SocialElementWithBackground item={item} index={index} />
            )}
          />
        </CollapseItem>

        <CollapseItem name="0" header="Dimension">
          <Space direction="vertical" size="large" style={{ width: '100%' }}>
            <Grid.Row>
              <Grid.Col span={11}>
                <InputWithUnitField
                  label="Icon width"
                  name={`${focusIdx}.attributes['icon-size']`}
                />
              </Grid.Col>
              <Grid.Col offset={1} span={11}>
                <TextField
                  label="Border radius"
                  name={`${focusIdx}.attributes['border-radius']`}
                />
              </Grid.Col>
            </Grid.Row>
            <Padding />
            <Padding attributeName="inner-padding" title="Icon padding" />
            <Padding attributeName="text-padding" title="Text padding" />
          </Space>
        </CollapseItem>

        <CollapseItem name="4" header="Extra">
          <Grid.Col span={24}>
            <ClassName />
          </Grid.Col>
        </CollapseItem>
      </Collapse>
    </AttributesPanelWrapper>
  );
}

export function registerSocialAttributePanel() {
  if (registered) return;

  BlockAttributeConfigurationManager.add({
    [BasicType.SOCIAL]: SocialAttributePanel,
    [AdvancedType.SOCIAL]: SocialAttributePanel,
  });

  registered = true;
}

registerSocialAttributePanel();

export default registerSocialAttributePanel;
