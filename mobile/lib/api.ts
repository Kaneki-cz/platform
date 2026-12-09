import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';

import { getApiBaseUrl } from './config';
import { translateApiError } from './errors';
import { setOffline } from './network';
import { notifySessionExpired } from './session';
import type {
  AskResponse,
  AttendanceScanResult,
  ChatMessage,
  Course,
  CourseCreateInput,
  CourseDetail,
  CourseStudentReport,
  CourseUpdateInput,
  EnrollmentStatus,
  EnrollmentSubmit,
  ExamAdmin,
  ExamAnswerSubmit,
  ExamAttemptRow,
  ExamAnalytics,
  ReviewItem,
  PendingReviewGroup,
  ReviewResult,
  ExamAttemptsData,
  ExamCreateInput,
  ExamStartResult,
  ExamStatus,
  ExamSubmitResult,
  ExamUpdateInput,
  GradesMatrixData,
  GroupAttendance,
  LessonAccessCode,
  LessonCreateInput,
  LessonDetail,
  LessonUpdateInput,
  LessonViewInfo,
  ManagedCourse,
  ProgressEntry,
  ProgressSummary,
  RedeemCodeResult,
  Question,
  QuestionAdmin,
  QuestionAttemptResult,
  QuestionCreateInput,
  QuestionUpdateInput,
  StudentCode,
  StudentExamGradeRow,
  Subject,
  SubjectDetail,
  Teacher,
  TeacherCreateInput,
  TeacherDashboard,
  TeacherGroup,
  TeacherUpdateInput,
  UsageInfo,
  User,
} from './types';

const TOKEN_KEY = 'physics_platform_access_token';
// Remembers which chat session the Assistant tab was last showing, so
// re-opening the app (or just the tab) resumes the same conversation
// instead of starting over every time — see app/(tabs)/assistant.tsx.
const ASSISTANT_SESSION_KEY = 'physics_platform_assistant_session_id';
// Remembers the student's chosen app UI language (Arabic/English — this is
// the app's own chrome: buttons, placeholders, error messages — not the AI
// Assistant's answers, which already follow whatever language the question
// was asked in) so it doesn't reset every time the app is reopened. Shared
// by every student-facing screen via context/LanguageContext.tsx.
const LANGUAGE_KEY = 'physics_platform_language';

// Marks a Lesson.video_url as a Backblaze B2 object key rather than a real
// URL — see backend/app/services/b2_storage.py's B2_URL_SCHEME. The B2
// bucket lecture videos live in is PRIVATE (a free B2 account can't make a
// bucket public without adding a payment method), so this can't just be
// turned into a link by string concatenation like the other two cases below
// — it has to be exchanged for a short-lived signed URL from the backend,
// which is why resolveVideoUrl is async now.
const B2_URL_SCHEME = 'b2:';

/**
 * Turns whatever is stored in a Lesson's video_url into something actually
 * playable. Three cases:
 *  - a pasted external link (YouTube, or any other "http(s)://...") passes
 *    through unchanged.
 *  - "b2:<object key>" (a video uploaded from the device, stored in our
 *    private B2 bucket) is exchanged for a fresh signed URL good for a few
 *    hours — see getSignedVideoUrl below. Deliberately not cached anywhere:
 *    a new one is requested every time a lesson screen opens, so it's never
 *    stale.
 *  - anything else is treated as a RELATIVE path (e.g. "/media/videos/..."
 *    from the older local-disk storage, still used when the backend has no
 *    B2 credentials configured) and resolved against the CURRENT API base
 *    URL, not whatever host happened to be active when the video was
 *    uploaded — the dev machine's LAN IP can change (new wifi, router
 *    reboot, etc.).
 */
