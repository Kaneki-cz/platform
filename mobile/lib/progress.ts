/** Progress numbers on the student home screen (app/(tabs)/index.tsx). */
import type { ProgressEntry, ProgressSummary } from './types';

// A lesson counts as "done" from here up — the player marks progress in
// steps, so a fully-watched lesson can land a hair under 100.
export const DONE_THRESHOLD = 90;

/** Overall completion, 0–100. With the server summary: across every lesson
 * of every chapter, unwatched ones counting as 0. Without it: the average
 * over lessons opened so far. */
export function overallCompletion(summary: ProgressSummary | null, progress: ProgressEntry[]): number {
  const totalLessons = summary?.courses.reduce((n, c) => n + c.lesson_count, 0) ?? 0;
  if (summary && totalLessons > 0) {
    return Math.round(summary.courses.reduce((sum, c) => sum + c.percent * c.lesson_count, 0) / totalLessons);
  }
  if (progress.length) {
    return Math.round(progress.reduce((sum, p) => sum + p.completion_percent, 0) / progress.length);
  }
  return 0;
}

/** How many opened lessons are done, and how many are started but not done. */
export function lessonCounts(progress: ProgressEntry[]): { done: number; inProgress: number } {
  let done = 0;
  let inProgress = 0;
  for (const p of progress) {
    if (p.completion_percent >= DONE_THRESHOLD) done += 1;
    else if (p.completion_percent > 0) inProgress += 1;
  }
  return { done, inProgress };
}
