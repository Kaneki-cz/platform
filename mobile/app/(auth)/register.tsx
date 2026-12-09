import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Link, useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { PasswordInput } from '@/components/PasswordInput';
import { colors, fonts, gradientBrand, radius, spacing } from '@/constants/theme';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { errorMessage } from '@/lib/errors';

// Same minimum the backend uses for a new password (schemas/auth.py).
const MIN_PASSWORD = 6;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STRINGS = {
  ar: {
    title: 'اعمل حسابك',
    subtitle: 'دقيقة واحدة وتبدأ تذاكر.',
    fullName: 'الاسم بالكامل',
    email: 'البريد الإلكتروني',
    password: 'كلمة المرور',
    confirm: 'اكتب كلمة المرور تاني',
    passwordRule: `${MIN_PASSWORD} حروف أو أرقام على الأقل`,
    signUp: 'إنشاء حساب',
    haveAccount: 'عندك حساب بالفعل؟',
    logIn: 'سجّل دخولك',
    nameMissing: 'اكتب اسمك عشان المستر يعرفك.',
    emailBad: 'الإيميل مكتوب غلط. مثال: name@gmail.com',
    passwordShort: `كلمة المرور لازم تكون ${MIN_PASSWORD} حروف أو أرقام على الأقل.`,
    mismatch: 'كلمتين المرور مش زي بعض.',
  },
  en: {
    title: 'Create your account',
    subtitle: 'One minute and you can start studying.',
    fullName: 'Full name',
    email: 'Email',
    password: 'Password',
    confirm: 'Type the password again',
    passwordRule: `At least ${MIN_PASSWORD} characters`,
    signUp: 'Sign up',
    haveAccount: 'Already have an account?',
    logIn: 'Log in',
    nameMissing: 'Enter your name so your teacher knows you.',
    emailBad: 'That email looks wrong. Example: name@gmail.com',
    passwordShort: `The password needs at least ${MIN_PASSWORD} characters.`,
    mismatch: "The two passwords don't match.",
  },
};

type Field = 'name' | 'email' | 'password' | 'confirm';

export default function RegisterScreen() {
  const { register } = useAuth();
  const router = useRouter();
  const { language } = useLanguage();
  const t = STRINGS[language];
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // A field shows its problem only after the student has left it (or tried
  // to submit), not while they are still typing.
  const [touched, setTouched] = useState<Record<Field, boolean>>({ name: false, email: false, password: false, confirm: false });
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const problems: Record<Field, string | null> = {
    name: fullName.trim() ? null : t.nameMissing,
    email: EMAIL_RE.test(email.trim()) ? null : t.emailBad,
    password: password.length >= MIN_PASSWORD ? null : t.passwordShort,
    confirm: confirm === password ? null : t.mismatch,
  };
  const shown = (f: Field) => (touched[f] ? problems[f] : null);
  const touch = (f: Field) => setTouched((prev) => ({ ...prev, [f]: true }));

  const onSubmit = async () => {
    setTouched({ name: true, email: true, password: true, confirm: true });
    if (Object.values(problems).some(Boolean)) return;
    setError(null);
    setSubmitting(true);
    try {
      const trimmedEmail = email.trim();
      const alreadyVerified = await register(trimmedEmail, password, fullName.trim());
      if (!alreadyVerified) {
        router.push({ pathname: '/(auth)/verify-email', params: { email: trimmedEmail } });
      }
      // else: already logged in (see AuthContext.register) — AuthGate
      // redirects to (tabs) on its own.
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  const fieldError = (f: Field) => {
    const msg = shown(f);
    return msg ? (
      <Text style={styles.fieldError} accessibilityLiveRegion="polite">
        {msg}
      </Text>
    ) : null;
  };

  const passwordOk = password.length >= MIN_PASSWORD;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.logoMark}>
        <Text style={styles.logoMarkText}>Ω</Text>
      </LinearGradient>
      <Text style={styles.title}>{t.title}</Text>
      <Text style={styles.subtitle}>{t.subtitle}</Text>

      <TextInput
        style={[styles.input, shown('name') ? styles.inputBad : null]}
        placeholder={t.fullName}
        placeholderTextColor={colors.textFaint}
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => emailRef.current?.focus()}
        onBlur={() => touch('name')}
        value={fullName}
        onChangeText={setFullName}
      />
      {fieldError('name')}

      <TextInput
        ref={emailRef}
        style={[styles.input, shown('email') ? styles.inputBad : null]}
        placeholder={t.email}
        placeholderTextColor={colors.textFaint}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => passwordRef.current?.focus()}
        onBlur={() => touch('email')}
        value={email}
        onChangeText={setEmail}
      />
      {fieldError('email')}

      <PasswordInput
        ref={passwordRef}
        style={[styles.input, shown('password') ? styles.inputBad : null]}
        placeholder={t.password}
        placeholderTextColor={colors.textFaint}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => confirmRef.current?.focus()}
        onBlur={() => touch('password')}
        value={password}
        onChangeText={setPassword}
      />
      {shown('password') ? (
        fieldError('password')
      ) : (
        <View style={styles.rule}>
          <Ionicons
            name={passwordOk ? 'checkmark-circle' : 'ellipse-outline'}
            size={14}
            color={passwordOk ? colors.success : colors.textFaint}
          />
          <Text style={[styles.ruleText, passwordOk && { color: colors.success }]}>{t.passwordRule}</Text>
        </View>
      )}

      <PasswordInput
        ref={confirmRef}
        style={[styles.input, shown('confirm') ? styles.inputBad : null]}
        placeholder={t.confirm}
        placeholderTextColor={colors.textFaint}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => {
          if (!submitting) onSubmit();
        }}
        onBlur={() => touch('confirm')}
        value={confirm}
        onChangeText={setConfirm}
      />
      {fieldError('confirm')}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={onSubmit} disabled={submitting} accessibilityRole="button">
        {({ pressed }) => (
          <LinearGradient
            colors={gradientBrand}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[styles.button, (pressed || submitting) && styles.buttonFaded]}
          >
            {submitting ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.buttonText}>{t.signUp}</Text>}
          </LinearGradient>
        )}
      </Pressable>

      <Text style={styles.footer}>
        {t.haveAccount}{' '}
        <Link href="/(auth)/login" style={styles.link}>
          {t.logIn}
        </Link>
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  container: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl },
  logoMark: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  logoMarkText: { color: colors.onPrimary, fontSize: 28, fontFamily: fonts.bold },
  title: { color: colors.text, fontFamily: fonts.bold, fontSize: 24, textAlign: 'center' },
  subtitle: {
    color: colors.textMuted,
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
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
  inputBad: { borderColor: colors.danger },
  fieldError: {
    color: colors.danger,
    fontFamily: fonts.medium,
    fontSize: 13,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: -spacing.sm,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  ruleText: { color: colors.textFaint, fontFamily: fonts.regular, fontSize: 13 },
  button: { borderRadius: radius.pill, padding: 14, alignItems: 'center', marginTop: spacing.xs },
  buttonFaded: { opacity: 0.75 },
  buttonText: { color: colors.onPrimary, fontFamily: fonts.bold, fontSize: 16 },
  error: { color: colors.danger, marginBottom: spacing.sm, textAlign: 'center', fontFamily: fonts.medium, lineHeight: 22 },
  footer: { marginTop: spacing.lg, textAlign: 'center', color: colors.textMuted, fontFamily: fonts.regular, fontSize: 14 },
  link: { color: colors.primary, fontFamily: fonts.bold },
});
