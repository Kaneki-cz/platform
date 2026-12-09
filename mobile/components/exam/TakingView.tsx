import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { MathText } from '@/components/MathText';
import { PhotoAnswer } from '@/components/PhotoAnswer';
import { PressableScale } from '@/components/motion';
import { ResolvedImage } from '@/components/ResolvedImage';
import { colors, gradientBrand } from '@/constants/theme';
import { formatDuration, isAnswered, orderedChoices } from '@/lib/exam';
import type { ExamStartResult } from '@/lib/types';

import { Countdown } from './Countdown';
import type { ExamStrings } from './strings';
import { styles } from './styles';

/** Answering: the clock, the question navigator, one question at a time
 * (swipe or Previous/Next), and the way to the review screen. */
export function TakingView({
  t,
  language,
  session,
  answers,
  flagged,
  photoPreviews,
  currentIndex,
  remainingSeconds,
  elapsedSeconds,
  onSelect,
  onAnswer,
  onPhotoAnswer,
  onToggleFlag,
  onReview,
}: {
  t: ExamStrings;
  language: 'ar' | 'en';
  session: ExamStartResult;
  answers: Record<string, string>;
  flagged: string[];
  photoPreviews: Record<string, string>;
  currentIndex: number;
  remainingSeconds: number | null;
  elapsedSeconds: number;
  onSelect: (index: number) => void;
  onAnswer: (questionId: string, value: string) => void;
  onPhotoAnswer: (questionId: string, answer: string, preview: string | null) => void;
  onToggleFlag: (questionId: string) => void;
  onReview: () => void;
}) {
  // Small fade + slide-in every time the visible question changes.
  const questionFade = useSharedValue(0);
  const questionAnimatedStyle = useAnimatedStyle(() => ({
    opacity: questionFade.value,
    transform: [{ translateX: (1 - questionFade.value) * 14 }],
  }));
  useEffect(() => {
    questionFade.value = 0;
    questionFade.value = withTiming(1, { duration: 220 });
  }, [currentIndex, questionFade]);

  const total = session.questions.length;
  const q = session.questions[Math.min(currentIndex, total - 1)];
  const isLast = currentIndex === total - 1;
  const isFlagged = flagged.includes(q.id);
  const goPrev = () => onSelect(Math.max(0, currentIndex - 1));
  const goNext = () => onSelect(Math.min(total - 1, currentIndex + 1));

  // Swipe left/right over the question to page; only claims clearly
  // horizontal drags so vertical scrolling of a long question still works.
  const swipeGesture = Gesture.Pan()
    .activeOffsetX([-20, 20])
    .failOffsetY([-15, 15])
    .onEnd((e) => {
      if (e.translationX < -60) runOnJS(goNext)();
      else if (e.translationX > 60) runOnJS(goPrev)();
    });

  return (
    <View style={styles.container}>
      {remainingSeconds != null ? (
        <Countdown t={t} seconds={remainingSeconds} />
      ) : (
        <View style={styles.timerBar}>
          <Ionicons name="time-outline" size={15} color={colors.primary} />
          <Text style={styles.timerText}>
            {t.timerLabel}: {formatDuration(elapsedSeconds)}
          </Text>
        </View>
      )}

      {/* Question navigator: green = answered, orange ring = flagged,
          filled = the one on screen. Tap to jump. */}
      <View style={styles.progressBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.progressDots}>
          {session.questions.map((qq, i) => {
            const answered = isAnswered(answers, qq.id);
            const active = i === currentIndex;
            const qFlagged = flagged.includes(qq.id);
            return (
              <Pressable
                key={qq.id}
                onPress={() => onSelect(i)}
                hitSlop={4}
                accessibilityLabel={`${t.questionProgress(i + 1, total)}${qFlagged ? `, ${t.flagged}` : ''}`}
                style={[
                  styles.progressDot,
                  answered && styles.progressDotAnswered,
                  qFlagged && styles.progressDotFlagged,
                  active && styles.progressDotActive,
                ]}
              >
                <Text style={[styles.progressDotText, active && styles.progressDotTextActive]}>{i + 1}</Text>
                {qFlagged ? <View style={styles.flagPip} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <GestureDetector gesture={swipeGesture}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <Animated.View style={[styles.card, questionAnimatedStyle]}>
            <View style={styles.cardHeader}>
              <View style={styles.indexRow}>
                <Text style={styles.questionIndex}>{t.questionProgress(currentIndex + 1, total)}</Text>
                <Text style={styles.pointsTag}>{t.points(q.points ?? 1)}</Text>
              </View>
              <Pressable
                onPress={() => onToggleFlag(q.id)}
                style={[styles.flagButton, isFlagged && styles.flagButtonOn]}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityState={{ selected: isFlagged }}
              >
                <Ionicons name={isFlagged ? 'flag' : 'flag-outline'} size={14} color={isFlagged ? colors.accent : colors.textMuted} />
                <Text style={[styles.flagText, isFlagged && { color: colors.accent }]}>{isFlagged ? t.flagged : t.flag}</Text>
              </Pressable>
            </View>
            {q.image_url ? (
              <View style={styles.questionRow}>
                <MathText text={q.prompt} color={colors.text} fontSize={19} bold style={styles.questionRowText} />
                <ResolvedImage url={q.image_url} style={styles.questionImage} containerStyle={styles.questionImage} resizeMode="contain" />
              </View>
            ) : (
              <MathText text={q.prompt} color={colors.text} fontSize={19} bold />
            )}

            {q.question_type === 'multiple_choice' && q.choices ? (
              <View style={styles.choices}>
                {orderedChoices(q).map(([key, label]) => {
                  const selected = answers[q.id] === key;
                  return (
                    <PressableScale
                      key={key}
                      scaleTo={0.98}
                      style={[styles.choiceRow, selected && styles.choiceRowSelected]}
                      onPress={() => onAnswer(q.id, key)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                    >
                      <View style={[styles.radio, selected && styles.radioOn]}>{selected ? <View style={styles.radioDot} /> : null}</View>
                      <MathText
                        text={label}
                        color={selected ? colors.primary : colors.text}
                        fontSize={styles.choiceText.fontSize}
                        bold={selected}
                        style={{ flex: 1 }}
                      />
                    </PressableScale>
                  );
                })}
              </View>
            ) : q.question_type === 'essay' ? (
              <View>
                <Text style={styles.essayNote}>{t.essayNote}</Text>
                <PhotoAnswer
                  attemptId={session.attempt_id}
                  questionId={q.id}
                  value={answers[q.id] ?? ''}
                  previewUri={photoPreviews[q.id] ?? null}
                  language={language}
                  onChange={(answer, preview) => onPhotoAnswer(q.id, answer, preview)}
                />
              </View>
            ) : (
              <TextInput
                style={styles.textInput}
                placeholder={t.answerPlaceholder}
                placeholderTextColor={colors.textFaint}
                value={answers[q.id] ?? ''}
                onChangeText={(v) => onAnswer(q.id, v)}
              />
            )}
          </Animated.View>
        </ScrollView>
      </GestureDetector>

      <View style={styles.navRow}>
        <Pressable
          style={[styles.navButton, currentIndex === 0 && styles.navButtonDisabled]}
          onPress={goPrev}
          disabled={currentIndex === 0}
        >
          <Text style={styles.navButtonText}>{t.prevButton}</Text>
        </Pressable>
        <PressableScale style={styles.navButtonPrimaryWrap} onPress={isLast ? onReview : goNext}>
          <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.navButtonPrimary}>
            <Text style={styles.navButtonPrimaryText}>{isLast ? t.reviewButton : t.nextButton}</Text>
          </LinearGradient>
        </PressableScale>
      </View>
    </View>
  );
}
