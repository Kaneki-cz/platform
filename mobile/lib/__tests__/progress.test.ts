import { lessonCounts, overallCompletion } from '../progress';
import type { ProgressSummary } from '../types';

const summary = (courses: { lesson_count: number; percent: number }[]): ProgressSummary => ({
  streak_days: 0,
  active_today: false,
  lessons_completed: 0,
  courses: courses.map((c, i) => ({ course_id: `c${i}`, completed_count: 0, ...c })),
});

describe('overallCompletion', () => {
  it('weights each chapter by its number of lessons', () => {
    // 10 lessons at 100% and 30 lessons at 0% => 25%, not the 50% a plain average gives.
    expect(overallCompletion(summary([{ lesson_count: 10, percent: 100 }, { lesson_count: 30, percent: 0 }]), [])).toBe(25);
  });

  it('falls back to the opened lessons without a summary', () => {
    expect(overallCompletion(null, [{ lesson_id: 'a', completion_percent: 100 }, { lesson_id: 'b', completion_percent: 40 }])).toBe(70);
  });

  it('is 0 for a new student', () => {
    expect(overallCompletion(null, [])).toBe(0);
    expect(overallCompletion(summary([]), [])).toBe(0);
  });
});

describe('lessonCounts', () => {
  it('counts 90%+ as done and anything started below that as in progress', () => {
    const p = [95, 90, 89, 1, 0].map((v, i) => ({ lesson_id: String(i), completion_percent: v }));
    expect(lessonCounts(p)).toEqual({ done: 2, inProgress: 2 });
  });
});
