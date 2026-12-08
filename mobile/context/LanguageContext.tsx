import React, { createContext, useContext } from 'react';

export type Language = 'ar' | 'en';

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  toggleLanguage: () => void;
}

// The app's UI language is Arabic everywhere (2026 redesign), and the
// layout runs right-to-left (see app/_layout.tsx's I18nManager.forceRTL).
// Each screen keeps its STRINGS.ar/STRINGS.en table; only 'ar' is served.
// setLanguage/toggleLanguage stay as no-ops so screens that destructure
// them don't need touching.
const FIXED_VALUE: LanguageContextValue = {
  language: 'ar',
  setLanguage: () => {},
  toggleLanguage: () => {},
};

const LanguageContext = createContext<LanguageContextValue>(FIXED_VALUE);

/**
 * App-wide UI language provider — see the Arabic-only note above.
 * Still wraps the whole app (app/_layout.tsx) and still exposes the same
 * useLanguage() shape every screen already calls, so no other file needs to
 * change; every consumer reads back 'ar'.
 */
export function LanguageProvider({ children }: { children: React.ReactNode }) {
  return <LanguageContext.Provider value={FIXED_VALUE}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext);
}
