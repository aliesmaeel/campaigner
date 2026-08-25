import React from 'react';
import { useInView } from '../hooks/useInView';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';

export default function Reveal({
  as: Tag = 'div',
  children,
  className = '',
  delay = 0,
  style,
  threshold,
  ...rest
}) {
  const reduced = usePrefersReducedMotion();
  const { ref, inView } = useInView({ threshold });
  const visible = reduced || inView;
  const classes = ['hp-reveal', visible ? 'is-in' : '', className].filter(Boolean).join(' ');

  return (
    <Tag
      ref={ref}
      className={classes}
      style={{
        ...style,
        transitionDelay: reduced ? '0ms' : `${delay}ms`,
      }}
      {...rest}
    >
      {children}
    </Tag>
  );
}
