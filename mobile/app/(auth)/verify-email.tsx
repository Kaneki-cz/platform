import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, I18nManager, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ApiError } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { colors, fonts, gradientBrand, radius, spacing } from '@/constants/theme';
import { BACK_CHEVRON } from '@/lib/rtl';

// Matches backend settings.VERIFICATION_RESEND_COOLDOWN_SECONDS (see
// backend/app/core/config.py) — only used to start the countdown right
// after a successful send; the backend is still the real source of truth
// (a 429 response's message carries the actual remaining seconds if this
// screen's own timer and the server ever drift, e.g. after backgrounding
// the app for a while).
const RESEND_COOLDOWN_SECONDS = 60;
// Matches backend settings.VERIFICATION_CODE_EXPIRE_MINUTES — shown in the
// hero card so the student knows how long they have, not enforced here.
const CODE_EXPIRE_MINUTES = 10;
const CODE_LENGTH = 6;

const STRINGS = {
  ar: {
    back: 'رجوع',
    heroTitle: 'أكّد إيميلك',
    sentTo: 'بعتنا كود من 6 أرقام على:',
    heroSubtitle: `الكود صالح لمدة ${CODE_EXPIRE_MINUTES} دقايق، ولو مش لاقيه بُص في الرسائل المزعجة.`,
    cardLabel: 'اكتب الكود اللي وصلك',
    verify: 'تأكيد ودخول',
    resendReadyIn: 'إعادة الإرسال متاحة بعد',
    resendPrefix: 'ملقتش الكود؟',
    resend: 'إعادة الإرسال',
    resendSent: 'تم إرسال كود جديد لإيميلك.',
    genericError: 'حصلت مشكلة. حاول تاني.',
    missingEmail: 'مفيش إيميل محدد — ارجع لشاشة التسجيل وجرب تاني.',
    helpTitle: 'الكود مش بيوصل؟',
    helpBody: 'اتأكد إن الإيميل مكتوب صح، ولو لسه مش بيوصل كلّم المستر أو الدعم.',
  },
  en: {
    back: 'Back',
    heroTitle: 'Confirm your email',
    sentTo: 'We sent a 6-digit code to:',
    heroSubtitle: `It's valid for ${CODE_EXPIRE_MINUTES} minutes; check spam if you can't find it.`,
    cardLabel: 'Enter the code you received',
    verify: 'Verify and continue',
    resendReadyIn: 'Resend available in',
    resendPrefix: "Didn't get a code?",
    resend: 'Resend',
    resendSent: 'A new code was sent to your email.',
    genericError: 'Something went wrong. Please try again.',
    missingEmail: 'No email to verify — go back to the sign-up screen and try again.',
    helpTitle: 'Code not arriving?',
    helpBody: 'Check the email is spelled right; if it still does not arrive, contact your teacher or support.',
  },
};

