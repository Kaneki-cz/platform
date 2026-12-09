/** Everything the exam screen does with the server: load the intro, start
 * or resume an attempt, autosave answers, run the clock, submit (by hand or
 * when time runs out) and open past results. The screen and its views only
 * render what this returns. */
import { useCallback, useEffect, useRef, useState } from 'react';

import { ApiError, getAttemptResult, getExamStatus, saveExamDraft, startExam, submitExam } from '@/lib/api';
import { isAnswered } from '@/lib/exam';
import type { ExamAnswerSubmit, ExamStartResult, ExamStatus, ExamSubmitResult } from '@/lib/types';

export type ExamPhase = 'loading' | 'intro' | 'taking' | 'review' | 'submitting' | 'result' | 'error';

// How long after the last change before answers autosave to the server.
const DRAFT_DEBOUNCE_MS = 800;

export function useExamAttempt(examId: string | undefined) {
  const [phase, setPhase] = useState<ExamPhase>('loading');
  const [status, setStatus] = useState<ExamStatus | null>(null);
  const [session, setSession] = useState<ExamStartResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flagged, setFlagged] = useState<string[]>([]);
  // Displayable photo for each photo-answered essay question (local file
  // right after taking it, or a signed link when resuming).
  const [photoPreviews, setPhotoPreviews] = useState<Record<string, string>>({});
  const [result, setResult] = useState<ExamSubmitResult | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [currentIndex, setCurrentIndex] = useState(0);
  // Server clock minus phone clock, so a phone set a few minutes off can't
  // show the wrong time remaining.
  const clockOffset = useRef(0);
  const submittingRef = useRef(false);

  const inExam = phase === 'taking' || phase === 'review';

  const load = useCallback(() => {
    if (!examId) return;
    setPhase('loading');
    getExamStatus(examId)
      .then((s) => {
        if (s.server_now) clockOffset.current = new Date(s.server_now).getTime() - Date.now();
        setStatus(s);
        setPhase('intro');
      })
      .catch(() => setPhase('error'));
  }, [examId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!inExam) return;
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [inExam]);

  // Autosave answers + flags, debounced.
  useEffect(() => {
    if (!inExam || !session) return;
    const handle = setTimeout(() => {
      saveExamDraft(session.attempt_id, answers, flagged).catch((e) => {
        // The server already closed this attempt because time ran out —
        // the intro screen will show the result in the history list.
        if (e instanceof ApiError && e.status === 409) {
          setTimedOut(true);
          load();
        }
      });
    }, DRAFT_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [answers, flagged, inExam, session, load]);

  const start = async () => {
    if (!examId) return;
    setPhase('loading');
    try {
      const s = await startExam(examId);
      if (s.server_now) clockOffset.current = new Date(s.server_now).getTime() - Date.now();
      setSession(s);
      setAnswers(s.saved_answers ?? {});
      setFlagged(s.flagged_question_ids ?? []);
      setPhotoPreviews(s.saved_answer_images ?? {});
      setResult(null);
      setTimedOut(false);
      submittingRef.current = false;
      setCurrentIndex(0);
      setNowTick(Date.now());
      setPhase('taking');
    } catch (e) {
      // 403 = attempt limit / cooldown reached since the intro loaded.
      if (e instanceof ApiError && e.status === 403) load();
      else setPhase('error');
    }
  };

  const submit = useCallback(
    async (auto: boolean) => {
      if (!session || submittingRef.current) return;
      submittingRef.current = true;
      setTimedOut(auto);
      setPhase('submitting');
      try {
        const payload: ExamAnswerSubmit[] = session.questions
          .filter((q) => isAnswered(answers, q.id))
          .map((q) => ({ question_id: q.id, submitted_answer: answers[q.id] }));
        const r = await submitExam(session.attempt_id, payload);
        if (r.auto_submitted) setTimedOut(true);
        setResult(r);
        setPhase('result');
      } catch (e) {
        submittingRef.current = false;
        if (e instanceof ApiError && e.status === 409) load();
        else setPhase('error');
      }
    },
    [session, answers, load],
  );

  // Remaining time (null when the exam has no time limit).
  const remainingSeconds =
    session?.expires_at != null
      ? Math.floor((new Date(session.expires_at).getTime() - (nowTick + clockOffset.current)) / 1000)
      : null;
  const elapsedSeconds = session
    ? Math.max(0, Math.floor((nowTick + clockOffset.current - new Date(session.started_at).getTime()) / 1000))
    : 0;

  useEffect(() => {
    if (inExam && remainingSeconds != null && remainingSeconds <= 0) submit(true);
  }, [inExam, remainingSeconds, submit]);

  const openPastResult = async (attemptId: string) => {
    setPhase('loading');
    try {
      const r = await getAttemptResult(attemptId);
      setSession(null);
      setTimedOut(false);
      setResult(r);
      setPhase('result');
    } catch {
      load();
    }
  };

  const setAnswer = (questionId: string, value: string) => setAnswers((prev) => ({ ...prev, [questionId]: value }));

  const setPhotoAnswer = (questionId: string, answer: string, preview: string | null) => {
    setAnswer(questionId, answer);
    setPhotoPreviews((prev) => {
      const next = { ...prev };
      if (preview) next[questionId] = preview;
      else delete next[questionId];
      return next;
    });
  };

  const toggleFlag = (id: string) =>
    setFlagged((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return {
    phase,
    setPhase,
    inExam,
    status,
    session,
    answers,
    flagged,
    photoPreviews,
    result,
    timedOut,
    currentIndex,
    setCurrentIndex,
    remainingSeconds,
    elapsedSeconds,
    load,
    start,
    submit,
    openPastResult,
    setAnswer,
    setPhotoAnswer,
    toggleFlag,
  };
}
