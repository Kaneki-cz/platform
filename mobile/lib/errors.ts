/**
 * Turns the server's error `detail` (English, written for developers) into
 * the Arabic sentence the app shows. Called once in lib/api.ts when an
 * ApiError is built, so every screen that shows `e.message` gets Arabic
 * without changes. The original text stays on `ApiError.detail` for code
 * that needs it (e.g. reading a number out of it).
 *
 * When the backend adds a new message, add it here; until then the student
 * sees a plain sentence for that status code instead of English.
 */

const EXACT: Record<string, string> = {
  // --- sign in / sign up / codes ---
  'Incorrect email or password': 'الإيميل أو كلمة المرور غلط.',
  'Email already registered': 'الإيميل ده عليه حساب بالفعل. جرّب تسجّل دخول، ولو نسيت كلمة المرور استخدم "نسيت كلمة المرور؟".',
  'Email not verified': 'لازم تأكد إيميلك الأول.',
  'Incorrect code': 'الكود غلط.',
  'Code expired — request a new one': 'الكود انتهت صلاحيته. اطلب كود جديد.',
  'No verification code pending — request a new one': 'مفيش كود مستني. اطلب كود جديد.',
  'Too many wrong attempts — request a new code': 'محاولات غلط كتير. اطلب كود جديد.',
  'Could not send the email — try again shortly': 'ماقدرناش نبعت الإيميل دلوقتي. حاول تاني كمان شوية.',
  'Could not validate credentials': 'انتهت جلستك. سجّل دخول تاني.',

  // --- permissions ---
  'Admin access required': 'الصفحة دي للأدمن بس.',
  'Instructor access required': 'الصفحة دي للمدرسين بس.',
  'Students only': 'دي للطلبة بس.',
  'You are not the instructor assigned to this chapter': 'إنت مش المدرس المسؤول عن الفصل ده.',
  "You can't demote yourself": 'ماينفعش تشيل صلاحية الأدمن من حسابك إنت.',
  "Not authorized to manage this group's attendance": 'مش مسموحلك تدير حضور المجموعة دي.',
  "Not authorized to manage this teacher's groups": 'مش مسموحلك تدير مجموعات المدرس ده.',
  "Your account isn't linked to a teacher card yet — ask an admin to link it first.":
    'حسابك لسه مش مربوط بكارت مدرس. اطلب من الأدمن يربطه.',
  "Your account isn't linked to a teacher profile yet — ask an admin to link it.":
    'حسابك لسه مش مربوط بملف مدرس. اطلب من الأدمن يربطه.',

  // --- not found ---
  'Answer not found': 'الإجابة دي مش موجودة.',
  'Attempt not found': 'المحاولة دي مش موجودة.',
  'Chat session not found': 'المحادثة دي مش موجودة.',
  'Code not found': 'الكود ده مش موجود.',
  'Course not found': 'الفصل ده مش موجود أو اتشال.',
  'Exam not found': 'الامتحان ده مش موجود أو اتشال.',
  'Group not found': 'المجموعة دي مش موجودة.',
  'Group not found for this teacher': 'المجموعة دي مش تبع المدرس ده.',
  'Lesson not found': 'المحاضرة دي مش موجودة أو اتشالت.',
  'Question not found': 'السؤال ده مش موجود.',
  'Subject not found': 'المادة دي مش موجودة.',
  'Teacher not found': 'المدرس ده مش موجود.',
  'User not found': 'الحساب ده مش موجود.',
  'No user found with that email — they must register first': 'مفيش حساب بالإيميل ده. لازم صاحبه يعمل حساب الأول.',
  'No enrollment found for this student + teacher': 'الطالب ده مش مشترك مع المدرس ده.',
  'Invalid group for this teacher': 'المجموعة دي مش تبع المدرس ده.',
  "This student isn't assigned to this group.": 'الطالب ده مش في المجموعة دي.',

  // --- lectures, codes, access ---
  'This lesson requires an access code': 'المحاضرة دي محتاجة كود عشان تفتحها.',
  'This lesson is locked by an exam gate': 'المحاضرة دي مقفولة لحد ما تنجح في الامتحان اللي قبلها.',
  "This code isn't valid.": 'الكود ده مش صحيح.',
  'This code has already been used.': 'الكود ده اتستخدم قبل كده.',
  "This code has already been used and can't be removed.": 'الكود ده اتستخدم، فماينفعش يتمسح.',
  "This code doesn't belong to a student account.": 'الكود ده مش تبع حساب طالب.',
  'Only student accounts can redeem a lecture code.': 'أكواد المحاضرات للطلبة بس.',
  'Only student accounts have an attendance code.': 'كود الحضور للطلبة بس.',
  'This lecture has no view limit set — nothing to grant extra views against.':
    'المحاضرة دي مالهاش حد مشاهدات، فمفيش مشاهدات إضافية تتزود.',

  // --- exams ---
  'This attempt was already submitted.': 'المحاولة دي اتسلّمت قبل كده.',
  'This exam has no questions yet.': 'الامتحان ده لسه مافيهوش أسئلة.',
  'This exam has no questions.': 'الامتحان ده مافيهوش أسئلة.',
  max_attempts: 'خلصت عدد المحاولات المسموح بيه للامتحان ده.',
  cooldown: 'لازم تستنى شوية قبل المحاولة الجاية.',
  time_up: 'وقت الامتحان خلص.',
  'Only essay answers are graded by hand.': 'التصحيح اليدوي للأسئلة المقالية بس.',
  'Essay questions are only for exams (they need a teacher to grade them).':
    'الأسئلة المقالية للامتحانات بس، عشان محتاجة المدرس يصححها.',
  'Photos can only answer this exam\'s essay questions.': 'الصور بتتبعت كإجابة للأسئلة المقالية بس.',
  'Send the photo as JPG, PNG or WEBP.': 'ابعت الصورة بصيغة JPG أو PNG أو WEBP.',
  'This photo is too large — try a smaller or lower-quality one.': 'الصورة كبيرة أوي. جرّب صورة أصغر أو بجودة أقل.',
  'Photo storage is not configured on this server.': 'رفع الصور مش متاح دلوقتي.',
  'This question has neither a lesson nor an exam.': 'السؤال ده مش مربوط بمحاضرة ولا امتحان.',
  'Set exactly one of lesson_id or exam_id.': 'اختار محاضرة أو امتحان، واحد بس.',

  // --- admin / content ---
  'A subject with this name already exists': 'في مادة بنفس الاسم ده.',
  'This teacher has chapters assigned to them — reassign or delete those chapters first.':
    'المدرس ده عليه فصول. انقلها لمدرس تاني أو امسحها الأول.',
  'Video storage is not configured on this server.': 'رفع الفيديوهات مش متاح دلوقتي.',
  'Video too large (max 500MB)': 'الفيديو كبير أوي، أقصى حجم 500 ميجا.',
  'Invalid or expired download link': 'اللينك ده انتهت صلاحيته. افتحه تاني من التطبيق.',
  'subject_id is required': 'اختار المادة.',
  'lesson_id is required for student callers': 'حصلت مشكلة. افتح المحاضرة تاني.',
  'role must be "student", "instructor", or "admin"': 'الصلاحية لازم تكون طالب أو مدرس أو أدمن.',
};

