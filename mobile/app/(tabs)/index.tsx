import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { PressableScale, ProgressRing, Skeleton, enterStagger, useCountUp } from '@/components/motion';
import { ResolvedImage } from '@/components/ResolvedImage';
import { getProgressSummary, listCourses, listProgress } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { cardShadow, colors, fonts, gradientBrand, radius, spacing } from '@/constants/theme';
import type { Course, ProgressEntry, ProgressSummary } from '@/lib/types';
import { FORWARD_CHEVRON } from '@/lib/rtl';

const STRINGS = {
  ar: {
    welcome: (name?: string) => `أهلاً بيك${name ? ` يا ${name.split(' ')[0]}` : ''}`,
    subtitle: 'يلا نكمّل من مكان ما وقفت',
    overall: 'التقدم الكلي',
    completed: 'دروس خلصتها',
    inProgress: 'دروس شغال فيها',
    chapters: 'فصول متاحة',
    continueLearning: 'كمّل التعلم',
    empty: 'مفيش كورسات لسه — تابعنا قريب.',
    emptyTitle: 'يلا نبدأ',
    emptyBody: 'اختار المادة والمدرس وصفّك من صفحة الكورسات. أول ما تبدأ أول محاضرة، فصولك وتقدّمك هيظهروا هنا.',
    emptyStep1: 'افتح الكورسات واختار المادة',
    emptyStep2: 'اختار المدرس والصف الدراسي',
    emptyStep3: 'ابدأ أول محاضرة',
    emptyButton: 'تصفّح الكورسات',
    streakActive: (n: number) => `${n} يوم ورا بعض`,
    streakKeep: (n: number) => `ذاكر النهارده عشان تحافظ على ${n} يوم`,
    streakStart: 'ابدأ سلسلة أيام مذاكرة النهارده',
    lessonsOf: (done: number, total: number) => `${done} من ${total} درس`,
  },
  en: {
    welcome: (name?: string) => `Welcome back${name ? `, ${name.split(' ')[0]}` : ''}`,
    subtitle: 'Pick up right where you left off',
    overall: 'Overall',
    completed: 'Lessons done',
    inProgress: 'In progress',
    chapters: 'Chapters',
    continueLearning: 'Continue learning',
    empty: 'No courses yet — check back soon.',
    emptyTitle: "Let's get started",
    emptyBody: 'Pick your subject, teacher and grade from Courses. Once you start your first lecture, your chapters and progress show up here.',
    emptyStep1: 'Open Courses and pick a subject',
    emptyStep2: 'Choose your teacher and grade',
    emptyStep3: 'Start your first lecture',
    emptyButton: 'Browse courses',
    streakActive: (n: number) => `${n}-day streak`,
    streakKeep: (n: number) => `Study today to keep your ${n}-day streak`,
    streakStart: 'Start a study streak today',
    lessonsOf: (done: number, total: number) => `${done}/${total} lessons`,
  },
};

// A lesson counts as "done" from here up — the player marks progress in
// steps, so a fully-watched lesson can land a hair under 100.
const DONE_THRESHOLD = 90;

