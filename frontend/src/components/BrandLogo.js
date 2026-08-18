import React from 'react';
import { SITE_NAME } from '../constants/site';

/** SwiftCampaign mark — use in marketing header, dashboard sidebar, etc. */
export default function BrandLogo({ size = 28, className = '', showName = false, nameClassName = '' }) {
  return (
    <>
      <img
        src="/logo-icon.png?v=2"
        alt=""
        width={size}
        height={size}
        className={className}
        style={{ display: 'block', flexShrink: 0 }}
      />
      {showName && <span className={nameClassName}>{SITE_NAME}</span>}
    </>
  );
}
