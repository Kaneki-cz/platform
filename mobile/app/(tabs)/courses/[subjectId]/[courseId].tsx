import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { ApiError, getCourse, listProgress, redeemLessonCode } from '@/lib/api';
import { ResolvedImage } from '@/components/ResolvedImage';
import { useLanguage } from '@/context/LanguageContext';
import { cardShadow, colors, fonts, gradientBrand, radius, spacing } from '@/constants/theme';
import { examCardState } from '@/lib/exam';
import type { CourseDetail, ExamSummary, Lesson } from '@/lib/types';

// The chapter/lecture list interleaves standalone exams with lessons by
// order_index (both share the same numbering space — see
// backend/app/models/exam.py) — this is the merged item type the FlatList
// below actually renders.
type TimelineItem =
  | { kind: 'lesson'; lesson: Lesson; lessonIndex: number }
  | { kind: 'exam'; exam: ExamSummary };

const STRINGS = {
  ar: {
    chapterProgress: (percent: number) => `تقدم الفصل: ${percent}%`,
    empty: 'مفيش محاضرات في الفصل ده لسه.',
    locked: 'مقفولة',
    lockedTitle: 'المحاضرة دي مقفولة',
    lockedMessage: 'لازم تعدي كويز المحاضرة اللي قبلها بنسبة 75% على الأقل عشان تفتح.',
    requiresCode: 'محتاجة كود',
    redeemButton: '🔑 فتح بكود',
    redeemTitle: 'أدخل كود الفتح',
    redeemSubtitle: (title: string) => `عشان تفتح "${title}"`,
    redeemPlaceholder: 'مثال: 7F3K-9QRT',
    redeemSubmit: 'فتح',
    redeemCancel: 'إلغاء',
    redeemInvalid: 'الكود ده مش صح. راجعه وحاول تاني.',
    redeemUsed: 'الكود ده مستخدم قبل كده.',
    redeemGenericError: 'حصلت مشكلة. حاول تاني.',
    lockedByExamTitle: 'محتاج تعدي امتحان الأول',
    lockedByExamMessage: 'لازم تعدي الامتحان اللي قبل المحاضرة دي بنسبة النجاح المطلوبة الأول.',
    lockedByExamBadge: 'امتحان مطلوب',
    examBadge: 'امتحان',
    examQuestionCount: (n: number) => `${n} سؤال`,
    examPassed: 'ناجح ✓',
    examStart: 'ابدأ الامتحان',
    examRetake: 'أعد المحاولة',
    examResume: 'كمّل الامتحان',
    examPending: 'مستني التصحيح',
    lectureN: (n: number) => `المحاضرة ${n}`,
    statusDone: 'خلصتها',
    statusProgress: (p: number) => `شغال فيها · ${p}%`,
    statusStart: 'ابدأ المحاضرة',
    statusNext: 'المحاضرة الجاية',
  },
  en: {
    chapterProgress: (percent: number) => `Chapter progress: ${percent}%`,
    empty: 'No lectures in this chapter yet.',
    locked: 'Locked',
    lockedTitle: 'This lecture is locked',
    lockedMessage: 'Pass the previous lecture’s quiz with at least 75% to unlock it.',
    requiresCode: 'Needs a code',
    redeemButton: '🔑 Unlock with a code',
    redeemTitle: 'Enter your unlock code',
    redeemSubtitle: (title: string) => `To unlock "${title}"`,
    redeemPlaceholder: 'e.g. 7F3K-9QRT',
    redeemSubmit: 'Unlock',
    redeemCancel: 'Cancel',
    redeemInvalid: "That code isn't valid. Double-check it and try again.",
    redeemUsed: 'That code has already been used.',
    redeemGenericError: 'Something went wrong. Please try again.',
    lockedByExamTitle: 'Pass an earlier exam first',
    lockedByExamMessage: 'You need to pass the exam before this lecture with the required score first.',
    lockedByExamBadge: 'Exam required',
    examBadge: 'Exam',
    examQuestionCount: (n: number) => `${n} question${n === 1 ? '' : 's'}`,
    examPassed: 'Passed ✓',
    examStart: 'Start exam',
    examRetake: 'Retake',
    examResume: 'Resume exam',
    examPending: 'Waiting for grading',
    lectureN: (n: number) => `Lecture ${n}`,
    statusDone: 'Done',
    statusProgress: (p: number) => `In progress · ${p}%`,
    statusStart: 'Start lecture',
    statusNext: 'Up next',
  },
};