export default function HomeScreen() {
  const { user } = useAuth();
  const { language } = useLanguage();
  const t = STRINGS[language];
  const router = useRouter();
  const [courses, setCourses] = useState<Course[] | null>(null);
  const [progress, setProgress] = useState<ProgressEntry[]>([]);
  // null until loaded, or when the server doesn't have the summary endpoint
  // yet — the screen then falls back to the per-lesson numbers above.
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [c, p, s] = await Promise.all([listCourses(), listProgress(), getProgressSummary().catch(() => null)]);
    setCourses(c);
    setProgress(p);
    setSummary(s);
  }, []);

  // Re-fetch every time this tab gains focus, not just on first mount —
  // otherwise content added elsewhere (e.g. a new course from the admin
  // screens) stays invisible here until the whole app is reloaded.
  useFocusEffect(
    useCallback(() => {
      load().catch(() => {
        // Leave whatever was already shown; only drop the skeleton.
        setCourses((prev) => prev ?? []);
      });
    }, [load]),
  );

  // With the summary: progress across every lesson in every course (unwatched
  // ones count as 0). Without it: the average over lessons opened so far.
  const totalLessons = summary?.courses.reduce((n, c) => n + c.lesson_count, 0) ?? 0;
  const overallCompletion =
    summary && totalLessons > 0
      ? Math.round(summary.courses.reduce((sum, c) => sum + c.percent * c.lesson_count, 0) / totalLessons)
      : progress.length
        ? Math.round(progress.reduce((sum, p) => sum + p.completion_percent, 0) / progress.length)
        : 0;
  const courseProgress = new Map((summary?.courses ?? []).map((c) => [c.course_id, c]));
  const doneCount = progress.filter((p) => p.completion_percent >= DONE_THRESHOLD).length;
  const inProgressCount = progress.filter((p) => p.completion_percent > 0 && p.completion_percent < DONE_THRESHOLD).length;

  // No chapters at all yet (usually: not enrolled with a teacher) — a 0%
  // ring and three zeros said nothing; show what to do instead.
  const isEmpty = courses !== null && courses.length === 0;

  const header = (
    <View>
      <Animated.View entering={FadeInDown.duration(450)}>
        <Text style={styles.greeting}>{t.welcome(user?.full_name ?? undefined)}</Text>
        <Text style={styles.subtitle}>{t.subtitle}</Text>
        {summary ? <StreakChip t={t} days={summary.streak_days} activeToday={summary.active_today} /> : null}
      </Animated.View>

      {isEmpty ? null : (
      <>
      <Animated.View entering={FadeInDown.delay(80).springify().damping(16)} style={styles.hero}>
        <LinearGradient
          colors={[`${gradientBrand[0]}22`, `${gradientBrand[1]}10`, 'transparent']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <ProgressRing percent={overallCompletion}>
          <RingLabel percent={overallCompletion} caption={t.overall} />
        </ProgressRing>
        <View style={styles.stats}>
          <Stat value={doneCount} label={t.completed} color={colors.success} />
          <Stat value={inProgressCount} label={t.inProgress} color={colors.accent} />
          <Stat value={courses?.length ?? 0} label={t.chapters} color={colors.primary} />
        </View>
      </Animated.View>

      <Animated.Text entering={FadeIn.delay(200)} style={styles.sectionTitle}>
        {t.continueLearning}
      </Animated.Text>
      </>
      )}
    </View>
  );

  if (courses === null) {
    return (
      <View style={styles.container}>
        <View style={styles.listContent}>
          <Skeleton style={{ height: 26, width: '60%', marginBottom: 8 }} />
          <Skeleton style={{ height: 14, width: '45%', marginBottom: spacing.xl }} />
          <Skeleton style={{ height: 124, borderRadius: radius.lg + 4, marginBottom: spacing.xl }} />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} style={{ height: 76, borderRadius: radius.lg, marginBottom: spacing.sm }} />
          ))}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <FlatList
        data={courses}
        keyExtractor={(c) => c.id}
        ListHeaderComponent={header}
        contentContainerStyle={styles.listContent}
        refreshControl={
          <RefreshControl
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.surface}
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await load().catch(() => {});
              setRefreshing(false);
            }}
          />
        }
        renderItem={({ item, index }) => (
          <Animated.View entering={enterStagger(index, 220)}>
            <PressableScale
              style={styles.courseCard}
              onPress={() => router.push(`/(tabs)/courses/${item.subject_id}/${item.id}`)}
            >
              <ResolvedImage
                url={item.cover_image_url}
                style={styles.thumb}
                containerStyle={styles.thumb}
                resizeMode="contain"
                fallback={
                  <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.thumb}>
                    <Text style={styles.thumbLetter}>{item.title.trim().charAt(0).toUpperCase()}</Text>
                  </LinearGradient>
                }
              />
              <View style={styles.courseBody}>
                <Text style={styles.courseTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                {item.grade_level ? (
                  <View style={styles.gradePill}>
                    <Text style={styles.courseMeta}>{item.grade_level}</Text>
                  </View>
                ) : null}
                {courseProgress.get(item.id)?.lesson_count ? (
                  <CourseBar t={t} progress={courseProgress.get(item.id)!} />
                ) : null}
              </View>
              <Ionicons name={FORWARD_CHEVRON} size={20} color={colors.primary} />
            </PressableScale>
          </Animated.View>
        )}
        ListEmptyComponent={
          <Animated.View entering={FadeInDown.delay(100)} style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="rocket-outline" size={28} color={colors.primary} />
            </View>
            <Text style={styles.emptyTitle}>{t.emptyTitle}</Text>
            <Text style={styles.emptyBody}>{t.emptyBody}</Text>
            {[t.emptyStep1, t.emptyStep2, t.emptyStep3].map((step, i) => (
              <View key={step} style={styles.emptyStep}>
                <View style={styles.emptyStepNum}>
                  <Text style={styles.emptyStepNumText}>{i + 1}</Text>
                </View>
                <Text style={styles.emptyStepText}>{step}</Text>
              </View>
            ))}
            <PressableScale style={styles.emptyButtonWrap} onPress={() => router.push('/courses')}>
              <LinearGradient colors={gradientBrand} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.emptyButton}>
                <Text style={styles.emptyButtonText}>{t.emptyButton}</Text>
              </LinearGradient>
            </PressableScale>
          </Animated.View>
        }
      />
    </View>
  );
}

function StreakChip({ t, days, activeToday }: { t: (typeof STRINGS)['en']; days: number; activeToday: boolean }) {
  const lit = days > 0 && activeToday;
  const text = days === 0 ? t.streakStart : activeToday ? t.streakActive(days) : t.streakKeep(days);
  return (
    <Animated.View entering={FadeIn.delay(300)} style={[styles.streakChip, lit && styles.streakChipLit]}>
      <Ionicons name={lit ? 'flame' : 'flame-outline'} size={15} color={lit ? colors.accent : colors.textMuted} />
      <Text style={[styles.streakText, lit && { color: colors.accent }]}>{text}</Text>
    </Animated.View>
  );
}

