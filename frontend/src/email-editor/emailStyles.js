import { syncEmailFonts } from './emailFonts';
import { syncImageFitStyles } from './imageFit';
import { syncMobileStyles } from './mobileStyles';

export function syncEmailStyles(content) {
  if (!content) return { content, changed: false };

  let next = content;
  let changed = false;

  const imageResult = syncImageFitStyles(next);
  next = imageResult.content;
  changed = imageResult.changed || changed;

  const mobileResult = syncMobileStyles(next);
  next = mobileResult.content;
  changed = mobileResult.changed || changed;

  const fontResult = syncEmailFonts(next);
  next = fontResult.content;
  changed = fontResult.changed || changed;

  return { content: next, changed };
}
