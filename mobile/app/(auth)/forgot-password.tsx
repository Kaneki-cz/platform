import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { PasswordInput } from '@/components/PasswordInput';
import { colors, fonts, gradientBrand, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { ApiError, forgotPassword } from '@/lib/api';
import { BACK_CHEVRON } from '@/lib/rtl';

// Match backend settings (VERIFICATION_RESEND_COOLDOWN_SECONDS,
// VERIFICATION_CODE_EXPIRE_MINUTES); the server still enforces both.
const RESEND_COOLDOWN_SECONDS = 60;
const CODE_EXPIRE_MINUTES = 10;
const CODE_LENGTH = 6;
const MIN_PASSWORD = 6;

// Keeps a Latin run (an email) in one piece inside Arabic text.
const ltr = (s: string) => `⁨${s}⁩`;

const STRINGS = {
  ar: {
    back: 'رجوع',
    title: 'نسيت كلمة المرور',
    emailIntro: 'اكتب الإيميل اللي عملت بيه الحساب، وهنبعتلك كود تغيّر بيه كلمة المرور.',
    email: 'البريد الإلكتروني',
    sendCode: 'ابعت الكود',
    codeIntro: (email: string) =>
      `لو الإيميل ${ltr(email)} عليه حساب، هيوصله كود صالح لمدة ${CODE_EXPIRE_MINUTES} دقايق. لو مش لاقيه، بُص في الرسائل المزعجة.`,
    code: 'الكود اللي وصلك',
    newPassword: 'كلمة المرور الجديدة',
    confirmPassword: 'اكتبها تاني',
    save: 'غيّر كلمة المرور وادخل',
    resendIn: (s: number) => `تقدر تطلب كود جديد بعد ${s} ثانية`,
    resend: 'ابعت كود جديد',
    changeEmail: 'غيّر الإيميل',
    sent: 'بعتنا كود جديد.',
    helpTitle: 'الكود ماوصلش؟',
    helpBody: 'كلّم المستر أو الدعم، وهما يقدروا يحطولك كلمة مرور جديدة من حسابهم وتدخل بيها على طول.',
    badEmail: 'اكتب إيميل صحيح.',
    badCode: 'الكود لازم يكون 6 أرقام.',
    shortPassword: `كلمة المرور لازم تكون ${MIN_PASSWORD} حروف أو أرقام على الأقل.`,
    mismatch: 'كلمتين المرور مش زي بعض.',
    wrongCode: 'الكود غلط.',
    wrongCodeLeft: (n: string) => `الكود غلط — فاضلك ${n} محاولات.`,
    expired: 'الكود انتهت صلاحيته. اطلب كود جديد.',
    tooMany: 'محاولات غلط كتير. اطلب كود جديد.',
    wait: (s: string) => `استنى ${s} ثانية قبل ما تطلب كود تاني.`,
    generic: 'حصلت مشكلة. حاول تاني.',
  },
  en: {
    back: 'Back',
    title: 'Forgot password',
    emailIntro: "Enter the email you signed up with and we'll send you a code to set a new password.",
    email: 'Email',
    sendCode: 'Send code',
    codeIntro: (email: string) => `If ${email} has an account, a code valid for ${CODE_EXPIRE_MINUTES} minutes is on its way. Check spam too.`,
    code: 'Code from the email',
    newPassword: 'New password',
    confirmPassword: 'Type it again',
    save: 'Set password and log in',
    resendIn: (s: number) => `You can request a new code in ${s}s`,
    resend: 'Send a new code',
    changeEmail: 'Change email',
    sent: 'A new code was sent.',
    helpTitle: "Didn't get the code?",
    helpBody: 'Contact your teacher or support — they can set a new password for you from their account.',
    badEmail: 'Enter a valid email.',
    badCode: 'The code is 6 digits.',
    shortPassword: `The password needs at least ${MIN_PASSWORD} characters.`,
    mismatch: "The two passwords don't match.",
    wrongCode: 'Wrong code.',
    wrongCodeLeft: (n: string) => `Wrong code — ${n} attempt(s) left.`,
    expired: 'The code expired. Request a new one.',
    tooMany: 'Too many wrong attempts. Request a new code.',
    wait: (s: string) => `Wait ${s}s before requesting another code.`,
    generic: 'Something went wrong. Please try again.',
  },
};

type Strings = (typeof STRINGS)['ar'];

/** Turns the server's English error text into a message for the student. */
function explain(e: unknown, t: Strings): string {
  if (!(e instanceof ApiError)) return t.generic;
  const msg = e.message;
  const n = /(\d+)/.exec(msg)?.[1];
  if (e.status === 429) return n ? t.wait(n) : t.generic;
  if (/expired/i.test(msg)) return t.expired;
  if (/too many/i.test(msg)) return t.tooMany;
  if (/incorrect code/i.test(msg)) return n ? t.wrongCodeLeft(n) : t.wrongCode;
  if (e.status === 422) return t.shortPassword;
  return t.generic;
}

export default function ForgotPasswordScreen() {
  const { resetPassword } = useAuth();
  const { language } = useLanguage();
  const router = useRouter();
  const t = STRINGS[language];
  const params = useLocalSearchParams<{ email?: string }>();

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [cooldown]);

  const sendCode = async (isResend: boolean) => {
    const trimmed = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
      setError(t.badEmail);
      return;
    }
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await forgotPassword(trimmed);
      setStep('code');
      setCooldown(RESEND_COOLDOWN_SECONDS);
      if (isResend) setNotice(t.sent);
    } catch (e) {
      const n = e instanceof ApiError && e.status === 429 ? /(\d+)/.exec(e.message)?.[1] : undefined;
      if (n) {
        // A code was sent moments ago — go on to the code step and show
        // the real remaining wait instead of an error.
        setStep('code');
        setCooldown(parseInt(n, 10));
      } else {
        setError(explain(e, t));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (code.length !== CODE_LENGTH) return setError(t.badCode);
    if (password.length < MIN_PASSWORD) return setError(t.shortPassword);
    if (password !== confirm) return setError(t.mismatch);
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await resetPassword(email.trim(), code, password);
      // AuthGate sends the now-logged-in student to the tabs.
    } catch (e) {
      setError(explain(e, t));
    } finally {
      setBusy(false);
    }
  };

  const primary = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button">
      {({ pressed }) => (
        <LinearGradient
          colors={gradientBrand}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.button, (pressed || busy) && styles.buttonFaded]}
        >
          {busy ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{label}</Text>}
        </LinearGradient>
      )}
    </Pressable>
  );

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.back} accessibilityRole="button" accessibilityLabel={t.back}>
        <Ionicons name={BACK_CHEVRON} size={20} color={colors.textMuted} />
        <Text style={styles.backText}>{t.back}</Text>
      </Pressable>

      <View style={styles.iconWrap}>
        <Ionicons name="key-outline" size={28} color={colors.primary} />
      </View>
      <Text style={styles.title}>{t.title}</Text>

      {step === 'email' ? (
        <>
          <Text style={styles.intro}>{t.emailIntro}</Text>
          <TextInput
            style={styles.input}
            placeholder={t.email}
            placeholderTextColor={colors.textFaint}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => !busy && sendCode(false)}
            value={email}
            onChangeText={setEmail}
            autoFocus={!email}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {primary(t.sendCode, () => sendCode(false))}
        </>
      ) : (
        <>
          <Text style={styles.intro}>{t.codeIntro(email.trim())}</Text>
          <TextInput
            style={[styles.input, styles.codeInput, code ? styles.codeFilled : null]}
            placeholder={t.code}
            placeholderTextColor={colors.textFaint}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={CODE_LENGTH}
            value={code}
            onChangeText={(v) => setCode(v.replace(/[^0-9]/g, ''))}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            autoFocus
          />
          <PasswordInput
            ref={passwordRef}
            style={styles.input}
            placeholder={t.newPassword}
            placeholderTextColor={colors.textFaint}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            value={password}
            onChangeText={setPassword}
          />
          <PasswordInput
            ref={confirmRef}
            style={styles.input}
            placeholder={t.confirmPassword}
            placeholderTextColor={colors.textFaint}
            autoComplete="new-password"
            textContentType="newPassword"
            returnKeyType="go"
            onSubmitEditing={() => !busy && submit()}
            value={confirm}
            onChangeText={setConfirm}
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}
          {primary(t.save, submit)}

          <View style={styles.linksRow}>
            {cooldown > 0 ? (
              <Text style={styles.muted}>{t.resendIn(cooldown)}</Text>
            ) : (
              <Pressable onPress={() => sendCode(true)} disabled={busy} hitSlop={8}>
                <Text style={styles.link}>{t.resend}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => {
                setStep('email');
                setCode('');
                setError(null);
                setNotice(null);
              }}
              hitSlop={8}
            >
              <Text style={styles.link}>{t.changeEmail}</Text>
            </Pressable>
          </View>

          <View style={styles.help}>
            <Ionicons name="chatbubbles-outline" size={18} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.helpTitle}>{t.helpTitle}</Text>
              <Text style={styles.helpBody}>{t.helpBody}</Text>
            </View>
          </View>
        </>
      )}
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
    marginBottom: spacing.lg,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 14,
    paddingHorizontal: spacing.lg + 4,
    marginBottom: spacing.md,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
    fontFamily: fonts.regular,
  },
  // Digits read left to right in any language.
  codeInput: { textAlign: 'center', writingDirection: 'ltr' },
  codeFilled: { letterSpacing: 6, fontFamily: fonts.bold },
  button: { borderRadius: radius.pill, padding: 14, alignItems: 'center', marginTop: spacing.xs },
  buttonFaded: { opacity: 0.7 },
  buttonText: { color: colors.onPrimary, fontFamily: fonts.bold, fontSize: 16 },
  error: { color: colors.danger, textAlign: 'center', marginBottom: spacing.sm, fontFamily: fonts.medium },
  notice: { color: colors.success, textAlign: 'center', marginBottom: spacing.sm, fontFamily: fonts.medium },
  linksRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.lg, gap: spacing.md },
  link: { color: colors.primary, fontFamily: fonts.medium, fontSize: 13.5 },
  muted: { color: colors.textFaint, fontFamily: fonts.regular, fontSize: 13, flexShrink: 1 },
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
