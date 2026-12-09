/** Pure helpers for the student exam screen (app/exams/[examId].tsx). */
import type { ExamQuestionForStudent, ExamStatus, ExamSummary } from './types';

/** "4:05", or "1:04:05" once there are hours. Negative counts as 0. */
export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, totalSeconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

/** The question's choices in the order this attempt shuffled them, skipping
 * any key in that order that no longer exists. */
export function orderedChoices(q: ExamQuestionForStudent): [string, string][] {
  if (!q.choices) return [];
  const keys = q.choice_order?.length ? q.choice_order : Object.keys(q.choices);
  return keys.filter((k) => k in q.choices!).map((k) => [k, q.choices![k]]);
}

/** A blank or whitespace-only answer doesn't count as answered. */
export function isAnswered(answers: Record<string, string>, id: string): boolean {
  return (answers[id] ?? '').trim().length > 0;
}

export type StartAction = 'resume' | 'newAttempt' | 'practiceAgain' | 'retake' | 'start';

/** Which wording the exam intro's start button uses:
 * resume an open attempt; "new attempt" while the last one waits for the
 * teacher; "practice again" after passing; "retake" after trying; else
 * "start". Also returns the attempt waiting for grading, if any. */
export function startAction(status: ExamStatus): { action: StartAction; pendingAttemptId: string | null } {
  const resuming = !!status.in_progress_attempt_id;
  const history = status.history ?? [];
  const pending = resuming ? undefined : history.find((h) => h.pending_review);
  const action: StartAction = resuming
    ? 'resume'
    : pending
      ? 'newAttempt'
      : status.passed
        ? 'practiceAgain'
        : history.length
          ? 'retake'
          : 'start';
  return { action, pendingAttemptId: pending?.attempt_id ?? null };
}

export type ExamCardState = 'start' | 'resume' | 'pending' | 'retake' | 'passed';

/** The chapter screen's exam card label. Uses the server's student_state;
 * an older server without it only says passed or not. */
export function examCardState(exam: Pick<ExamSummary, 'passed' | 'student_state'>): ExamCardState {
  if (exam.student_state) return exam.student_state;
  if (exam.passed) return 'passed';
  return exam.passed === false ? 'retake' : 'start';
}
