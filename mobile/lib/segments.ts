/** Splitting a lecture's in-video questions into checkpoints (see
 * app/lessons/[id].tsx). */
import type { Question } from './types';

export interface Segment {
  // null only for the trailing "no specific pause point" group before the
  // video's real duration is known — resolved to a real second value below.
  pauseAtSeconds: number | null;
  startSeconds: number;
  questions: Question[];
}

/** Groups questions (already ordered by the backend: numeric
 * pause_at_seconds ascending, then the "no pause point" group last) into
 * per-part segments, and resolves that trailing group's boundary to the
 * video's real duration once known. */
export function buildSegments(questions: Question[], duration: number | null): Segment[] {
  const segments: Segment[] = [];
  let start = 0;
  for (const q of questions) {
    const last = segments[segments.length - 1];
    if (last && last.pauseAtSeconds === q.pause_at_seconds) {
      last.questions.push(q);
      continue;
    }
    if (last && last.pauseAtSeconds != null) start = last.pauseAtSeconds;
    segments.push({ pauseAtSeconds: q.pause_at_seconds, startSeconds: start, questions: [q] });
  }
  if (duration != null) {
    for (const seg of segments) {
      if (seg.pauseAtSeconds == null) seg.pauseAtSeconds = Math.floor(duration);
    }
  }
  return segments;
}
