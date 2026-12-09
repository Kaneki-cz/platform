import { ApiError } from '../api';
import { errorMessage, translateApiError } from '../errors';

jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-file-system/legacy', () => ({}));

describe('translateApiError', () => {
  it('translates a known server message exactly', () => {
    expect(translateApiError(401, 'Incorrect email or password')).toBe('الإيميل أو كلمة المرور غلط.');
  });

  it('keeps the number from messages that carry one', () => {
    expect(translateApiError(400, 'Incorrect code — 3 attempt(s) left')).toBe('الكود غلط — فاضلك 3 محاولات.');
    expect(translateApiError(429, 'Please wait 42s before requesting another code')).toBe(
      'استنى 42 ثانية قبل ما تطلب كود تاني.',
    );
  });

  it('names the field in a 422 list instead of showing [object Object]', () => {
    const detail = [{ loc: ['body', 'email'], msg: 'value is not a valid email address', type: 'value_error' }];
    expect(translateApiError(422, detail)).toBe('الإيميل مكتوب غلط.');
    const pw = [{ loc: ['body', 'new_password'], msg: 'Value error, Password must be at least 6 characters' }];
    expect(translateApiError(422, pw)).toBe('كلمة المرور لازم تكون 6 حروف أو أرقام على الأقل.');
  });

  it('never shows unknown English; falls back by status', () => {
    expect(translateApiError(404, 'Some brand new thing not found')).toBe('الحاجة دي مش موجودة أو اتشالت.');
    expect(translateApiError(503, 'Upstream exploded')).toBe('السيرفر فيه مشكلة دلوقتي. حاول تاني كمان شوية.');
    expect(translateApiError(418, '')).toBe('حصلت مشكلة. حاول تاني.');
  });

  it('passes Arabic messages through untouched', () => {
    expect(translateApiError(400, 'رسالة عربي جاهزة')).toBe('رسالة عربي جاهزة');
  });

  it('every exact message translates to Arabic text', () => {
    for (const msg of ['Email already registered', 'Course not found', 'max_attempts', 'time_up']) {
      expect(translateApiError(400, msg)).toMatch(/[؀-ۿ]/);
    }
  });
});

describe('ApiError', () => {
  it('shows Arabic and keeps the original text for code that needs it', () => {
    const e = new ApiError(429, 'Please wait 9s before requesting another code');
    expect(e.message).toBe('استنى 9 ثانية قبل ما تطلب كود تاني.');
    expect(e.detail).toBe('Please wait 9s before requesting another code');
    expect(e.status).toBe(429);
  });
});

describe('errorMessage', () => {
  it('uses the ApiError message', () => {
    expect(errorMessage(new ApiError(404, 'Lesson not found'))).toBe('المحاضرة دي مش موجودة أو اتشالت.');
  });

  it('says there is no connection for a failed fetch', () => {
    expect(errorMessage(new TypeError('Network request failed'))).toBe('مفيش اتصال بالسيرفر. اتأكد من النت وحاول تاني.');
  });

  it('hides other JavaScript errors behind the fallback', () => {
    expect(errorMessage(new Error('Cannot read properties of undefined'))).toBe('حصلت مشكلة. حاول تاني.');
    expect(errorMessage('weird', 'بديل')).toBe('بديل');
  });
});
