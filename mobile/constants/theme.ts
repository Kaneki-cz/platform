/**
 * Shared design tokens — "Indigo night" (2026-12 redesign).
 *
 * Deep indigo surfaces for night-time studying, a warm coral for every
 * action and selection, lavender reserved for math, gold for points and
 * in-progress badges. Each colour has ONE job, so a student can read a
 * screen from its colours alone. Token names are unchanged from the old
 * cyan theme, so every screen picks the new palette up without edits.
 * All text colours pass WCAG 4.5:1 on every surface below (textFaint is
 * the tightest at ~4.6:1 on surfaceAlt).
 */

export const colors = {
  // Brand
  primary: '#FF7A66', // coral — buttons, links, the selected choice
  primaryDark: '#E8604E', // pressed state
  // Text/icons that sit ON a coral fill (button labels, a selected chip).
  onPrimary: '#2A0F12',
  accent: '#FFC75F', // gold — points, in-progress, "needs attention" badges
  accentDark: '#D9A13A',
  violet: '#B9A8FF', // lavender — math, formulas, secondary highlights
  violetDark: '#8F7CF0',

  // Feedback
  success: '#4ADE80',
  danger: '#FB5A7A', // rose — wrong answers/destructive; always shown with an icon
  dangerSurface: '#3A1530',

  // Text
  text: '#F3F0FF',
  textMuted: '#B3ADD9',
  textFaint: '#9690C6',

  // Surfaces — layered indigo, lightest on top.
  background: '#120F2A',
  surface: '#1D1A3D',
  surfaceAlt: '#26224F',
  border: '#34306A',
} as const;

/** The brand gradient — kept almost flat on purpose (coral into a slightly
 * warmer coral) so primary buttons read as solid coral, not a neon ramp.
 * Still an array so existing <LinearGradient colors={gradientBrand}> calls
 * keep working. */
export const gradientBrand = ['#FF7A66', '#FF8F6B'] as const;

/** App-wide type family — Readex Pro (Google Fonts; replaced Cairo in the
 * 2026-12 redesign — same full Arabic + Latin coverage, rounder and more
 * modern). Historical notes below refer to Cairo, loaded in app/_layout.tsx
 * via @expo-google-fonts/cairo before anything renders. Chosen over the
 * platform default (Roboto/San Francisco) specifically because it has full,
 * matching Arabic *and* Latin glyph sets drawn in the same geometric voice —
 * a lot of this app's own screens mix the two in one sentence (an Arabic
 * question with an inline English/Latin formula), and Cairo is designed for
 * exactly that so neither script looks like an afterthought next to the
 * other. app/_layout.tsx also best-effort sets these as the default
 * fontFamily for every <Text>/<TextInput> app-wide; MathText.tsx (all
 * question/answer prose) and a few hand-styled screens set it explicitly
 * too so the most-read surfaces pick it up even where that global default
 * doesn't apply. */
export const fonts = {
  regular: 'ReadexPro_400Regular',
  medium: 'ReadexPro_500Medium',
  semiBold: 'ReadexPro_600SemiBold',
  bold: 'ReadexPro_700Bold',
  // Any run of English letters/digits (a formula, a unit, a plain English
  // word sitting inside an Arabic sentence) renders in this instead of
  // Cairo — see MathText.tsx's splitLatinRuns. STIX Two Text (Google
  // Fonts) rather than the literal "Times New Roman" font file: it's a
  // real font file Expo can bundle and load identically on iOS *and*
  // Android (a literal "Times New Roman" name is only a real system font
  // on iOS — Android has no bundled equivalent and would silently fall
  // back to Roboto). STIX Two Text specifically was chosen over the
  // previous Tinos pick after the user asked for a clearer serif — it's
  // the serif face the STIX project designed for scientific/math
  // typesetting, so its capital "I" reads with unambiguous top/bottom
  // serif bars and its digits/variables read cleanly at small sizes,
  // which matters a lot for a physics app.
  serif: 'STIXTwoText_400Regular',
  serifBold: 'STIXTwoText_700Bold',
  // Real italic font files (loaded in app/_layout.tsx alongside the two
  // above) — used for a math variable/Greek letter (see MathText.tsx's
  // splitItalicRuns), which textbook convention sets in italic. These
  // replace an earlier version that faked italic with RN's own
  // `fontStyle: 'italic'` on the upright serifBold face: without a real
  // italic glyph design to switch to, Android synthesizes italic by
  // skewing the upright glyph's outline, which visibly mangled thick
  // vertical strokes — a capital "I" in particular came out looking like
  // a thin diagonal stroke, not a serif "I" at all, and noticeably
  // lighter than the rest of the bold equation around it. A real italic
  // font file has its own hand-designed bold-weight glyph shapes, so this
  // fixes both complaints (wrong shape, looks-less-bold) at once, with no
  // synthetic transform involved.
  serifItalic: 'STIXTwoText_400Regular_Italic',
  serifBoldItalic: 'STIXTwoText_700Bold_Italic',
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 28,
} as const;

/** Standard card shadow — subtle, consistent across the app. Deeper/more
 * opaque than a light-theme shadow would need, since a soft shadow barely
 * separates from an already-dark background otherwise. */
export const cardShadow = {
  shadowColor: '#05031A',
  shadowOffset: { width: 0, height: 2 },
  shadowOpacity: 0.35,
  shadowRadius: 8,
  elevation: 4,
} as const;
