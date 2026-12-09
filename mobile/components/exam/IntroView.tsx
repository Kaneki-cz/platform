import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { PressableScale } from '@/components/motion';
import { colors, gradientBrand } from '@/constants/theme';
import { formatDuration, startAction } from '@/lib/exam';
import { FORWARD_CHEVRON } from '@/lib/rtl';
import type { ExamStatus } from '@/lib/types';

import type { ExamStrings } from './strings';
import { styles } from './styles';

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('ar-EG-u-nu-latn', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Before an attempt: the exam's rules, the start/resume button (or why it
 * can't start right now) and the student's past attempts. */
export function IntroView({
  t,
  status,
  timedOut,
  onStart,
  onOpenResult,
}: {
  t: ExamStrings;
  status: ExamStatus;
  timedOut: boolean;
  onStart: () => void;
  onOpenResult: (attemptId: string) => void;
}) {
  const resuming = !!status.in_progress_attempt_id;
  const canStart = status.can_start !== false;
  const history = status.history ?? [];
  // An attempt still waiting for the teacher to grade its essays: the main
  // action becomes "view it", and starting another attempt is a quieter
  // secondary option — "Retake" here read as if the attempt had failed.
  const { action, pendingAttemptId } = startAction(status);
  const startLabel = {
    resume: t.resumeButton,
    newAttempt: t.newAttemptButton,
    practiceAgain: t.practiceAgainButton,
    retake: t.retakeButton,
    start: t.startButton,
  }[action];
  const blockedText =
    status.blocked_reason === 'max_attempts'
      ? t.blockedMax
      : status.blocked_reason === 'cooldown' && status.next_attempt_at
        ? t.blockedCooldown(formatWhen(status.next_attempt_at))
        : status.blocked_reason === 'no_questions'
          ? t.blockedNoQuestions
          : null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.introContent}>
      {timedOut ? (
        <View style={styles.noticeBar}>
          <Ionicons name="alarm-outline" size={16} color={colors.accent} />
          <Text style={styles.noticeText}>{t.timeUp}</Text>
        </View>
      ) : null}

      <Animated.View entering={FadeInDown.duration(350)} style={styles.introCard}>
        <View style={styles.introIcon}>
          <Ionicons name="document-text-outline" size={26} color={colors.primary} />
        </View>
        {status.title ? <Text style={styles.introKicker}>{t.intro}</Text> : null}
        <Text style={styles.introTitle}>{status.title || t.intro}</Text>
        {status.passed ? <Text style={styles.introPassed}>{t.alreadyPassed(status.best_score_percent ?? 0)}</Text> : null}

        <View style={styles.rules}>
          {status.question_count ? <Rule icon="help-circle-outline" text={t.ruleQuestions(status.question_count)} /> : null}
          <Rule
            icon="timer-outline"
            text={status.time_limit_minutes ? t.ruleTime(status.time_limit_minutes) : t.ruleNoTime}
            highlight={!!status.time_limit_minutes}
          />
          <Rule
            icon="repeat-outline"
            text={
              status.max_attempts
                ? t.ruleAttempts(status.attempts_remaining ?? 0, status.max_attempts)
                : t.ruleUnlimited
            }
          />
        </View>

        {status.time_limit_minutes && canStart && !resuming ? <Text style={styles.timeWarning}>{t.timeWarning}</Text> : null}

        {pendingAttemptId ? (
          <>
            <View style={styles.pendingNotice}>
              <Ionicons name="hourglass-outline" size={16} color={colors.accent} />
              <Text style={styles.pendingNoticeText}>{t.pendingNotice}</Text>
            </View>
            <PressableScale style={styles.startWrap} onPress={() => onOpenResult(pendingAttemptId)}>
              <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.startButton}>
                <Text style={styles.startButtonText}>{t.viewPendingButton}</Text>
              </LinearGradient>
            </PressableScale>
            {canStart ? (
              <Pressable style={styles.secondaryStart} onPress={onStart} hitSlop={6} accessibilityRole="button">
                <Text style={styles.secondaryStartText}>{startLabel}</Text>
              </Pressable>
            ) : null}
          </>
        ) : canStart ? (
          <PressableScale style={styles.startWrap} onPress={onStart}>
            <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.startButton}>
              <Text style={styles.startButtonText}>{startLabel}</Text>
            </LinearGradient>
          </PressableScale>
        ) : blockedText ? (
          <View style={styles.blockedBox}>
            <Ionicons
              name={status.blocked_reason === 'cooldown' ? 'hourglass-outline' : 'lock-closed-outline'}
              size={16}
              color={colors.textMuted}
            />
            <Text style={styles.blockedText}>{blockedText}</Text>
          </View>
        ) : null}
      </Animated.View>

      {history.length > 0 ? (
        <Animated.View entering={FadeInDown.delay(120)} style={styles.historyCard}>
          <Text style={styles.historyTitle}>{t.historyTitle}</Text>
          {history.map((h, i) => (
            <Pressable
              key={h.attempt_id}
              style={[styles.historyRow, i > 0 && styles.historyRowBorder]}
              onPress={() => onOpenResult(h.attempt_id)}
              accessibilityRole="button"
              accessibilityLabel={`${t.historyRow(history.length - i)} — ${t.viewResult}`}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.historyLabel}>{t.historyRow(history.length - i)}</Text>
                <Text style={styles.historyMeta}>
                  {h.submitted_at ? formatWhen(h.submitted_at) : ''}
                  {h.duration_seconds != null ? ` · ${formatDuration(h.duration_seconds)}` : ''}
                  {h.auto_submitted ? ` · ${t.historyAuto}` : ''}
                </Text>
              </View>
              {h.pending_review ? (
                <View style={styles.historyPending}>
                  <Ionicons name="hourglass-outline" size={13} color={colors.accent} />
                  <Text style={styles.historyPendingText}>{t.historyPending}</Text>
                </View>
              ) : (
                <Text style={[styles.historyScore, { color: h.passed ? colors.success : colors.danger }]}>
                  {Math.round(h.score_percent ?? 0)}%
                </Text>
              )}
              <Ionicons name={FORWARD_CHEVRON} size={16} color={colors.textFaint} />
            </Pressable>
          ))}
        </Animated.View>
      ) : null}
    </ScrollView>
  );
}

function Rule({ icon, text, highlight }: { icon: keyof typeof Ionicons.glyphMap; text: string; highlight?: boolean }) {
  return (
    <View style={styles.rule}>
      <Ionicons name={icon} size={16} color={highlight ? colors.accent : colors.primary} />
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  );
}