export default function VerifyEmailScreen() {
  const { verifyEmail, resendVerification } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const t = STRINGS[language];
  const params = useLocalSearchParams<{ email?: string; autoResend?: string }>();
  const email = typeof params.email === 'string' ? params.email : '';

  // One string per digit box (see the boxes' own onChangeText/onKeyPress
  // below for the auto-advance/backspace/paste handling) rather than a
  // single string + substring math — simplest way to keep each box's
  // displayed value and the shared focus-movement logic in sync.
  const [digits, setDigits] = useState<string[]>(Array(CODE_LENGTH).fill(''));
  const inputRefs = useRef<(TextInput | null)[]>([]);
  const code = digits.join('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  // Ticks the resend cooldown down once a second — purely a UI countdown,
  // the backend enforces the real limit independently (see the 429 handling
  // in onResend below).
  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  // Coming here straight from a "login blocked, not verified yet" redirect
  // (see login.tsx) means whatever code was sent at registration time is
  // very likely long expired — fire off a fresh one automatically instead
  // of making the student notice and tap Resend themselves.
  const autoResendFired = useRef(false);
  useEffect(() => {
    if (params.autoResend === '1' && email && !autoResendFired.current) {
      autoResendFired.current = true;
      resendVerification(email)
        .then(() => setCooldown(RESEND_COOLDOWN_SECONDS))
        .catch(() => {
          // Silent — the student can still tap Resend manually below, and
          // an error here (e.g. one was *just* sent) isn't worth surfacing
          // before they've even seen the screen.
        });
    }
  }, [params.autoResend, email, resendVerification]);

  // Handles both normal one-key-at-a-time typing AND pasting the whole code
  // at once (the OS clipboard paste lands the full string in whichever box
  // had focus — usually the first). `text` here is the box's value AFTER
  // the keystroke/paste, already whatever RN handed back.
  const onDigitChange = (index: number, text: string) => {
    const clean = text.replace(/[^0-9]/g, '');
    if (clean.length > 1) {
      // Pasted (or predictive-keyboard-filled) more than one digit at once
      // — spread it across this box and the ones after it.
      setDigits((prev) => {
        const next = [...prev];
        for (let i = 0; i < clean.length && index + i < CODE_LENGTH; i++) {
          next[index + i] = clean[i];
        }
        return next;
      });
      const lastFilled = Math.min(index + clean.length, CODE_LENGTH) - 1;
      inputRefs.current[Math.min(lastFilled + 1, CODE_LENGTH - 1)]?.focus();
      return;
    }
    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      return next;
    });
    if (clean && index < CODE_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const onDigitKeyPress = (index: number, key: string) => {
    // Backspace on an already-empty box jumps back and clears the previous
    // one too — matches how every real OTP input behaves, rather than
    // getting stuck unable to go back once a box is empty.
    if (key === 'Backspace' && !digits[index] && index > 0) {
      setDigits((prev) => {
        const next = [...prev];
        next[index - 1] = '';
        return next;
      });
      inputRefs.current[index - 1]?.focus();
    }
  };

  const onSubmit = async () => {
    if (!email) {
      setError(t.missingEmail);
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await verifyEmail(email, code);
      // No manual navigation needed — AuthGate (components/AuthGate.tsx)
      // redirects to (tabs) as soon as `user` is set, same as login.tsx.
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.genericError);
      // Start over on a wrong code so the student can retype it.
      setDigits(Array(CODE_LENGTH).fill(''));
      inputRefs.current[0]?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const onResend = async () => {
    if (!email || cooldown > 0) return;
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      await resendVerification(email);
      setNotice(t.resendSent);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (e) {
      if (e instanceof ApiError) {
        // The backend's 429 message already names the exact remaining
        // seconds (see backend app/api/routes/auth.py's /resend-verification)
        // — pull that number out to sync this screen's own countdown to it
        // rather than showing a redundant error on top of a running timer.
        const match = /(\d+)/.exec(e.detail);
        if (e.status === 429 && match) {
          setCooldown(parseInt(match[1], 10));
        } else {
          setError(e.message);
        }
      } else {
        setError(t.genericError);
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel={t.back}>
        <Ionicons name={BACK_CHEVRON} size={20} color={colors.textMuted} />
        <Text style={styles.backText}>{t.back}</Text>
      </Pressable>

      <View style={styles.iconWrap}>
        <Ionicons name="mail-unread-outline" size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{t.heroTitle}</Text>
      <Text style={styles.sentTo}>{t.sentTo}</Text>
      <Text style={styles.email} numberOfLines={1} adjustsFontSizeToFit>
        {email || '—'}
      </Text>
      <Text style={styles.intro}>{t.heroSubtitle}</Text>

      <Text style={styles.cardLabel}>{t.cardLabel}</Text>
      <View style={styles.digitsRow}>
        {digits.map((digit, index) => (
          <TextInput
            key={index}
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            style={[styles.digitBox, digit ? styles.digitBoxFilled : null]}
            keyboardType="number-pad"
            maxLength={CODE_LENGTH} // allows a full paste to land in one box, see onDigitChange
            value={digit}
            onChangeText={(v) => onDigitChange(index, v)}
            onKeyPress={({ nativeEvent }) => onDigitKeyPress(index, nativeEvent.key)}
            onSubmitEditing={() => code.length === CODE_LENGTH && !submitting && onSubmit()}
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            textContentType={index === 0 ? 'oneTimeCode' : 'none'}
            autoFocus={index === 0}
            textAlign="center"
            accessibilityLabel={`${t.cardLabel} ${index + 1}`}
          />
        ))}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}

      <Pressable onPress={onSubmit} disabled={submitting || code.length !== CODE_LENGTH} accessibilityRole="button">
        {({ pressed }) => (
          <LinearGradient
            colors={gradientBrand}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.button, (pressed || submitting || code.length !== CODE_LENGTH) && styles.buttonFaded]}
          >
            {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{t.verify}</Text>}
          </LinearGradient>
        )}
      </Pressable>

      <View style={styles.resendRow}>
        {cooldown > 0 ? (
          <Text style={styles.muted}>
            {t.resendReadyIn} {cooldown} {language === 'ar' ? 'ثانية' : 's'}
          </Text>
        ) : resending ? (
          <ActivityIndicator size="small" color={colors.primary} />
        ) : (
          <Pressable onPress={onResend} hitSlop={8} accessibilityRole="button">
            <Text style={styles.muted}>
              {t.resendPrefix} <Text style={styles.link}>{t.resend}</Text>
            </Text>
          </Pressable>
        )}
      </View>

      <View style={styles.help}>
        <Ionicons name="chatbubbles-outline" size={18} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={styles.helpTitle}>{t.helpTitle}</Text>
          <Text style={styles.helpBody}>{t.helpBody}</Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl },
  back: { position: 'absolute', top: spacing.xl, start: spacing.lg, flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { color: colors.textMuted, fontFamily: fonts.medium, fontSize: 14 },
  iconWrap: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: `${colors.primary}1F`,
    marginBottom: spacing.md,
  },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 22, textAlign: 'center', marginBottom: spacing.sm },
  intro: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 23,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  sentTo: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 14, textAlign: 'center' },
  email: {
    color: colors.text,
    fontFamily: fonts.bold,
    fontSize: 15,
    textAlign: 'center',
    writingDirection: 'ltr',
    marginVertical: spacing.xs,
  },
  cardLabel: { color: colors.text, fontFamily: fonts.medium, fontSize: 14, textAlign: 'center', marginBottom: spacing.md },

  // A verification code is always read/typed left-to-right (digit 1 first),
  // whatever the app's language. Under a real RTL layout RN mirrors 'row',
  // so 'row-reverse' cancels that out and box 0 stays leftmost.
  digitsRow: { flexDirection: I18nManager.isRTL ? 'row-reverse' : 'row', justifyContent: 'center', gap: spacing.sm },
  digitBox: {
    width: 44,
    height: 54,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    fontSize: 22,
    fontFamily: fonts.bold,
  },
  digitBoxFilled: { borderColor: colors.primary, color: colors.primary },

  error: { color: colors.danger, marginTop: spacing.md, textAlign: 'center', fontFamily: fonts.medium },
  notice: { color: colors.success, marginTop: spacing.md, textAlign: 'center', fontFamily: fonts.medium },

  button: { borderRadius: radius.pill, padding: 14, alignItems: 'center', marginTop: spacing.lg },
  buttonFaded: { opacity: 0.6 },
  buttonText: { color: colors.onPrimary, fontFamily: fonts.bold, fontSize: 16 },

  resendRow: { alignItems: 'center', marginTop: spacing.lg, minHeight: 24, justifyContent: 'center' },
  muted: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13.5, textAlign: 'center' },
  link: { color: colors.primary, fontFamily: fonts.bold },

  help: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.xl,
    padding: spacing.md,
    borderRadius: radius.md + 2,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  helpTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 14, marginBottom: 2 },
  helpBody: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13, lineHeight: 21 },
});