const PATTERNS: [RegExp, (m: RegExpMatchArray) => string][] = [
  [/^Incorrect code — (\d+) attempt\(s\) left$/, (m) => `الكود غلط — فاضلك ${m[1]} محاولات.`],
  [/^Please wait (\d+)s before requesting another code$/, (m) => `استنى ${m[1]} ثانية قبل ما تطلب كود تاني.`],
  [/^This question is worth at most (\S+) point\(s\)\.$/, (m) => `أقصى درجة للسؤال ده ${m[1]}.`],
  [/^You've reached today's limit of (\d+) questions/, (m) => `خلصت أسئلة النهارده (${m[1]} سؤال). العدد بيرجع تاني بعد نص الليل.`],
  [/^Unsupported \w+ type/, () => 'نوع الملف ده مش مدعوم.'],
  [/^(Upload to storage|Photo upload) failed/, () => 'الرفع ماكملش. اتأكد من النت وحاول تاني.'],
  [/^Image storage is not configured/, () => 'رفع الصور مش متاح دلوقتي.'],
  [/^Could not (prepare upload|create a video link)/, () => 'ماقدرناش نجهّز الرفع دلوقتي. حاول تاني كمان شوية.'],
  [/^This account is already linked to another teacher profile \("(.*)"\)/, (m) => `الحساب ده مربوط بالفعل بملف مدرس تاني ("${m[1]}"). افصله من هناك الأول.`],
];

