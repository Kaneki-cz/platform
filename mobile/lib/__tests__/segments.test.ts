import { buildSegments } from '../segments';
import type { Question } from '../types';

const q = (id: string, pause: number | null): Question => ({
  id,
  prompt: id,
  question_type: 'multiple_choice',
  choices: { a: 'A' },
  pause_at_seconds: pause,
  image_url: null,
  your_attempt: null,
});

describe('buildSegments', () => {
  it('groups questions that share a pause point', () => {
    const segs = buildSegments([q('1', 30), q('2', 30), q('3', 90)], null);
    expect(segs.map((s) => s.questions.map((x) => x.id))).toEqual([['1', '2'], ['3']]);
  });

  it('starts each segment where the previous one paused', () => {
    const segs = buildSegments([q('1', 30), q('2', 90)], null);
    expect(segs.map((s) => [s.startSeconds, s.pauseAtSeconds])).toEqual([
      [0, 30],
      [30, 90],
    ]);
  });

  it('puts the "no pause point" group at the end of the video once its length is known', () => {
    expect(buildSegments([q('1', 30), q('2', null)], null)[1].pauseAtSeconds).toBeNull();
    const segs = buildSegments([q('1', 30), q('2', null)], 125.7);
    expect(segs[1]).toMatchObject({ startSeconds: 30, pauseAtSeconds: 125 });
  });

  it('returns nothing for a lecture with no questions', () => {
    expect(buildSegments([], 300)).toEqual([]);
  });
});
