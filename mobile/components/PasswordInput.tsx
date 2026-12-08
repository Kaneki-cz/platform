import { Ionicons } from '@expo/vector-icons';
import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, spacing } from '@/constants/theme';
import { useLanguage } from '@/context/LanguageContext';

const STRINGS = {
  ar: { show: 'إظهار كلمة المرور', hide: 'إخفاء كلمة المرور' },
  en: { show: 'Show password', hide: 'Hide password' },
};

/**
 * A password TextInput with an eye button that shows/hides what was typed,
 * so a student can check a long password before signing in. Takes the same
 * props as TextInput; `style` is the field's own style (the eye sits inside
 * it, on the text's end side).
 */
export const PasswordInput = forwardRef<TextInput, TextInputProps>(function PasswordInput({ style, ...props }, ref) {
  const [visible, setVisible] = useState(false);
  const { language } = useLanguage();
  const t = STRINGS[language];
  const flat = StyleSheet.flatten(style) ?? {};
  return (
    <View style={{ marginBottom: flat.marginBottom }}>
      <TextInput
        ref={ref}
        {...props}
        style={[style, styles.input]}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Pressable
        onPress={() => setVisible((v) => !v)}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={visible ? t.hide : t.show}
        style={styles.eye}
      >
        <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  // Room for the eye button so typed text never runs under it.
  input: { marginBottom: 0, paddingEnd: 52 },
  eye: {
    position: 'absolute',
    end: spacing.md,
    top: 0,
    bottom: 0,
    width: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
