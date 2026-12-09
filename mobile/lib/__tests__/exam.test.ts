import { examCardState, formatDuration, isAnswered, orderedChoices, startAction } from '../exam';
import type { ExamQuestionForStudent, ExamStatus } from '../types';

describe('formatDuration', () => {
  it('formats minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(65)).toBe('1:05');
    expect(formatDuration(30 * 60)).toBe('30:00');
  });

  it('adds hours with two-digit minutes', () => {
    expect(formatDuration(3600 + 4 * 60 + 5)).toBe('1:04:05');
  });

  it('treats negative time as zero', () => {
    expect(formatDuration(-12)).toBe('0:00');
  });
});

describe('orderedChoices', () => {
  const q = (choices: Record<string, string> | null, choice_order?: string[] | null): ExamQuestionForStudent => ({
    id: 'q',
    prompt: 'p',
    question_type: 'multiple_choice',
    choices,
    image_url: null,
    choice_order,
  });

  it('follows the attempt order and skips keys that no longer exist', () => {
    expect(orderedChoices(q({ a: 'A', b: 'B', c: 'C' }, ['c', 'x', 'a', 'b']))).toEqual([
      ['c', 'C'],
      ['a', 'A'],
      ['b', 'B'],
    ]);
  });

  it('falls back to the stored order, and to nothing for essays', () => {
    expect(orderedChoices(q({ a: 'A', b: 'B' }))).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ]);
    expect(orderedChoices(q(null))).toEqual([]);
  });
});

describe('isAnswered', () => {
  it('ignores blank answers', () => {
    expect(isAnswered({ q1: 'a', q2: '   ' }, 'q1')).toBe(true);
    expect(isAnswered({ q1: 'a', q2: '   ' }, 'q2')).toBe(false);
    expect(isAnswered({}, 'q3')).toBe(false);
  });
});

describe('startAction', () => {
  const base: ExamStatus = { passed: false, best_score_percent: null, in_progress_attempt_id: null, in_progress_started_at: null };
  const row = (over: Partial<NonNullable<ExamStatus['history']>[number]> = {}) => ({
    attempt_id: 'a1',
    score_percent: 40,
    passed: false,
    duration_seconds: 100,
    submitted_at: '2026-01-01T00:00:00Z',
    auto_submitted: false,
    ...over,
  });

  it('starts fresh with no history', () => {
    expect(startAction(base)).toEqual({ action: 'start', pendingAttemptId: null });
  });

  it('resumes an open attempt, even with one waiting for grading', () => {
    expect(startAction({ ...base, in_progress_attempt_id: 'x', history: [row({ pending_review: true })] }).action).toBe('resume');
  });

  it('never says "retake" while the last attempt waits for the teacher', () => {
    expect(startAction({ ...base, history: [row({ attempt_id: 'p', pending_review: true })] })).toEqual({
      action: 'newAttempt',
      pendingAttemptId: 'p',
    });
  });

  it('practice again after passing, retake after failing', () => {
    expect(startAction({ ...base, passed: true, history: [row({ passed: true })] }).action).toBe('practiceAgain');
    expect(startAction({ ...base, history: [row()] }).action).toBe('retake');
  });
});

describe('examCardState', () => {
  it("uses the server's state when it sends one", () => {
    expect(examCardState({ passed: null, student_state: 'resume' })).toBe('resume');
    expect(examCardState({ passed: false, student_state: 'pending' })).toBe('pending');
  });

  it('falls back for an older server, never saying retake for an untried exam', () => {
    expect(examCardState({ passed: null })).toBe('start');
    expect(examCardState({ passed: false })).toBe('retake');
    expect(examCardState({ passed: true })).toBe('passed');
  });
});
