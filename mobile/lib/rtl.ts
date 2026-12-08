import { I18nManager } from 'react-native';

// The app runs with I18nManager.forceRTL (see app/_layout.tsx). Under RTL,
// React Native swaps "left"/"right" and "row"/"row-reverse" automatically,
// which is right for layout but wrong where a style means a *physical* side
// tied to the text's own direction (an English formula inside Arabic UI, a
// math input box). These helpers turn "this content is RTL/LTR" into the
// style value that lands on the correct physical side either way.

export const IS_RTL = I18nManager.isRTL;

/** Flex direction that lays items out in the content's reading order. */
export function rowFor(rtlContent: boolean): 'row' | 'row-reverse' {
  return rtlContent === IS_RTL ? 'row' : 'row-reverse';
}

/** textAlign that puts the text on its own starting side (right for
 * Arabic, left for English), regardless of the app's layout direction. */
export function alignFor(rtlContent: boolean): 'left' | 'right' {
  return rtlContent === IS_RTL ? 'left' : 'right';
}

/** Ionicons name for a "go into / next" chevron, mirrored for RTL. */
export const FORWARD_CHEVRON = IS_RTL ? 'chevron-back' : 'chevron-forward';
/** Ionicons name for a "go back" chevron/arrow, mirrored for RTL. */
export const BACK_CHEVRON = IS_RTL ? 'chevron-forward' : 'chevron-back';