export default function ChapterLecturesScreen() {
  const { courseId } = useLocalSearchParams<{ subjectId: string; courseId: string }>();
  const router = useRouter();
  const { language } = useLanguage();
  const t = STRINGS[language];
  const [course, setCourse] = useState<CourseDetail | null>(null);
  const [progressByLesson, setProgressByLesson] = useState<Record<string, number>>({});
  // The lecture currently being unlocked via the code prompt below — null
  // means the modal is closed. Separate from `locked` (the quiz-sequence
  // lock): a code-gated lecture can need unlocking regardless of quiz
  // progress, see requires_code/code_unlocked on lib/types.ts's Lesson.
  const [redeemTarget, setRedeemTarget] = useState<{ lessonId: string; title: string } | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);

  const reload = useCallback(() => {
    if (!courseId) return;
    getCourse(courseId).then(setCourse).catch(() => {});
  }, [courseId]);

  // useFocusEffect (not useEffect) so a lecture added/edited elsewhere, or
  // progress made in a lecture, shows up here without a full app reload.
  useFocusEffect(
    useCallback(() => {
      reload();
      listProgress()
        .then((entries) => {
          const byLesson: Record<string, number> = {};
          entries.forEach((p) => {
            byLesson[p.lesson_id] = p.completion_percent;
          });
          setProgressByLesson(byLesson);
        })
        .catch(() => {});
    }, [reload]),
  );

  const closeRedeemModal = () => {
    setRedeemTarget(null);
    setCodeInput('');
    setRedeemError(null);
  };

  const onSubmitCode = async () => {
    if (!codeInput.trim() || redeeming) return;
    setRedeeming(true);
    setRedeemError(null);
    try {
      await redeemLessonCode(codeInput.trim());
      // Re-fetch rather than patch the single lesson locally — a redeemed
      // code can only ever unlock the ONE lecture it was generated for
      // (enforced server-side), but re-fetching is what keeps this screen
      // honest about that instead of assuming it client-side.
      reload();
      closeRedeemModal();
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        setRedeemError(t.redeemInvalid);
      } else if (e instanceof ApiError && e.status === 409) {
        setRedeemError(t.redeemUsed);
      } else {
        setRedeemError(t.redeemGenericError);
      }
    } finally {
      setRedeeming(false);
    }
  };

  const timeline: TimelineItem[] = useMemo(() => {
    if (!course) return [];
    const items: TimelineItem[] = [
      ...course.lessons.map((lesson, lessonIndex): TimelineItem => ({ kind: 'lesson', lesson, lessonIndex })),
      ...course.exams.map((exam): TimelineItem => ({ kind: 'exam', exam })),
    ];
    const orderOf = (item: TimelineItem) => (item.kind === 'lesson' ? item.lesson.order_index : item.exam.order_index);
    return items.sort((a, b) => orderOf(a) - orderOf(b));
  }, [course]);

  if (!course) return null;

  const lessonPercents = course.lessons.map((l) => progressByLesson[l.id] ?? 0);
  const chapterPercent = lessonPercents.length
    ? Math.round(lessonPercents.reduce((sum, p) => sum + p, 0) / lessonPercents.length)
    : 0;

  const lessonState = (index: number) => {
    const lessonItem = course.lessons[index];
    const percent = progressByLesson[lessonItem.id] ?? 0;
    // Locked until the lecture right before it has its segment quizzes
    // cleared (LessonOut.quiz_passed, computed server-side per student);
    // the first lecture in a chapter is never locked by this rule.
    const locked = index > 0 && !course.lessons[index - 1].quiz_passed;
    // An earlier standalone exam not passed yet (Lesson.locked_by_exam,
    // already accounts for exempt_from_exam_gate). Beats the code gate:
    // no point redeeming a code for a lecture still blocked by an exam.
    const examLocked = !locked && lessonItem.locked_by_exam;
    // The teacher generated codes for this lecture and this student hasn't
    // redeemed one (requires_code/code_unlocked on lib/types.ts's Lesson).
    const codeLocked = !locked && !examLocked && lessonItem.requires_code && !lessonItem.code_unlocked;
    return { percent, locked, examLocked, codeLocked, anyLocked: locked || examLocked || codeLocked };
  };
  // The first open lecture the student hasn't finished — highlighted as
  // "up next" so it's obvious where to continue.
  const nextLessonId = course.lessons.find((_, i) => {
    const st = lessonState(i);
    return !st.anyLocked && st.percent < 100;
  })?.id;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>{course.title}</Text>
      {course.description ? <Text style={styles.description}>{course.description}</Text> : null}
      {course.lessons.length ? (
        <View style={styles.progressBlock}>
          <Text style={styles.chapterProgress}>{t.chapterProgress(chapterPercent)}</Text>
          <View style={styles.progressTrack}>
            {/* Gradient fill (2026 redesign pass) instead of a flat cyan bar —
                matches the app's signature gradient used everywhere else
                (tab bar, avatars, course badges). Purely visual: the same
                chapterPercent width drives it as before. */}
            <LinearGradient
              colors={gradientBrand}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={[styles.progressFill, { width: `${chapterPercent}%` }]}
            />
          </View>
        </View>
      ) : null}

      <FlatList
        data={timeline}
        keyExtractor={(item) => (item.kind === 'lesson' ? item.lesson.id : `exam-${item.exam.id}`)}
        contentContainerStyle={{ paddingTop: spacing.lg, paddingBottom: spacing.xl }}
        renderItem={({ item, index: row }) => {
          // A vertical timeline: a rail of status dots joined by a line, so
          // the order, what's done and what's locked read at a glance —
          // instead of a grid of look-alike poster cards.
          const rail = (node: React.ReactNode) => (
            <View style={styles.rail}>
              <View style={[styles.railLine, row === 0 && styles.railLineHidden]} />
              {node}
              <View style={[styles.railLine, row === timeline.length - 1 && styles.railLineHidden]} />
            </View>
          );

          if (item.kind === 'exam') {
            const exam = item.exam;
            return (
              <View style={styles.timelineRow}>
                {rail(
                  <View style={[styles.node, styles.nodeExam, exam.passed && styles.nodeDone]}>
                    <Ionicons name={exam.passed ? 'checkmark' : 'document-text'} size={18} color={exam.passed ? colors.background : colors.onPrimary} />
                  </View>,
                )}
                <Pressable
                  style={({ pressed }) => [styles.rowCard, styles.examCard, pressed && styles.rowCardPressed]}
                  onPress={() => router.push(`/exams/${exam.id}`)}
                >
                  <Text style={styles.examLabel}>{t.examBadge}</Text>
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {exam.title}
                  </Text>
                  <Text style={[styles.rowStatus, { color: exam.passed ? colors.success : colors.accent }]}>
                    {t.examQuestionCount(exam.question_count)} ·{' '}
                    {
                      {
                        passed: t.examPassed,
                        resume: t.examResume,
                        pending: t.examPending,
                        retake: t.examRetake,
                        start: t.examStart,
                      }[examCardState(exam)]
                    }
                  </Text>
                </Pressable>
              </View>
            );
          }

          const { lesson: lessonItem, lessonIndex: index } = item;
          const { percent, locked, examLocked, codeLocked, anyLocked } = lessonState(index);
          const done = percent >= 100;
          const isNext = lessonItem.id === nextLessonId;
          const statusText = locked
            ? t.locked
            : examLocked
              ? t.lockedByExamBadge
              : codeLocked
                ? t.requiresCode
                : done
                  ? t.statusDone
                  : percent > 0
                    ? t.statusProgress(percent)
                    : isNext
                      ? t.statusNext
                      : t.statusStart;
          const statusColor = anyLocked ? colors.textFaint : done ? colors.success : colors.primary;
          return (
            <View style={styles.timelineRow}>
              {rail(
                <View style={[styles.node, done && styles.nodeDone, anyLocked && styles.nodeLocked, isNext && styles.nodeNext]}>
                  {done ? (
                    <Ionicons name="checkmark" size={18} color={colors.background} />
                  ) : anyLocked ? (
                    <Ionicons name={examLocked ? 'document-text-outline' : codeLocked ? 'key-outline' : 'lock-closed'} size={15} color={colors.textFaint} />
                  ) : (
                    <Text style={[styles.nodeText, isNext && styles.nodeTextNext]}>{index + 1}</Text>
                  )}
                </View>,
              )}
              <Pressable
                style={({ pressed }) => [
                  styles.rowCard,
                  isNext && styles.rowCardNext,
                  anyLocked && styles.rowCardLocked,
                  pressed && !anyLocked && styles.rowCardPressed,
                ]}
                onPress={() => {
                  if (locked) {
                    Alert.alert(t.lockedTitle, t.lockedMessage);
                  } else if (examLocked) {
                    Alert.alert(t.lockedByExamTitle, t.lockedByExamMessage);
                  } else if (codeLocked) {
                    setRedeemTarget({ lessonId: lessonItem.id, title: lessonItem.title });
                  } else {
                    router.push(`/lessons/${lessonItem.id}`);
                  }
                }}
              >
                <View style={styles.rowInner}>
                  {lessonItem.cover_image_url ? (
                    <ResolvedImage
                      url={lessonItem.cover_image_url}
                      style={styles.rowThumb}
                      containerStyle={styles.rowThumb}
                      resizeMode="cover"
                    />
                  ) : null}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowKicker}>{t.lectureN(index + 1)}</Text>
                    <Text style={[styles.rowTitle, anyLocked && styles.rowTitleLocked]} numberOfLines={2}>
                      {lessonItem.title}
                    </Text>
                    <Text style={[styles.rowStatus, { color: statusColor }]}>{statusText}</Text>
                    {!anyLocked && percent > 0 && !done ? (
                      <View style={styles.rowTrack}>
                        <View style={[styles.rowFill, { width: `${percent}%` }]} />
                      </View>
                    ) : null}
                  </View>
                </View>
              </Pressable>
            </View>
          );
        }}
        ListEmptyComponent={<Text style={styles.empty}>{t.empty}</Text>}
      />

      <Modal visible={redeemTarget !== null} transparent animationType="fade" onRequestClose={closeRedeemModal}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t.redeemTitle}</Text>
            {redeemTarget ? <Text style={styles.modalSubtitle}>{t.redeemSubtitle(redeemTarget.title)}</Text> : null}
            <TextInput
              style={styles.modalInput}
              placeholder={t.redeemPlaceholder}
              placeholderTextColor={colors.textFaint}
              autoCapitalize="characters"
              autoCorrect={false}
              value={codeInput}
              onChangeText={(v) => {
                setCodeInput(v);
                setRedeemError(null);
              }}
              editable={!redeeming}
            />
            {redeemError ? <Text style={styles.modalError}>{redeemError}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable style={styles.modalCancelButton} onPress={closeRedeemModal} disabled={redeeming}>
                <Text style={styles.modalCancelText}>{t.redeemCancel}</Text>
              </Pressable>
              <Pressable
                onPress={onSubmitCode}
                disabled={redeeming || !codeInput.trim()}
                style={[styles.modalSubmitWrap, (redeeming || !codeInput.trim()) && styles.modalSubmitWrapDisabled]}
              >
                <LinearGradient
                  colors={gradientBrand}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.modalSubmitButton}
                >
                  {redeeming ? (
                    <ActivityIndicator color={colors.onPrimary} size="small" />
                  ) : (
                    <Text style={styles.modalSubmitText}>{t.redeemSubmit}</Text>
                  )}
                </LinearGradient>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const NODE = 34;