const BY_STATUS: Record<number, string> = {
  400: 'في حاجة مش مظبوطة في الطلب. راجع البيانات وحاول تاني.',
  401: 'انتهت جلستك. سجّل دخول تاني.',
  403: 'مش مسموحلك تعمل ده.',
  404: 'الحاجة دي مش موجودة أو اتشالت.',
  409: 'في تعارض مع حاجة اتغيرت. حدّث الصفحة وحاول تاني.',
  413: 'الملف كبير أوي.',
  422: 'في بيانات ناقصة أو مكتوبة غلط.',
  429: 'طلبات كتير ورا بعض. استنى شوية وحاول تاني.',
};
const SERVER_TROUBLE = 'السيرفر فيه مشكلة دلوقتي. حاول تاني كمان شوية.';
const GENERIC = 'حصلت مشكلة. حاول تاني.';

type ValidationItem = { loc?: (string | number)[]; msg?: string; type?: string };

/** FastAPI's 422 body: a list of field errors. Name the field when we can. */
function explainValidation(items: ValidationItem[]): string {
  for (const it of items) {
    const field = String(it.loc?.[it.loc.length - 1] ?? '');
    const msg = it.msg ?? '';
    if (/password/i.test(field) && /at least (\d+)/.test(msg)) {
      return `كلمة المرور لازم تكون ${/at least (\d+)/.exec(msg)![1]} حروف أو أرقام على الأقل.`;
    }
    if (/email/i.test(field) || /email/i.test(msg)) return 'الإيميل مكتوب غلط.';
  }
  return BY_STATUS[422];
}

/** The Arabic message for a failed request. */
export function translateApiError(status: number, detail: unknown): string {
  if (Array.isArray(detail)) return explainValidation(detail as ValidationItem[]);
  const text = typeof detail === 'string' ? detail.trim() : '';
  if (text) {
    const exact = EXACT[text];
    if (exact) return exact;
    for (const [re, make] of PATTERNS) {
      const m = text.match(re);
      if (m) return make(m);
    }
    // Already Arabic (or a message written for the student) — keep it.
    if (/[؀-ۿ]/.test(text)) return text;
  }
  if (status >= 500) return SERVER_TROUBLE;
  return BY_STATUS[status] ?? GENERIC;
}

const NO_CONNECTION = 'مفيش اتصال بالسيرفر. اتأكد من النت وحاول تاني.';

/**
 * The Arabic message for anything a request can throw: an ApiError keeps
 * its (already translated) message; a fetch that never reached the server
 * says so; anything else gets the plain fallback instead of a JS error text.
 */
export function errorMessage(e: unknown, fallback: string = GENERIC): string {
  if (e && typeof e === 'object' && 'status' in e && 'detail' in e && e instanceof Error) return e.message;
  if (e instanceof TypeError || (e instanceof Error && /network|fetch|timed? ?out/i.test(e.message))) {
    return NO_CONNECTION;
  }
  return fallback;
}
