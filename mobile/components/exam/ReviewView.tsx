import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { MathText } from '@/components/MathText';
import { PressableScale, enterStagger } from '@/components/motion';
import { colors, gradientBrand } from '@/constants/theme';
import { isAnswered } from '@/lib/exam';
import { FORWARD_CHEVRON } from '@/lib/rtl';
import type { ExamStartResult } from '@/lib/types';

import { Countdown } from './Countdown';
import type { ExamStrings } from './strings';
import { styles } from './styles';

/** Before submitting: what's answered, what's missing or flagged; tap a
 * question to go back to it. */
export function ReviewView({
  t,
  session,
  answers,
  flagged,
  remainingSeconds,
  onOpenQuestion,
  onBack,
  onSubmit,
}: {
  t: ExamStrings;
  session: ExamStartResult;
  answers: Record<string, string>;
  flagged: string[];
  remainingSeconds: number | null;
  onOpenQuestion: (index: number) => void;
  onBack: () => void;
  onSubmit: () => void;
}) {
  const total = session.questions.length;
  const answeredCount = session.questions.filter((q) => isAnswered(answers, q.id)).length;
  const flaggedCount = flagged.filter((id) => session.questions.some((q) => q.id === id)).length;
  return (
    <View style={styles.container}>
      {remainingSeconds != null ? <Countdown t={t} seconds={remainingSeconds} /> : null}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <Animated.View entering={FadeInDown.duration(300)} style={styles.summary}>
          <Text style={styles.reviewTitle}>{t.reviewTitle}</Text>
          <Text style={styles.reviewBig}>{t.reviewSummary(answeredCount, total)}</Text>
          <View style={styles.reviewChips}>
            {total - answeredCount > 0 ? (
              <View style={[styles.reviewChip, styles.reviewChipWarn]}>
                <Text style={[styles.reviewChipText, { color: colors.danger }]}>{t.reviewUnanswered(total - answeredCount)}</Text>
              </View>
            ) : null}
            {flaggedCount > 0 ? (
              <View style={[styles.reviewChip, styles.reviewChipFlag]}>
                <Ionicons name="flag" size={12} color={colors.accent} />
                <Text style={[styles.reviewChipText, { color: colors.accent }]}>{t.reviewFlagged(flaggedCount)}</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.summarySub}>{t.reviewHint}</Text>
        </Animated.View>

        {session.questions.map((q, i) => {
          const answered = isAnswered(answers, q.id);
          const isFlagged = flagged.includes(q.id);
          const answerText =
            q.question_type === 'multiple_choice' && q.choices
              ? q.choices[answers[q.id]] ?? ''
              : (answers[q.id] ?? '').startsWith('b2:')
                ? t.photoAttached
                : answers[q.id] ?? '';
          return (
            <Animated.View key={q.id} entering={enterStagger(i, 80)}>
              <PressableScale
                style={[styles.reviewRow, !answered && styles.reviewRowMissing]}
                onPress={() => onOpenQuestion(i)}
              >
                <View style={[styles.reviewNum, answered && styles.progressDotAnswered]}>
                  <Text style={styles.progressDotText}>{i + 1}</Text>
                </View>
                {answered ? (
                  <MathText text={answerText} color={colors.text} fontSize={14} numberOfLines={1} style={{ flex: 1 }} />
                ) : (
                  <Text style={[styles.reviewAnswer, { color: colors.danger }]} numberOfLines={1}>
                    {t.notAnswered}
                  </Text>
                )}
                {isFlagged ? <Ionicons name="flag" size={15} color={colors.accent} /> : null}
                <Ionicons name={FORWARD_CHEVRON} size={16} color={colors.textFaint} />
              </PressableScale>
            </Animated.View>
          );
        })}
      </ScrollView>
      <View style={styles.navRow}>
        <Pressable style={styles.navButton} onPress={onBack}>
          <Text style={styles.navButtonText}>{t.backToQuestions}</Text>
        </Pressable>
        <PressableScale style={styles.submitWrap} onPress={onSubmit}>
          <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.submitButton}>
            <Text style={styles.submitButtonText}>{t.submitButton}</Text>
          </LinearGradient>
        </PressableScale>
      </View>
    </View>
  );
}
