import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useLayoutEffect } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, View } from 'react-native';

import { IntroView } from '@/components/exam/IntroView';
import { ResultView } from '@/components/exam/ResultView';
import { ReviewView } from '@/components/exam/ReviewView';
import { STRINGS } from '@/components/exam/strings';
import { styles } from '@/components/exam/styles';
import { TakingView } from '@/components/exam/TakingView';
import { useExamAttempt } from '@/components/exam/useExamAttempt';
import { useLanguage } from '@/context/LanguageContext';
import { colors } from '@/constants/theme';
import { isAnswered } from '@/lib/exam';
import { BACK_CHEVRON } from '@/lib/rtl';

/** A student's exam: intro → answering ⇄ review → result. The server work
 * lives in useExamAttempt; each phase has its own view in components/exam. */
export default function ExamScreen() {
  const { examId } = useLocalSearchParams<{ examId: string }>();
  const router = useRouter();
  const navigation = useNavigation();
  const { language } = useLanguage();
  const t = STRINGS[language];
  const exam = useExamAttempt(examId);
  const { phase, inExam, session } = exam;

  // Always a way out: back to wherever the student came from, or to the
  // courses list when the exam was the first screen (opened from a link,
  // or right after the app reloaded itself for an update).
  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/courses');
  }, [router]);
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <Pressable onPress={goBack} hitSlop={12} accessibilityRole="button" accessibilityLabel={t.backA11y} style={{ paddingHorizontal: 4 }}>
          <Ionicons name={BACK_CHEVRON} size={24} color={colors.text} />
        </Pressable>
      ),
    });
  }, [navigation, goBack, t.backA11y]);

  // Leaving mid-exam (header back, Android back button or swipe) asks first,
  // since the timer keeps running while the student is away.
  useEffect(() => {
    if (!inExam) return;
    return navigation.addListener('beforeRemove', (e) => {
      e.preventDefault();
      Alert.alert(t.leaveTitle, t.leaveMessage, [
        { text: t.leaveStay, style: 'cancel' },
        { text: t.leaveGo, style: 'destructive', onPress: () => navigation.dispatch(e.data.action) },
      ]);
    });
  }, [inExam, navigation, t]);

  const confirmSubmit = () => {
    if (!session) return;
    const unanswered = session.questions.filter((q) => !isAnswered(exam.answers, q.id)).length;
    Alert.alert(t.confirmTitle, unanswered > 0 ? t.confirmUnanswered(unanswered) : t.confirmAll, [
      { text: t.cancel, style: 'cancel' },
      { text: t.submitButton, style: unanswered > 0 ? 'destructive' : 'default', onPress: () => exam.submit(false) },
    ]);
  };

  if (phase === 'loading' || phase === 'submitting') {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator color={colors.primary} size="large" />
        <Text style={styles.loadingText}>{phase === 'submitting' ? t.submitting : t.loading}</Text>
      </View>
    );
  }

  if (phase === 'error') {
    return (
      <View style={styles.centerContainer}>
        <Ionicons name="cloud-offline-outline" size={30} color={colors.textMuted} />
        <Text style={styles.errorText}>{t.loadError}</Text>
        <Pressable style={styles.retakeWrap} onPress={exam.load} hitSlop={6}>
          <Text style={styles.retakeText}>{t.retry}</Text>
        </Pressable>
      </View>
    );
  }

  if (phase === 'intro' && exam.status) {
    return <IntroView t={t} status={exam.status} timedOut={exam.timedOut} onStart={exam.start} onOpenResult={exam.openPastResult} />;
  }

  if (phase === 'review' && session) {
    return (
      <ReviewView
        t={t}
        session={session}
        answers={exam.answers}
        flagged={exam.flagged}
        remainingSeconds={exam.remainingSeconds}
        onOpenQuestion={(i) => {
          exam.setCurrentIndex(i);
          exam.setPhase('taking');
        }}
        onBack={() => exam.setPhase('taking')}
        onSubmit={confirmSubmit}
      />
    );
  }

  if (phase === 'taking' && session) {
    return (
      <TakingView
        t={t}
        language={language}
        session={session}
        answers={exam.answers}
        flagged={exam.flagged}
        photoPreviews={exam.photoPreviews}
        currentIndex={exam.currentIndex}
        remainingSeconds={exam.remainingSeconds}
        elapsedSeconds={exam.elapsedSeconds}
        onSelect={exam.setCurrentIndex}
        onAnswer={exam.setAnswer}
        onPhotoAnswer={exam.setPhotoAnswer}
        onToggleFlag={exam.toggleFlag}
        onReview={() => exam.setPhase('review')}
      />
    );
  }

  if (phase === 'result' && exam.result) {
    return <ResultView t={t} result={exam.result} session={session} timedOut={exam.timedOut} onRetry={exam.load} onBack={goBack} />;
  }

  return null;
}
