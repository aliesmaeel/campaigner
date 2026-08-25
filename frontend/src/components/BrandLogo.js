import React from 'react';
import { SITE_NAME } from '../constants/site';

const WORDMARK_SRC = '/logo.png?v=6';
const ICON_SRC = '/logo-icon.png?v=5';
const WORDMARK_RATIO = 973 / 194;

/** SwiftCampaign mark — wordmark on marketing + expanded sidebar; icon when collapsed. */
export default function BrandLogo({
  size = 28,
  className = '',
  showName = false,
  nameClassName = '',
  variant = 'wordmark',
}) {
  const isIcon = variant === 'icon';
  const width = isIcon ? size : Math.round(size * WORDMARK_RATIO);

  return (
    <>
      <img
        src={isIcon ? ICON_SRC : WORDMARK_SRC}
        alt={SITE_NAME}
        width={width}
        height={size}
        className={className}
        style={{ flexShrink: 0, width, height: size, objectFit: 'contain' }}
      />
      {showName && <span className={nameClassName}>{SITE_NAME}</span>}
    </>
  );
}
