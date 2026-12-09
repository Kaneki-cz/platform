import { ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold, useFonts } from '@expo-google-fonts/readex-pro';
import {
  STIXTwoText_400Regular,
  STIXTwoText_400Regular_Italic,
  STIXTwoText_700Bold,
  STIXTwoText_700Bold_Italic,
} from '@expo-google-fonts/stix-two-text';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as Updates from 'expo-updates';
import React, { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nManager, Text, TextInput } from 'react-native';

import { AuthGate } from '@/components/AuthGate';
import { OfflineBanner } from '@/components/OfflineBanner';
import { AuthProvider } from '@/context/AuthContext';
import { LanguageProvider, useLanguage } from '@/context/LanguageContext';
import { colors, fonts } from '@/constants/theme';
import { installWebDialogs } from '@/lib/webDialogs';

// Browser preview only (no-op on the phone): make Alert.alert confirm dialogs work.
installWebDialogs();

// Best-effort app-wide default: every <Text>/<TextInput> that doesn't set
// its own fontFamily picks up Readex Pro instead of the platform default
// (Roboto/San Francisco). This relies on React still reading a host
// component's `defaultProps` — React 19 dropped that for plain *function*
// components, so depending on how RN 0.86 implements Text/TextInput
// internally this may silently no-op on some screens rather than error;
// it's still worth setting since it costs nothing when it doesn't apply.
// MathText.tsx (every question/answer) and the exam/quiz screens set
// fontFamily explicitly too, so those specific reading surfaces get Readex Pro
// either way, independent of whether this global default takes.
function applyDefaultFont() {
  // @ts-ignore — RN's own typings don't declare defaultProps on these.
  Text.defaultProps = Text.defaultProps || {};
  // @ts-ignore
  Text.defaultProps.style = [{ fontFamily: fonts.regular }, Text.defaultProps.style];
  // @ts-ignore
  TextInput.defaultProps = TextInput.defaultProps || {};
  // @ts-ignore
  TextInput.defaultProps.style = [{ fontFamily: fonts.regular }, TextInput.defaultProps.style];
}

// Pulled out so it can read the current language via useLanguage() — the
// Stack itself needs to sit *inside* LanguageProvider for that, and the
// lesson screen's header title needs to switch with it (its own body text
// already does — see app/lessons/[id].tsx).
function RootStack() {
  const { language } = useLanguage();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        // Applies to any screen below that turns its own header back
        // on (lessons/[id], server-settings) — React Navigation
        // headers don't inherit theme automatically, so without this
        // they'd show as a plain white bar even in a dark app.
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerTitleStyle: { color: colors.text },
        headerShadowVisible: false,
        // Avoids a white flash of the default navigator background
        // during screen transitions, before each screen's own View
        // paints its background.
        contentStyle: { backgroundColor: colors.background },
        // iOS-style push (new screen slides in, the old one parallaxes
        // behind it) on both platforms — Android's platform default is a
        // flat fade/zoom that reads as "the screen swapped" rather than
        // "you went deeper".
        animation: 'ios_from_right',
      }}>
      {/* Logging in/out cross-fades rather than sliding — it's a context
          switch, not navigating deeper. */}
      <Stack.Screen name="(auth)" options={{ animation: 'fade' }} />
      <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
      <Stack.Screen
        name="lessons/[id]"
        options={{ headerShown: true, title: language === 'ar' ? 'المحاضرة' : 'Lecture', presentation: 'card' }}
      />
      <Stack.Screen
        name="exams/[examId]"
        options={{
          headerShown: true,
          title: language === 'ar' ? 'امتحان' : 'Exam',
          presentation: 'card',
          // Rises up like a sheet: an exam is a focused task you enter and
          // leave, not another level of browsing.
          animation: 'fade_from_bottom',
        }}
      />
      <Stack.Screen name="admin" />
      <Stack.Screen
        name="server-settings"
        options={{ headerShown: true, title: language === 'ar' ? 'الاتصال بالسيرفر' : 'Server Connection', presentation: 'modal' }}
      />
    </Stack>
  );
}

export default function RootLayout() {
  // On every cold start, check whether a new OTA update is waiting.
  // If one is found: download it and reload the JS bundle immediately —
  // all while the native splash screen is still showing, so the student
  // never sees a mid-session interruption. `reloadAsync` never returns
  // (it restarts the runtime), so `setUpdateChecked(true)` only runs
  // when there is NO update available or when the check itself fails
  // (network error, dev mode, etc.) — in all those cases we just
  // continue with the currently-installed bundle.
  const [updateChecked, setUpdateChecked] = useState(false);
  useEffect(() => {
    // The UI is Arabic, so the whole layout runs right-to-left. forceRTL
    // only takes effect after a JS reload, so the first launch on a new
    // bundle flips the flag and reloads once; every launch after that
    // already starts in RTL and skips this.
    if (!I18nManager.isRTL) {
      I18nManager.allowRTL(true);
      I18nManager.forceRTL(true);
      if (!__DEV__) {
        Updates.reloadAsync().catch(() => {});
        return;
      }
    }
    if (__DEV__) {
      // expo-updates doesn't run in the Metro dev server — skip.
      setUpdateChecked(true);
      return;
    }
    (async () => {
      try {
        const result = await Updates.checkForUpdateAsync();
        if (result.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync(); // restarts the app; never reaches below
        }
      } catch {
        // Network error or updates not configured — carry on with current bundle.
      }
      setUpdateChecked(true);
    })();
  }, []);

  const [fontsLoaded] = useFonts({
    ReadexPro_400Regular,
    ReadexPro_500Medium,
    ReadexPro_600SemiBold,
    ReadexPro_700Bold,
    // STIX Two Text — a serif face designed for scientific/math typesetting
    // (strong, unambiguous serifs — the capital I reads with clear top/
    // bottom bars, not a bare stroke) used for any English/Latin run (see
    // constants/theme.ts's fonts.serif/serifBold and MathText.tsx's
    // splitLatinRuns). The two _Italic variants are real italic font files
    // (not RN's synthetic fontStyle:'italic' skew, which mangled bold
    // glyphs like a capital "I" — see constants/theme.ts's
    // serifItalic/serifBoldItalic comment) used for math variables/Greek
    // letters, per textbook convention.
    STIXTwoText_400Regular,
    STIXTwoText_400Regular_Italic,
    STIXTwoText_700Bold,
    STIXTwoText_700Bold_Italic,
  });

  useEffect(() => {
    if (fontsLoaded) applyDefaultFont();
  }, [fontsLoaded]);

  // Hold the whole app on a blank/background-colored frame (rather than
  // partially rendering in the system default font, then flashing to
  // Readex Pro) until the font files are ready — this only ever blocks for a
  // moment on first cold start, since expo-font caches the loaded fonts.
  // Hold rendering until both the update check AND fonts are ready.
  // If an update was found, reloadAsync already fired and we never reach here.
  if (!updateChecked || !fontsLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LanguageProvider>
          <AuthProvider>
            <AuthGate>
              <RootStack />
              <OfflineBanner />
              {/* App is a fixed dark theme now, not tied to the system setting —
                  force light status-bar icons/text so they stay visible against
                  the dark background regardless of the device's own theme. */}
              <StatusBar style="light" />
            </AuthGate>
          </AuthProvider>
        </LanguageProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
