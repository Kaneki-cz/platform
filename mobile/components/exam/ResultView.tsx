import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { Celebration } from '@/components/Celebration';
import { ImageViewerModal } from '@/components/ImageViewerModal';
import { MathText } from '@/components/MathText';
import { PressableScale, ProgressRing, enterStagger, useCountUp } from '@/components/motion';
import { colors, fonts, gradientBrand } from '@/constants/theme';
import { formatDuration } from '@/lib/exam';
import type { ExamStartResult, ExamSubmitResult } from '@/lib/types';

import type { ExamStrings } from './strings';
import { styles } from './styles';

/** After submitting, or a past attempt opened from the intro: the score (or
 * "waiting for the teacher"), then every question with its marking. */
export function ResultView({
  t,
  result,
  session,
  timedOut,
  onRetry,
  onBack,
}: {
  t: ExamStrings;
  result: ExamSubmitResult;
  // The attempt just taken; null for a past attempt (prompts then come from the result).
  session: ExamStartResult | null;
  timedOut: boolean;
  onRetry: () => void;
  onBack: () => void;
}) {
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);
  const revealed = result.answers_revealed !== false;
  const pending = !!result.pending_review;
  const hasPoints = result.total_points != null && result.total_points !== result.total_count;
  const questionById = new Map((session?.questions ?? []).map((qq) => [qq.id, qq]));
  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {timedOut ? (
          <View style={styles.noticeBar}>
            <Ionicons name="alarm-outline" size={16} color={colors.accent} />
            <Text style={styles.noticeText}>{t.timeUp}</Text>
          </View>
        ) : null}
        {pending ? (
          <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.summary}>
            <View style={styles.pendingIcon}>
              <Ionicons name="hourglass-outline" size={34} color={colors.accent} />
            </View>
            <Text style={styles.pendingTitle}>{t.pendingTitle}</Text>
            <Text style={styles.summarySub}>{t.pendingBody}</Text>
            {result.earned_points != null && result.total_points != null ? (
              <Text style={styles.pendingSoFar}>{t.pendingSoFar(result.earned_points, result.total_points)}</Text>
            ) : null}
          </Animated.View>
        ) : null}
        {!pending ? (
        <Animated.View entering={ZoomIn.springify().damping(14)} style={styles.summary}>
          <ProgressRing percent={result.score_percent ?? 0} size={112} stroke={11}>
            <ScoreLabel percent={result.score_percent ?? 0} good={result.passed} />
          </ProgressRing>
          <Animated.Text
            entering={FadeInDown.delay(250)}
            style={[styles.summaryHeading, result.passed ? styles.summaryGood : styles.summaryBad]}
          >
            {hasPoints && result.earned_points != null
              ? t.resultPoints(result.earned_points, result.total_points!)
              : t.resultHeading(result.correct_count, result.total_count)}
          </Animated.Text>
          <Text style={styles.summarySub}>{t.resultDuration(formatDuration(result.duration_seconds))}</Text>
          <Animated.Text entering={FadeInDown.delay(400)} style={styles.summaryMessage}>
            {result.passed ? t.passMessage : t.failMessage}
          </Animated.Text>
          {!revealed ? (
            <View style={styles.hiddenNote}>
              <Ionicons name="lock-closed-outline" size={13} color={colors.textMuted} />
              <Text style={styles.hiddenNoteText}>{t.answersHidden}</Text>
            </View>
          ) : null}
          {result.passed ? <Celebration /> : null}
        </Animated.View>
        ) : null}

        {result.answers.map((a, index) => {
          const qq = questionById.get(a.question_id);
          const correctLabel =
            a.correct_answer != null && qq?.question_type === 'multiple_choice' && qq.choices
              ? qq.choices[a.correct_answer] ?? a.correct_answer
              : a.correct_answer;
          return (
            <Animated.View key={a.question_id} entering={enterStagger(index, 450)} style={styles.card}>
              <View style={styles.indexRow}>
                <Text style={styles.questionIndex}>{index + 1}.</Text>
                {a.pending_review ? (
                  <Text style={styles.pointsTag}>{t.points(a.points ?? 1)}</Text>
                ) : (
                  <Text style={[styles.pointsTag, { color: a.is_correct ? colors.success : colors.textMuted }]}>
                    {t.pointsOf(a.points_awarded ?? 0, a.points ?? 1)}
                  </Text>
                )}
              </View>
              {a.prompt || qq ? <MathText text={(a.prompt ?? qq?.prompt) as string} color={colors.text} fontSize={14} /> : null}
              <View style={styles.resultRow}>
                {a.pending_review ? (
                  <View style={styles.resultBadgeRow}>
                    <Ionicons name="hourglass-outline" size={15} color={colors.accent} />
                    <Text style={[styles.resultBadge, { color: colors.accent }]}>{t.pendingBadge}</Text>
                  </View>
                ) : (
                <View style={styles.resultBadgeRow}>
                  <Ionicons
                    name={a.is_correct ? 'checkmark-circle' : 'close-circle'}
                    size={16}
                    color={a.is_correct ? colors.success : colors.danger}
                  />
                  <Text style={[styles.resultBadge, a.is_correct ? styles.resultBadgeGood : styles.resultBadgeBad]}>
                    {a.question_type === 'essay' ? t.graded : a.is_correct ? t.correct : t.incorrect}
                  </Text>
                </View>
                )}
                {a.question_type === 'essay' && a.answer_image_url ? (
                  <Pressable onPress={() => setZoomUrl(a.answer_image_url ?? null)} accessibilityRole="imagebutton">
                    <Text style={styles.essayAnswerLabel}>{t.yourAnswer}</Text>
                    <Image source={{ uri: a.answer_image_url }} style={styles.answerPhoto} resizeMode="contain" />
                  </Pressable>
                ) : a.question_type === 'essay' && a.submitted_answer && !a.submitted_answer.startsWith('b2:') ? (
                  <View style={styles.essayAnswerBox}>
                    <Text style={styles.essayAnswerLabel}>{t.yourAnswer}</Text>
                    <Text style={styles.essayAnswerText}>{a.submitted_answer}</Text>
                  </View>
                ) : null}
                {a.teacher_comment ? (
                  <View style={styles.commentBox}>
                    <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.primary} />
                    <Text style={styles.commentText}>
                      <Text style={{ fontFamily: fonts.bold }}>{t.teacherComment} </Text>
                      {a.teacher_comment}
                    </Text>
                  </View>
                ) : null}
                {!a.is_correct && correctLabel && a.question_type !== 'essay' ? (
                  <View style={styles.correctAnswerRow}>
                    <Text style={styles.correctAnswer}>{t.correctAnswer}</Text>
                    <MathText text={correctLabel} color={colors.success} fontSize={13} style={{ flexShrink: 1 }} />
                  </View>
                ) : null}
                {a.explanation ? (
                  <MathText text={a.explanation} color={colors.textMuted} fontSize={13} style={styles.explanation} />
                ) : null}
              </View>
            </Animated.View>
          );
        })}

        <View style={styles.resultActions}>
          {!result.passed && !pending ? (
            // Back to the intro, which knows whether a retake is allowed
            // right now (attempt limit / cooldown).
            <Pressable style={styles.retakeWrap} onPress={onRetry}>
              <Text style={styles.retakeText}>{t.tryAgainButton}</Text>
            </Pressable>
          ) : null}
          <PressableScale style={styles.backWrap} onPress={onBack}>
            <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.backButton}>
              <Text style={styles.backButtonText}>{t.backButton}</Text>
            </LinearGradient>
          </PressableScale>
        </View>
      </ScrollView>
      <ImageViewerModal visible={!!zoomUrl} url={zoomUrl} onClose={() => setZoomUrl(null)} />
    </View>
  );
}

/** The big number inside the result ring — counts up alongside the ring's sweep. */
function ScoreLabel({ percent, good }: { percent: number; good: boolean }) {
  const shown = useCountUp(Math.round(percent), 1300);
  return <Text style={[styles.scoreValue, { color: good ? colors.success : colors.text }]}>{shown}%</Text>;
}
