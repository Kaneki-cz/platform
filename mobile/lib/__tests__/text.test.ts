import { isolateLtrRuns, splitWords, toSubUnicode, toSupUnicode } from '../../components/MathText';
import { extractYoutubeId } from '../youtube';

const LRI = '⁦';
const PDI = '⁩';

describe('isolateLtrRuns', () => {
  it('keeps a number and its unit together inside Arabic', () => {
    expect(isolateLtrRuns('السرعة 3 m في الثانية')).toBe(`السرعة ${LRI}3 m${PDI} في الثانية`);
  });

  it('leaves single tokens and all-English text alone', () => {
    expect(isolateLtrRuns('الكتلة 2kg')).toBe('الكتلة 2kg');
    expect(isolateLtrRuns('speed is 3 m')).toBe('speed is 3 m');
  });
});

describe('splitWords', () => {
  it('splits on spaces but never inside a number with its unit', () => {
    const words = splitWords('السرعة 3 m في الثانية');
    expect(words).toHaveLength(4);
    expect(words[1]).toContain('3');
    expect(words[1]).toContain('m');
  });
});

describe('superscripts and subscripts', () => {
  it('converts what Unicode can show and refuses the rest', () => {
    expect(toSupUnicode('2')).toBe('²');
    expect(toSubUnicode('0')).toBe('₀');
    expect(toSupUnicode('?')).toBeNull();
  });
});

describe('extractYoutubeId', () => {
  it('finds the id in every common link shape', () => {
    for (const url of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://www.youtube.com/embed/dQw4w9WgXcQ',
      'https://youtube.com/shorts/dQw4w9WgXcQ',
    ]) {
      expect(extractYoutubeId(url)).toBe('dQw4w9WgXcQ');
    }
  });

  it('returns null for uploaded videos', () => {
    expect(extractYoutubeId('b2:videos/lecture-1.mp4')).toBeNull();
    expect(extractYoutubeId('https://example.com/v.mp4')).toBeNull();
  });
});