function CourseBar({ t, progress }: { t: (typeof STRINGS)['en']; progress: { percent: number; completed_count: number; lesson_count: number } }) {
  const pct = Math.max(0, Math.min(100, progress.percent));
  return (
    <View style={styles.courseBarRow}>
      <View style={styles.courseBarTrack}>
        <View style={[styles.courseBarFill, { width: `${pct}%` }]} />
      </View>
      <Text style={styles.courseBarText}>{t.lessonsOf(progress.completed_count, progress.lesson_count)}</Text>
    </View>
  );
}

function RingLabel({ percent, caption }: { percent: number; caption: string }) {
  const shown = useCountUp(percent, 1300);
  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={styles.ringValue}>{shown}%</Text>
      <Text style={styles.ringCaption}>{caption}</Text>
    </View>
  );
}

function Stat({ value, label, color }: { value: number; label: string; color: string }) {
  const shown = useCountUp(value);
  return (
    <View style={styles.stat}>
      <View style={[styles.statDot, { backgroundColor: color }]} />
      <Text style={styles.statValue}>{shown}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  // The tab bar sits below the screen in the layout (not over it), so only
  // normal breathing room is needed at the bottom.
  listContent: { padding: spacing.xl, paddingBottom: spacing.xxl },
  greeting: { fontSize: 24, fontFamily: fonts.bold, color: colors.text },
  subtitle: { color: colors.textMuted, marginTop: 2, fontFamily: fonts.regular },

  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    marginTop: spacing.xl,
    marginBottom: spacing.xxl,
    padding: spacing.lg,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: `${colors.violet}33`,
    overflow: 'hidden',
    ...cardShadow,
  },
  ringValue: { fontSize: 20, fontFamily: fonts.bold, color: colors.text, lineHeight: 26 },
  ringCaption: { fontSize: 10, fontFamily: fonts.medium, color: colors.textMuted, lineHeight: 14 },
  stats: { flex: 1, gap: spacing.sm },
  stat: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statDot: { width: 8, height: 8, borderRadius: 4 },
  statValue: { fontSize: 16, fontFamily: fonts.bold, color: colors.text, minWidth: 26 },
  statLabel: { flex: 1, fontSize: 12.5, fontFamily: fonts.regular, color: colors.textMuted },

  sectionTitle: { fontSize: 17, fontFamily: fonts.semiBold, marginBottom: spacing.md, color: colors.text },
  courseCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    paddingRight: spacing.lg,
    marginBottom: spacing.sm,
    ...cardShadow,
  },
  // 16:9 — the same ratio the admin cover-crop tool exports.
  thumb: {
    width: 96,
    height: 54,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbLetter: { color: colors.onPrimary, fontSize: 22, fontFamily: fonts.bold },
  courseBody: { flex: 1 },
  courseBarRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 6 },
  courseBarTrack: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  courseBarFill: { height: 5, borderRadius: 3, backgroundColor: colors.primary },
  courseBarText: { color: colors.textMuted, fontSize: 11, fontFamily: fonts.medium, fontVariant: ['tabular-nums'] },
  streakChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    marginTop: spacing.sm,
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  streakChipLit: { borderColor: `${colors.accent}66`, backgroundColor: `${colors.accent}14` },
  streakText: { color: colors.textMuted, fontSize: 12.5, fontFamily: fonts.semiBold },
  courseTitle: { fontSize: 15, fontFamily: fonts.semiBold, color: colors.text },
  gradePill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent + '1F', // faint accent tint
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    marginTop: 4,
  },
  courseMeta: { color: colors.accent, fontSize: 11.5, fontFamily: fonts.semiBold },
  chevron: { fontSize: 22, fontFamily: fonts.bold, color: colors.primary },
  emptyCard: {
    marginTop: spacing.lg,
    padding: spacing.xl,
    borderRadius: radius.lg + 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: `${colors.primary}1F`,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  emptyTitle: { color: colors.text, fontFamily: fonts.bold, fontSize: 19, marginBottom: spacing.xs },
  emptyBody: { color: colors.textMuted, fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 22, textAlign: 'center', marginBottom: spacing.lg },
  emptyStep: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, alignSelf: 'stretch', marginBottom: spacing.sm },
  emptyStepNum: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  emptyStepNumText: { color: colors.primary, fontFamily: fonts.bold, fontSize: 13 },
  emptyStepText: { flex: 1, color: colors.text, fontFamily: fonts.medium, fontSize: 14 },
  emptyButtonWrap: { alignSelf: 'stretch', marginTop: spacing.md },
  emptyButton: { borderRadius: radius.pill, paddingVertical: 14, alignItems: 'center' },
  emptyButtonText: { color: colors.onPrimary, fontFamily: fonts.bold, fontSize: 15 },
});