const styles = StyleSheet.create({
  timelineRow: { flexDirection: 'row', alignItems: 'stretch', gap: spacing.md },
  rail: { width: NODE, alignItems: 'center' },
  railLine: { flex: 1, width: 2, backgroundColor: colors.border, minHeight: 10 },
  railLineHidden: { backgroundColor: 'transparent' },
  node: {
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.border,
  },
  nodeDone: { backgroundColor: colors.success, borderColor: colors.success },
  nodeLocked: { backgroundColor: colors.surfaceAlt, borderColor: colors.surfaceAlt },
  nodeNext: { borderColor: colors.primary, backgroundColor: `${colors.primary}22` },
  nodeExam: { backgroundColor: colors.accent, borderColor: colors.accent },
  nodeText: { color: colors.textMuted, fontFamily: fonts.bold, fontSize: 14 },
  nodeTextNext: { color: colors.primary },
  rowCard: {
    flex: 1,
    marginVertical: spacing.xs + 2,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowCardNext: { borderColor: colors.primary },
  rowCardLocked: { opacity: 0.7 },
  rowCardPressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  examCard: { backgroundColor: `${colors.accent}14`, borderColor: `${colors.accent}66` },
  examLabel: { color: colors.accent, fontFamily: fonts.bold, fontSize: 12, marginBottom: 2 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowThumb: { width: 56, height: 56, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  rowKicker: { color: colors.textFaint, fontFamily: fonts.medium, fontSize: 12 },
  rowTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 15, marginTop: 2 },
  rowTitleLocked: { color: colors.textMuted },
  rowStatus: { fontFamily: fonts.semiBold, fontSize: 12.5, marginTop: 4 },
  rowTrack: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceAlt, marginTop: 6, overflow: 'hidden' },
  rowFill: { height: '100%', borderRadius: 2, backgroundColor: colors.primary },
  container: { flex: 1, backgroundColor: colors.background, padding: spacing.xl },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  description: { color: colors.textMuted, marginTop: spacing.sm },
  progressBlock: { marginTop: spacing.md },
  chapterProgress: { color: colors.primary, fontWeight: '600', fontSize: 13, marginBottom: 6 },
  progressTrack: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.border,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  // --- Poster-style lecture/exam grid (2026 pass) — replaces the old flat
  // row list with the same cover-art card treatment the chapter grid one
  // level up already uses, so a lecture with a cover image shows it the same
  // way a chapter does, and the whole app feels like one consistent design
  // language instead of the "chapters get posters, lectures get plain rows"
  // split it had before. ----------------------------------------------------
  // No longer needed for sizing (aspectRatio above already scales correctly
  // at any card width) — kept as a harmless no-op so the `isWide &&
  // styles.posterCoverWrapWide` call sites don't need touching.
  posterCoverWrapWide: {},
  // Fallback tile for a lecture with no cover image yet.
  // Dark tint + a single icon over the whole cover, replacing the old
  // beside-the-title lock row — reads at a glance even in a small poster.
  // Distinct amber tone from the plain quiz-sequence lock above — "needs an
  // action from you" (redeem a code) reads differently from "wait until you
  // clear the previous quiz".

  empty: { color: colors.textFaint, textAlign: 'center', marginTop: 40 },

  // --- Standalone exam poster — a dashed accent border + a big icon instead
  // of cover art (exams have no image of their own) keeps it visually
  // distinct from a lecture card while still sitting in the same grid. -----

  // --- Redeem-a-code modal (RN's Alert.prompt is iOS-only, so this app —
  // Android-first — needs its own small dialog instead). ---------------
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 15, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    ...cardShadow,
  },
  modalTitle: { color: colors.text, fontSize: 17, fontWeight: '700' },
  modalSubtitle: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  modalInput: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingVertical: 12,
    paddingHorizontal: spacing.lg,
    fontSize: 16,
    letterSpacing: 1,
    textAlign: 'center',
    color: colors.text,
    backgroundColor: colors.surfaceAlt,
  },
  modalError: { color: colors.danger, fontSize: 12, marginTop: spacing.sm, textAlign: 'center' },
  modalActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  modalCancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { color: colors.textMuted, fontWeight: '600' },
  modalSubmitWrap: { flex: 1 },
  modalSubmitWrapDisabled: { opacity: 0.5 },
  modalSubmitButton: { borderRadius: radius.pill, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  modalSubmitText: { color: colors.onPrimary, fontWeight: '700' },
});