export async function resolveVideoUrl(videoUrl: string, lessonId?: string): Promise<string> {
  if (/^https?:\/\//i.test(videoUrl)) return videoUrl;
  if (videoUrl.startsWith(B2_URL_SCHEME)) {
    return getSignedVideoUrl(videoUrl.slice(B2_URL_SCHEME.length), lessonId);
  }
  return `${getApiBaseUrl()}${videoUrl}`;
}

/** Same resolver as resolveVideoUrl above, under a name that makes sense at
 * a teacher-photo / course-cover-image call site — the b2:/http(s):///media
 * marker convention and the signed-URL exchange are identical for images
 * and video (see backend/app/services/b2_storage.py), so this is a plain
 * alias, not a separate implementation. */
export const resolveFileUrl = resolveVideoUrl;

/** Exchanges a private B2 object key for a short-lived signed playback URL.
 * See backend/app/api/routes/uploads.py's get_video_signed_url.
 * lessonId is required for student callers — the backend re-checks the exam
 * gate and code gate on every signed-URL request, not just when the lesson
 * screen first loads, so a student can't bypass a gate by saving an old key. */
async function getSignedVideoUrl(key: string, lessonId?: string): Promise<string> {
  const params = new URLSearchParams({ key });
  if (lessonId) params.set('lesson_id', lessonId);
  const { url } = await request<{ url: string }>(`/api/v1/uploads/video-url?${params}`);
  return url;
}

// --- Uploads ------------------------------------------------------------
type UploadPlan =
  | { mode: 'direct'; upload_url: string; content_type: string; file_url: string }
  | { mode: 'proxy' };

/**
 * Uploads a video OR image file picked on-device and returns the URL to
 * store in the relevant field (Lesson.video_url, TeacherProfile.photo_url,
 * Course.cover_image_url — all three share the same b2:/http(s):///media
 * convention, see resolveFileUrl above).
 *
 * Two-step process. First, ask the backend how to upload (POST
 * /upload-url):
 *  - {mode: "direct"} — B2 is configured server-side. Upload the raw file
 *    straight to `upload_url` (a presigned B2 PUT link), never touching our
 *    own backend at all. This is deliberate, not just an optimization: our
 *    backend's home connection has a measured ~0.91 Mbit/s upload speed, so
 *    proxying the file through it on the way to B2 would cross that same
 *    slow uplink twice — once from the admin's device to our backend, once
 *    again from our backend out to B2 — which is exactly the bottleneck
 *    this feature exists to avoid. Going straight to B2 means only the
 *    admin's OWN device's upload speed matters. Applies to small teacher/
 *    cover photos too, not just video — no reason to special-case it.
 *  - {mode: "proxy"} — B2 isn't configured (local dev); video falls back to
 *    the original proxy upload through our own backend at POST /video.
 *    Images have no proxy fallback (this app was always used with B2
 *    configured by the time images were added) — the caller gets a clear
 *    ApiError instead of a silent failure.
 *
 * Deliberately NOT plain fetch() + FormData with a {uri, name, type} part:
 * Expo's newer global fetch implementation throws "Unsupported FormDataPart
 * implementation" for that classic React Native file-part shape. FileSystem
 * (legacy)'s uploadAsync talks to the native networking layer directly and
 * still supports both real multipart file uploads (the proxy fallback) and
 * a raw binary PUT (the direct-to-B2 path).
 */
/** 0..1 fraction of bytes sent so far — real byte counts from the native
 * upload task, not a fake/indeterminate spinner. */
export type UploadProgressCallback = (fraction: number) => void;

async function uploadFile(
  uri: string,
  fileName: string,
  mimeType: string,
  kind: 'video' | 'image',
  onProgress?: UploadProgressCallback,
): Promise<string> {
  const plan = await request<UploadPlan>('/api/v1/uploads/upload-url', {
    method: 'POST',
    body: JSON.stringify({ file_name: fileName, content_type: mimeType, kind }),
  });

  // createUploadTask (rather than plain uploadAsync) is the only variant of
  // this API that reports byte-level progress as the upload runs — see the
  // callback below. Same underlying native upload either way.
  const reportProgress = (data: FileSystem.UploadProgressData) => {
    if (onProgress && data.totalBytesExpectedToSend > 0) {
      onProgress(data.totalBytesSent / data.totalBytesExpectedToSend);
    }
  };

  if (plan.mode === 'direct') {
    // A raw PUT of the file bytes straight to B2's presigned URL — no auth
    // header (the signature embedded in the URL itself is the auth), and no
    // multipart wrapping (B2/S3-style presigned PUT expects the file's raw
    // bytes as the entire request body, matching how the URL was signed).
    const task = FileSystem.createUploadTask(
      plan.upload_url,
      uri,
      {
        httpMethod: 'PUT',
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { 'Content-Type': plan.content_type },
      },
      reportProgress,
    );
    const result = await task.uploadAsync();
    if (!result || result.status < 200 || result.status >= 300) {
      throw new ApiError(result?.status ?? 0, `Upload to storage failed: HTTP ${result?.status ?? 'unknown'}`);
    }
    return plan.file_url;
  }

  // mode === 'proxy' — B2 isn't configured on this server.
  if (kind === 'image') {
    throw new ApiError(503, 'Image storage is not configured on this server.');
  }
  const token = await getToken();
  const task = FileSystem.createUploadTask(
    `${getApiBaseUrl()}/api/v1/uploads/video`,
    uri,
    {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    },
    reportProgress,
  );
  const result = await task.uploadAsync();

  if (!result || result.status < 200 || result.status >= 300) {
    let detail = `HTTP ${result?.status ?? 'unknown'}`;
    try {
      const body = JSON.parse(result!.body) as { detail?: string };
      detail = body.detail ?? detail;
    } catch {
      // ignore — non-JSON error body
    }
    throw new ApiError(result?.status ?? 0, detail);
  }

  const { video_url } = JSON.parse(result.body) as { video_url: string };
  return video_url;
}

export function uploadVideo(
  uri: string,
  fileName: string,
  mimeType: string,
  onProgress?: UploadProgressCallback,
): Promise<string> {
  return uploadFile(uri, fileName, mimeType, 'video', onProgress);
}

/** Best-effort cleanup for a file that was already uploaded straight to R2
 * (a "b2:<key>" value) but never actually saved to a lesson/teacher/course
 * — e.g. the admin uploaded a replacement video, then picked ANOTHER one
 * before hitting Save. Silently does nothing (never throws) for an
 * external link — there's nothing in our bucket to remove for one — and
 * for any actual failure, since a failed cleanup should never interrupt
 * whatever the admin is doing next. See app/admin/course/[id].tsx's
 * discardIfUnsaved. */
export async function discardUnsavedUpload(url: string): Promise<void> {
  if (!url.startsWith('b2:')) return;
  try {
    await request<void>(`/api/v1/uploads/object?url=${encodeURIComponent(url)}`, { method: 'DELETE' });
  } catch {
    // best-effort only
  }
}

/** Uploads a teacher photo or chapter cover image — same direct-to-B2 path
 * as uploadVideo, see uploadFile's docstring above. `uri` should already be
 * the final CROPPED image file (see components/ImageCropPicker.tsx), not
 * the raw picker output. */
export function uploadImage(uri: string, fileName: string, mimeType: string): Promise<string> {
  return uploadFile(uri, fileName, mimeType, 'image');
}

export async function getToken(): Promise<string | null> {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function setToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}

/**
 * A failed request. `message` is the Arabic sentence to show the user
 * (see lib/errors.ts); `detail` is the server's original text, for code
 * that needs to read it (numbers in a cooldown message, for instance).
 */
export class ApiError extends Error {
  public detail: string;
  constructor(
    public status: number,
    detail: unknown,
  ) {
    super(translateApiError(status, detail));
    this.detail = typeof detail === 'string' ? detail : JSON.stringify(detail);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { auth?: boolean; form?: boolean } = {},
): Promise<T> {
  const { auth = true, form = false, headers, ...rest } = options;
  const finalHeaders: Record<string, string> = {
    ...(form ? {} : { 'Content-Type': 'application/json' }),
    ...(headers as Record<string, string> | undefined),
  };

  let sentToken = false;
  if (auth) {
    const token = await getToken();
    if (token) {
      finalHeaders.Authorization = `Bearer ${token}`;
      sentToken = true;
    }
  }

  let res: Response;
  try {
    res = await fetch(`${getApiBaseUrl()}${path}`, { ...rest, headers: finalHeaders });
  } catch (e) {
    // Never reached the server at all — see lib/network.ts.
    setOffline(true);
    throw e;
  }
  setOffline(false);

  if (res.status === 401 && sentToken) {
    // The saved login was rejected (expired or revoked) — sign out once and
    // let the app show the login screen; see lib/session.ts.
    await setToken(null);
    notifySessionExpired();
  }

  if (!res.ok) {
    let detail: unknown = res.statusText;
    try {
      const body = await res.json();
      detail = body.detail ?? detail;
    } catch {
      // ignore — non-JSON error body
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

// --- Auth -------------------------------------------------------------
// Deliberately does NOT log the student in — the returned account has
// is_verified: false until /verify-email succeeds (see AuthContext.register,
// which stays logged-out after this and lets the caller — RegisterScreen —
// navigate to the verify-email screen next).
export function register(email: string, password: string, fullName?: string) {
  return request<User>('/api/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, full_name: fullName }),
    auth: false,
  });
}

export async function login(email: string, password: string): Promise<User> {
  const body = new URLSearchParams({ username: email, password });
  const { access_token } = await request<{ access_token: string }>('/api/v1/auth/login', {
    method: 'POST',
    body: body.toString(),
    form: true,
    auth: false,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  await setToken(access_token);
  return getCurrentUser();
}

/** Confirms the 6-digit code emailed at sign-up (or resent below) — success
 * both verifies the account AND logs the student in, same as login() does,
 * so there's no separate "now go log in" step after this. */
export async function verifyEmail(email: string, code: string): Promise<User> {
  const { access_token } = await request<{ access_token: string }>('/api/v1/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ email, code }),
    auth: false,
  });
  await setToken(access_token);
  return getCurrentUser();
}

/** Requests a fresh code — the backend enforces its own cooldown between
 * calls (settings.VERIFICATION_RESEND_COOLDOWN_SECONDS) and surfaces it as a
 * 429 ApiError with a human-readable wait time in the message. */
export function resendVerification(email: string) {
  return request<{ message: string }>('/api/v1/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
    auth: false,
  });
}

/** Emails a 6-digit code for setting a new password. The server answers
 * the same whether or not the email has an account. A 429 ApiError carries
 * the remaining cooldown seconds in its message. */
export function forgotPassword(email: string) {
  return request<{ message: string }>('/api/v1/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
    auth: false,
  });
}

/** Sets a new password using the emailed code and logs the student in. */
export async function resetPassword(email: string, code: string, newPassword: string): Promise<User> {
  const { access_token } = await request<{ access_token: string }>('/api/v1/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, code, new_password: newPassword }),
    auth: false,
  });
  await setToken(access_token);
  return getCurrentUser();
}

export function getCurrentUser() {
  return request<User>('/api/v1/auth/me');
}

export async function logout() {
  await setToken(null);
}

// --- Subjects ---------------------------------------------------------
export function listSubjects() {
  return request<Subject[]>('/api/v1/subjects');
}

export function getSubject(subjectId: string) {
  return request<SubjectDetail>(`/api/v1/subjects/${subjectId}`);
}

export function createSubject(name: string) {
  return request<Subject>('/api/v1/subjects', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

/** Admin-only. Also deletes every chapter and lecture inside the subject
 * (the backend cascades this in one transaction) — the caller should
 * confirm with the person before calling this. */
export function deleteSubject(subjectId: string) {
  return request<void>(`/api/v1/subjects/${subjectId}`, { method: 'DELETE' });
}

/** Subjects the current user may browse/manage by subject — an admin gets
 * every subject (their "All subjects" home screen); an instructor always
 * gets [] now (see myManagedCourses below for their equivalent list). */
export function myManagedSubjects() {
  return request<Subject[]>('/api/v1/subjects/mine/managed');
}

/** Chapters the current user can add lessons/exams to: every chapter for an
 * admin, only the chapter(s) filed under their linked teacher card for an
 * instructor (see linkTeacherAccount below), empty for a student. This is
 * what the instructor branch of app/admin/index.tsx renders — flat, no
 * subject-picking step, since an instructor is scoped to specific chapters
 * now rather than a whole subject. */
export function myManagedCourses() {
  return request<ManagedCourse[]>('/api/v1/courses/mine/managed');
}

/** Aggregated stats for the Teacher Dashboard screen — same chapter scoping
 * as myManagedCourses above (every chapter for an admin, only the
 * instructor's own linked chapters otherwise), rolled up into counts + exam
 * performance server-side instead of a flat list the client would have to
 * aggregate itself. */
export function myDashboard() {
  return request<TeacherDashboard>('/api/v1/courses/mine/dashboard');
}

/** Cross-chapter grades matrix backing the Teacher Dashboard's "درجات
 * الطلاب في الامتحانات" table — same chapter scoping as myDashboard. */
export function getGradesMatrix() {
  return request<GradesMatrixData>('/api/v1/courses/mine/grades-matrix');
}

/** Step 1 of the Dashboard's "تحميل كملف Excel" flow: mints a short-lived,
 * single-purpose token while we still have a normal auth header. The
 * screen then builds a plain https:// link with this token as a query
 * param and opens it via Linking.openURL — see
 * GET /api/v1/courses/mine/grades-matrix/export, which is what actually
 * accepts the token (a browser download can't attach our Authorization
 * header itself). */
export function getGradesMatrixExportLink() {
  return request<{ token: string }>('/api/v1/courses/mine/grades-matrix/export-link');
}

/** One chapter's student-activity report — every student who has opened a
 * lecture or attempted an exam in this chapter, with exactly which
 * lectures/exams they still haven't touched. Backs the Teacher Dashboard's
 * per-chapter report screen (app/admin/course/[id]/report.tsx). */
export function getCourseStudentReport(courseId: string) {
  return request<CourseStudentReport>(`/api/v1/courses/${courseId}/student-report`);
}

// --- Courses & lessons --------------------------------------------------
export function listCourses() {
  return request<Course[]>('/api/v1/courses');
}

export function getCourse(courseId: string) {
  return request<CourseDetail>(`/api/v1/courses/${courseId}`);
}

export function createCourse(input: CourseCreateInput) {
  return request<Course>('/api/v1/courses', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateCourse(courseId: string, input: CourseUpdateInput) {
  return request<Course>(`/api/v1/courses/${courseId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteCourse(courseId: string) {
  return request<void>(`/api/v1/courses/${courseId}`, { method: 'DELETE' });
}

// --- Teachers (display cards, not real accounts — see lib/types.ts's Teacher) --
export function listTeachers(subjectId: string) {
  return request<Teacher[]>(`/api/v1/subjects/${subjectId}/teachers`);
}

/** The signed-in instructor's OWN teacher card (looked up server-side by
 * their linked account), used by app/admin/groups.tsx to reach their own
 * teacher_id for the groups + attendance endpoints — works even when they
 * have no chapters assigned yet, unlike deriving it from myManagedCourses.
 * Rejects with a 404 ApiError if their account isn't linked to any teacher
 * card yet. */
export function myTeacherProfile() {
  return request<Teacher>('/api/v1/teachers/mine');
}

export function createTeacher(input: TeacherCreateInput) {
  return request<Teacher>('/api/v1/teachers', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTeacher(teacherId: string, input: TeacherUpdateInput) {
  return request<Teacher>(`/api/v1/teachers/${teacherId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

/** Fails with a 400 ApiError if any chapter still has this teacher
 * assigned — see backend/app/api/routes/teachers.py's delete_teacher. */
export function deleteTeacher(teacherId: string) {
  return request<void>(`/api/v1/teachers/${teacherId}`, { method: 'DELETE' });
}

/** Links a real instructor account (found by email — they must already
 * have registered) to this teacher card, granting it edit access to every
 * chapter filed under this teacher. Promotes the account to role=instructor
 * if it's currently just a student. Fails with a 400 ApiError if that
 * account is already linked to a different teacher card, or a 404 if no
 * account exists with that email. */
export function linkTeacherAccount(teacherId: string, email: string) {
  return request<Teacher>(`/api/v1/teachers/${teacherId}/link`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

/** Removes this teacher card's linked account, if any — the account itself
 * keeps existing (and keeps its role) either way. */
export function unlinkTeacherAccount(teacherId: string) {
  return request<Teacher>(`/api/v1/teachers/${teacherId}/link`, { method: 'DELETE' });
}

export function getLesson(lessonId: string) {
  return request<LessonDetail>(`/api/v1/lessons/${lessonId}`);
}

export function createLesson(input: LessonCreateInput) {
  return request<LessonDetail>('/api/v1/lessons', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function deleteLesson(lessonId: string) {
  return request<void>(`/api/v1/lessons/${lessonId}`, { method: 'DELETE' });
}

export function updateLesson(lessonId: string, input: LessonUpdateInput) {
  return request<LessonDetail>(`/api/v1/lessons/${lessonId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

// --- Progress -------------------------------------------------------------
/** Streak + per-course progress for the home screen. */
export function getProgressSummary() {
  return request<ProgressSummary>('/api/v1/progress/summary');
}

export function listProgress() {
  return request<ProgressEntry[]>('/api/v1/progress');
}

export function updateProgress(lessonId: string, completionPercent: number) {
  return request<ProgressEntry>('/api/v1/progress', {
    method: 'PUT',
    body: JSON.stringify({ lesson_id: lessonId, completion_percent: completionPercent }),
  });
}

/** Called by the video player whenever it detects a forward jump in
 * playback bigger than normal watching could produce (see
 * components/LessonVideoPlayer.tsx's onSkip) — bumps this student's
 * skip_count/skipped_seconds on this lesson so the Teacher Dashboard can
 * flag it (see TeacherDashboard's video_skip_flags). Purely informational;
 * never blocks or slows down playback. */
export function reportVideoSkip(lessonId: string, skippedSeconds: number) {
  return request<ProgressEntry>('/api/v1/progress/skip', {
    method: 'POST',
    body: JSON.stringify({ lesson_id: lessonId, skipped_seconds: skippedSeconds }),
  });
}

// --- Segment quiz questions -------------------------------------------------
/** Every question for one lecture, ordered by pause_at_seconds (the "no
 * specific pause point" group sorts last), each carrying the current
 * student's latest attempt if any — see app/lessons/[id].tsx for how these
 * are grouped into per-part quizzes. */
export function getLessonQuestions(lessonId: string) {
  return request<Question[]>(`/api/v1/lessons/${lessonId}/questions`);
}

export function submitQuestionAttempt(questionId: string, submittedAnswer: string) {
  return request<QuestionAttemptResult>(`/api/v1/questions/${questionId}/attempts`, {
    method: 'POST',
    body: JSON.stringify({ submitted_answer: submittedAnswer }),
  });
}

// --- Segment quiz questions: instructor/admin authoring ---------------------
export function getLessonQuestionsAdmin(lessonId: string) {
  return request<QuestionAdmin[]>(`/api/v1/lessons/${lessonId}/questions/admin`);
}

export function createQuestion(input: QuestionCreateInput) {
  return request<QuestionAdmin>('/api/v1/questions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateQuestion(questionId: string, input: QuestionUpdateInput) {
  return request<QuestionAdmin>(`/api/v1/questions/${questionId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteQuestion(questionId: string) {
  return request<void>(`/api/v1/questions/${questionId}`, { method: 'DELETE' });
}

// --- AI Physics Assistant --------------------------------------------------
/** `imageBase64` is raw base64 (no "data:image/...;base64," prefix) of a
 * photo the student attached — see AssistantScreen's image picker. Optional;
 * the backend reads the photo instead of/alongside `question` when present
 * (app/services/ai_service.py). */
export function askPhysicsAssistant(question: string, sessionId?: string, imageBase64?: string) {
  return request<AskResponse>('/api/v1/ai/ask', {
    method: 'POST',
    body: JSON.stringify({ question, session_id: sessionId ?? null, image_base64: imageBase64 ?? null }),
  });
}

export function getChatHistory(sessionId: string) {
  return request<ChatMessage[]>(`/api/v1/ai/sessions/${sessionId}/history`);
}

export function getAiUsage() {
  return request<UsageInfo>('/api/v1/ai/usage');
}

// --- Admin: users & AI limits --------------------------------------------
/** Admin-only. Every registered account, oldest first. */
export function listAllUsers() {
  return request<User[]>('/api/v1/admin/users');
}

/** Admin-only. `dailyLimit: null` clears the override and reverts this
 * account to its plan's default AI question limit. Has no effect on an
 * admin-role account — those are always unlimited (see User.effective_ai_daily_limit). */
export function setUserAiLimit(userId: string, dailyLimit: number | null) {
  return request<User>(`/api/v1/admin/users/${userId}/ai-limit`, {
    method: 'PUT',
    body: JSON.stringify({ daily_limit: dailyLimit }),
  });
}

/** Admin-only. Grants `extra` more questions for TODAY only — e.g. a
 * student ran out and asked for a few more — without touching their
 * permanent daily limit. Stacks with any bonus already granted today. */
/** Admin sets a new password for an account (a student who forgot theirs
 * and never got the reset email). */
export function adminSetUserPassword(userId: string, newPassword: string) {
  return request<void>(`/api/v1/admin/users/${userId}/password`, {
    method: 'PUT',
    body: JSON.stringify({ new_password: newPassword }),
  });
}

export function grantAiBonusQuestions(userId: string, extra: number) {
  return request<User>(`/api/v1/admin/users/${userId}/ai-bonus`, {
    method: 'POST',
    body: JSON.stringify({ extra }),
  });
}

// --- Per-lecture view limits (admin) -------------------------------------
// See app/lessons/[id].tsx (student-side enforcement) and
// app/admin/video-views.tsx (this admin screen) for the full feature.

export function listUserLessonViews(userId: string) {
  return request<LessonViewInfo[]>(`/api/v1/admin/users/${userId}/lesson-views`);
}

export function grantBonusViews(userId: string, lessonId: string, extra: number) {
  return request<LessonViewInfo>(`/api/v1/admin/users/${userId}/lessons/${lessonId}/bonus-views`, {
    method: 'POST',
    body: JSON.stringify({ extra }),
  });
}

export function resetLessonViews(userId: string, lessonId: string) {
  return request<LessonViewInfo>(`/api/v1/admin/users/${userId}/lessons/${lessonId}/reset-views`, {
    method: 'POST',
  });
}

// --- Per-lecture redemption codes -----------------------------------------
// See lib/types.ts's LessonAccessCode/RedeemCodeResult and
// backend/app/api/routes/lesson_access_codes.py.

/** Instructor/admin. Every code generated for this lecture so far, oldest
 * first — used and unused together (see LessonAccessCode.redeemed). */
export function listLessonCodes(lessonId: string) {
  return request<LessonAccessCode[]>(`/api/v1/lessons/${lessonId}/codes`);
}

/** Instructor/admin. Generates `count` brand-new single-use codes for this
 * lecture — the first call for a lecture is what switches it from "open to
 * any student" into "requires a code" going forward. */
export function generateLessonCodes(lessonId: string, count: number) {
  return request<LessonAccessCode[]>(`/api/v1/lessons/${lessonId}/codes`, {
    method: 'POST',
    body: JSON.stringify({ count }),
  });
}

/** Instructor/admin. Only works on a code nobody has redeemed yet — the
 * backend rejects removing one that's already unlocked a student's video. */
export function deleteLessonCode(lessonId: string, codeId: string) {
  return request<void>(`/api/v1/lessons/${lessonId}/codes/${codeId}`, { method: 'DELETE' });
}

/** Student. Redeems one code, unlocking whichever lecture it belongs to for
 * the signed-in student — see app/(tabs)/courses/[subjectId]/[courseId].tsx.
 * Throws an ApiError (404 invalid code, 409 already used by someone else)
 * the caller shows inline; redeeming a code you already redeemed yourself
 * succeeds again rather than erroring. */
export function redeemLessonCode(code: string) {
  return request<RedeemCodeResult>('/api/v1/lessons/redeem', {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

// --- Standalone exams -------------------------------------------------------
// See lib/types.ts's Exam* types and backend/app/api/routes/exams.py.

/** Instructor/admin. Every standalone exam in this chapter, ordered by
 * order_index. */
export function listCourseExams(courseId: string) {
  return request<ExamAdmin[]>(`/api/v1/exams/course/${courseId}`);
}

/** Instructor/admin. Every completed sitting of one exam — the
 * teacher-facing "grades" view (app/admin/exam/[id]/attempts.tsx and the
 * per-chapter student report at app/admin/course/[id]/report.tsx). */
/** Instructor/admin. Overall results + per-question difficulty for one
 * exam, hardest question first. */
export function getExamAnalytics(examId: string) {
  return request<ExamAnalytics>(`/api/v1/exams/${examId}/analytics`);
}

export function getExamAttempts(examId: string) {
  return request<ExamAttemptsData>(`/api/v1/exams/${examId}/attempts`);
}

/** Instructor/admin. Single-exam fetch by id — for the exam-questions
 * management screen (app/admin/exam/[id].tsx), which only has the exam's
 * own id in its route params. */
export function getExam(examId: string) {
  return request<ExamAdmin>(`/api/v1/exams/${examId}`);
}

export function createExam(input: ExamCreateInput) {
  return request<ExamAdmin>('/api/v1/exams', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateExam(examId: string, input: ExamUpdateInput) {
  return request<ExamAdmin>(`/api/v1/exams/${examId}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteExam(examId: string) {
  return request<void>(`/api/v1/exams/${examId}`, { method: 'DELETE' });
}

/** Instructor/admin — same shape as getLessonQuestionsAdmin but for an
 * exam's questions. */
export function getExamQuestionsAdmin(examId: string) {
  return request<QuestionAdmin[]>(`/api/v1/exams/${examId}/questions/admin`);
}

/** Student. Whether this student has already passed the exam, and whether
 * there's an in-progress attempt to resume — check this before showing a
 * "start exam" button so a returning student sees a result/resume screen
 * instead. */
export function getExamStatus(examId: string) {
  return request<ExamStatus>(`/api/v1/exams/${examId}/status`);
}

/** Student. Starts a fresh attempt, or resumes one already in progress (see
 * ExamStatus.in_progress_attempt_id) — either way, `started_at` is the
 * server clock the app's timer must be built from. */
export function startExam(examId: string) {
  return request<ExamStartResult>(`/api/v1/exams/${examId}/start`, { method: 'POST' });
}

/** Student. Uploads a photo of a handwritten solution for one essay
 * question on your open attempt, straight to storage, and returns the value
 * to use as that question's answer. */
export async function uploadExamAnswerPhoto(
  attemptId: string,
  questionId: string,
  uri: string,
  fileName = 'answer.jpg',
  onProgress?: UploadProgressCallback,
): Promise<string> {
  const plan = await request<{ upload_url: string; content_type: string; file_url: string }>(
    `/api/v1/exams/attempts/${attemptId}/answer-photo`,
    { method: 'POST', body: JSON.stringify({ question_id: questionId, file_name: fileName }) },
  );
  const task = FileSystem.createUploadTask(
    plan.upload_url,
    uri,
    {
      httpMethod: 'PUT',
      uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
      headers: { 'Content-Type': plan.content_type },
    },
    (data) => {
      if (onProgress && data.totalBytesExpectedToSend > 0) onProgress(data.totalBytesSent / data.totalBytesExpectedToSend);
    },
  );
  const result = await task.uploadAsync();
  if (!result || result.status < 200 || result.status >= 300) {
    throw new ApiError(result?.status ?? 0, `Photo upload failed: HTTP ${result?.status ?? 'unknown'}`);
  }
  return plan.file_url;
}

/** Student. Reopen one of your own submitted attempts — e.g. to see the
 * final score after the teacher graded your essay answers. */
export function getAttemptResult(attemptId: string) {
  return request<ExamSubmitResult>(`/api/v1/exams/attempts/${attemptId}/result`);
}

/** Instructor/admin. Every exam with essay answers waiting to be graded,
 * most waiting first — scoped to the teacher's own chapters. */
export function listPendingReviews() {
  return request<PendingReviewGroup[]>('/api/v1/exams/reviews/pending');
}

/** Instructor/admin. Essay answers to grade (pending, oldest first) or
 * already graded (most recent first). */
export function listExamReviews(examId: string, status: 'pending' | 'reviewed' = 'pending') {
  return request<ReviewItem[]>(`/api/v1/exams/${examId}/reviews?status=${status}`);
}

/** Instructor/admin. Grade (or re-grade) one essay answer. */
export function reviewEssayAnswer(questionAttemptId: string, pointsAwarded: number, comment?: string) {
  return request<ReviewResult>(`/api/v1/exams/answers/${questionAttemptId}/review`, {
    method: 'POST',
    body: JSON.stringify({ points_awarded: pointsAwarded, comment: comment || null }),
  });
}

/** Student. Autosaves the in-progress answers + flagged questions so they
 * survive an app crash, and so a time-limited attempt is graded from them
 * if time runs out. Throws a 409 ApiError ("time_up") once the limit has
 * passed — the server has already submitted the attempt by then. */
export function saveExamDraft(attemptId: string, answers: Record<string, string>, flaggedQuestionIds: string[]) {
  return request<void>(`/api/v1/exams/attempts/${attemptId}/draft`, {
    method: 'PUT',
    body: JSON.stringify({ answers, flagged_question_ids: flaggedQuestionIds }),
  });
}

/** Student. Submits every answer at once and gets back the graded result —
 * see ExamSubmitResult. Throws a 409 ApiError if this attempt was already
 * submitted (e.g. a double-tap). */
export function submitExam(attemptId: string, answers: ExamAnswerSubmit[]) {
  return request<ExamSubmitResult>(`/api/v1/exams/attempts/${attemptId}/submit`, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });
}

// --- Security notifications ----------------------------------------------
/** Fires (best-effort, errors swallowed) whenever the hidden server-settings
 * screen is reached or an access code is tried — see app/server-settings.tsx.
 * No auth (that screen is reachable while logged out on purpose), and never
 * throws so a slow or unreachable backend can't get in the way of that
 * screen's own UI or block a genuine attempt to use it while testing. */
export async function reportServerSettingsAttempt(
  event: 'opened' | 'unlock_success' | 'unlock_failed',
): Promise<void> {
  try {
    await request<void>('/api/v1/security/server-settings-attempt', {
      method: 'POST',
      body: JSON.stringify({ event }),
      auth: false,
    });
  } catch {
    // best-effort only — a failed notification should never block this screen
  }
}

export async function getSavedAssistantSessionId(): Promise<string | null> {
  return SecureStore.getItemAsync(ASSISTANT_SESSION_KEY);
}

export async function setSavedAssistantSessionId(sessionId: string | null): Promise<void> {
  if (sessionId) {
    await SecureStore.setItemAsync(ASSISTANT_SESSION_KEY, sessionId);
  } else {
    await SecureStore.deleteItemAsync(ASSISTANT_SESSION_KEY);
  }
}

export async function getSavedLanguage(): Promise<'ar' | 'en' | null> {
  const v = await SecureStore.getItemAsync(LANGUAGE_KEY);
  return v === 'ar' || v === 'en' ? v : null;
}

export async function setSavedLanguage(language: 'ar' | 'en'): Promise<void> {
  await SecureStore.setItemAsync(LANGUAGE_KEY, language);
}

// ── Teacher groups ────────────────────────────────────────────────────────────

export function listTeacherGroups(teacherId: string): Promise<TeacherGroup[]> {
  return request<TeacherGroup[]>(`/api/v1/teachers/${teacherId}/groups`);
}

export function createTeacherGroup(teacherId: string, name: string): Promise<TeacherGroup> {
  return request<TeacherGroup>(`/api/v1/teachers/${teacherId}/groups`, {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
}

export function deleteTeacherGroup(teacherId: string, groupId: string): Promise<void> {
  return request<void>(`/api/v1/teachers/${teacherId}/groups/${groupId}`, {
    method: 'DELETE',
  });
}

// ── Attendance (per-student QR code + group scanning) ──────────────────────────

/** The signed-in student's own permanent attendance code — generated
 * lazily server-side the first time this is called. Rendered as a QR code
 * on their profile screen — see app/(tabs)/profile.tsx's MyAttendanceCode. */
export function getMyStudentCode(): Promise<StudentCode> {
  return request<StudentCode>('/api/v1/students/me/code');
}

/** Scans one student's code into `groupId` for today — see
 * app/admin/attendance/[groupId].tsx. Re-scanning the same student on the
 * same day is a harmless no-op (already_marked: true on the result, not an
 * error). */
export function scanAttendance(code: string, groupId: string): Promise<AttendanceScanResult> {
  return request<AttendanceScanResult>('/api/v1/attendance/scan', {
    method: 'POST',
    body: JSON.stringify({ code, group_id: groupId }),
  });
}

/** Who's been scanned present in this group today — backs the scanner
 * screen's live "Present today" list. */
export function getGroupAttendance(teacherId: string, groupId: string): Promise<GroupAttendance> {
  return request<GroupAttendance>(`/api/v1/teachers/${teacherId}/groups/${groupId}/attendance`);
}

// ── Student enrollment ────────────────────────────────────────────────────────

/** Returns the current student's enrollment status for a specific teacher.
 * Called by the lesson screen right after lesson data loads. */
export function getEnrollmentStatus(teacherId: string): Promise<EnrollmentStatus> {
  return request<EnrollmentStatus>(`/api/v1/enrollment/${teacherId}`);
}

/** Create or update enrollment — called when the student submits EnrollmentModal. */
export function submitEnrollment(teacherId: string, data: EnrollmentSubmit): Promise<EnrollmentStatus> {
  return request<EnrollmentStatus>(`/api/v1/enrollment/${teacherId}`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

// ── Admin: enrollment management ─────────────────────────────────────────────

export function adminGetUserEnrollments(userId: string) {
  return request<Array<{
    teacher_id: string;
    teacher_name: string | null;
    group_id: string | null;
    group_name: string | null;
  }>>(`/api/v1/admin/enrollment/users/${userId}`);
}

export function adminUpdateUserEnrollment(
  userId: string,
  teacherId: string,
  groupId: string | null,
): Promise<EnrollmentStatus> {
  return request<EnrollmentStatus>(
    `/api/v1/admin/enrollment/users/${userId}/teachers/${teacherId}`,
    {
      method: 'PUT',
      body: JSON.stringify({ group_id: groupId }),
    },
  );
}
