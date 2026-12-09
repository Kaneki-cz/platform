export type UserRole = 'student' | 'instructor' | 'admin';

export interface User {
  id: string;
  email: string;
  full_name: string | null;
  plan: 'free' | 'pro';
  role: UserRole;
  // False until the sign-up email-verification code is confirmed (see
  // app/(auth)/verify-email.tsx and backend app/api/routes/auth.py) — always
  // true for accounts that existed before this feature shipped.
  is_verified: boolean;
  // Admin-only fields (present on every UserOut the backend returns, but
  // only really relevant on the admin "AI Question Limits" screen).
  // null override => this account just uses its plan's default limit.
  ai_daily_limit_override: number | null;
  // null = unlimited — always true for role: 'admin' accounts, which are
  // never rate-limited regardless of any override.
  effective_ai_daily_limit: number | null;
  // Extra questions granted for TODAY only (on top of the above) — see
  // setUserAiLimit vs grantAiBonusQuestions in lib/api.ts.
  ai_bonus_questions_today: number;
  // Enrollment info — set the first time the student fills out EnrollmentModal
  // for any teacher. Stored globally (once, not per-teacher). Null until then.
  full_name_ar: string | null;
  grade: string | null;
}

export interface Subject {
  id: string;
  name: string;
  order_index: number;
}

export interface SubjectDetail extends Subject {
  courses: Course[];
}

// The fixed, final set of grade levels a chapter can be filed under —
// MUST match backend/app/schemas/course.py's GradeLevel Literal exactly
// (confirmed with the user as exactly these 4 Arabic strings, no others).
export const GRADE_LEVELS = [
  'الصف الأول الثانوي',
  'الصف الثاني الثانوي - بكالوريا',
  'الصف الثاني الثانوي - عام',
  'الصف الثالث الثانوي - عام',
] as const;

export type GradeLevel = (typeof GRADE_LEVELS)[number];

// A display-card teacher within a subject, admin-managed — can optionally
// be LINKED to a real instructor account (user_id), which is what actually
// grants that account edit access to every chapter filed under this
// teacher (see backend/app/models/teacher.py and app/api/deps.py's
// ensure_can_manage_course). linked_email/linked_full_name are only ever
// set when user_id is — see lib/api.ts's linkTeacherAccount/unlinkTeacherAccount.
export interface Teacher {
  id: string;
  subject_id: string;
  name: string;
  photo_url: string | null;
  order_index: number;
  user_id: string | null;
  linked_email: string | null;
  linked_full_name: string | null;
}

export interface TeacherCreateInput {
  subject_id: string;
  name: string;
  photo_url?: string;
  order_index?: number;
}

export interface TeacherUpdateInput {
  name?: string;
  photo_url?: string;
  order_index?: number;
}

export interface Course {
  id: string;
  subject_id: string;
  title: string;
  description: string | null;
  grade_level: GradeLevel | null;
  teacher_id: string | null;
  cover_image_url: string | null;
  order_index: number;
}

// One row in "chapters you manage" (GET /api/v1/courses/mine/managed) — see
// lib/api.ts's myManagedCourses. Just a Course plus its parent subject's
// name, since this list is flat (no subject-picking step) and needs to show
// which subject each chapter belongs to. This is what the instructor branch
// of app/admin/index.tsx renders instead of the subject list an admin sees.
export interface ManagedCourse extends Course {
  subject_name: string;
}

// One chapter's row in the Teacher Dashboard's per-chapter performance list
// (GET /api/v1/courses/mine/dashboard) — see lib/api.ts's myDashboard.
// avg_score_percent/exam_attempt_count are 0/null for a chapter with no
// completed exam attempts yet, so the screen can tell "no data yet" apart
// from "0%".
export interface DashboardChapter {
  id: string;
  title: string;
  lecture_count: number;
  exam_attempt_count: number;
  avg_score_percent: number | null;
}

// Real watch-activity rollup for the dashboard's "نشاط المشاهدة" section —
// built server-side from LessonProgress.completion_percent (reported by
// app/lessons/[id].tsx on every ~10% step of playback, see updateProgress
// in lib/api.ts). null on TeacherDashboard below when nobody has watched
// anything in any managed chapter yet.
export interface VideoActivity {
  watched_lessons_count: number;
  total_views: number;
  avg_completion_percent: number;
  completed_views_count: number;
  low_completion_views_count: number;
}

// One row in a chapter's student report (GET
// /api/v1/courses/{id}/student-report) — see lib/api.ts's
// getCourseStudentReport. There's no fixed class roster in this app, so this
// only ever lists students who have touched the chapter at all (opened a
// lecture or attempted an exam); missing_lesson_titles/missing_exam_titles
// are exactly what that student has zero activity on.
export interface StudentReportRow {
  user_id: string;
  full_name: string | null;
  email: string;
  watched_lessons_count: number;
  missing_lesson_titles: string[];
  attempted_exams_count: number;
  missing_exam_titles: string[];
  // Summed across every lecture of THIS chapter only (unlike the
  // dashboard's video_skip_flags below, which is cross-chapter) — 0 for a
  // student with no detected skips in this chapter.
  skip_count: number;
  skipped_seconds: number;
}

// One (student, lecture) pair worth a teacher's attention on the Teacher
// Dashboard — this student's skip_count/skipped_seconds on this lecture
// crossed the backend's flagging bar. A nudge list, not a full audit log —
// see backend/app/api/routes/courses.py's my_dashboard.
export interface VideoSkipFlag {
  user_id: string;
  full_name: string | null;
  email: string;
  lesson_title: string;
  course_title: string;
  skip_count: number;
  skipped_seconds: number;
}

// One suspiciously fast completed exam attempt worth a teacher's attention
// on the Teacher Dashboard — rolled up across every chapter they manage
// (see ExamAttemptRow.is_fast for the same rule applied one exam at a
// time). A nudge list, not a full audit log.
export interface ExamSpeedFlag {
  user_id: string;
  full_name: string | null;
  email: string;
  exam_title: string;
  course_title: string;
  score_percent: number | null;
  duration_seconds: number;
  question_count: number;
  seconds_per_question: number;
}

export interface CourseStudentReport {
  course_id: string;
  course_title: string;
  lectures_count: number;
  exams_count: number;
  students: StudentReportRow[];
}

// Aggregated stats backing the Teacher Dashboard screen — same chapter
// scoping as ManagedCourse above (every chapter for an admin, only the
// instructor's own linked chapters otherwise), rolled up into counts + exam
// performance. avg_score_percent/pass_rate_percent are null (not 0) when
// nobody has completed a standalone exam yet in any managed chapter.
export interface TeacherDashboard {
  chapters_count: number;
  lectures_count: number;
  avg_score_percent: number | null;
  pass_rate_percent: number | null;
  chapters: DashboardChapter[];
  video_activity: VideoActivity | null;
  // Both empty (never null) when nothing has crossed the flagging bar yet.
  video_skip_flags: VideoSkipFlag[];
  exam_speed_flags: ExamSpeedFlag[];
}

// One row in the Teacher Dashboard's cross-chapter grades matrix (GET
// /api/v1/courses/mine/grades-matrix) — one student's one completed exam
// attempt, alongside that same student's own rolling averages for context.
// student_code is always null for now — see backend's own comment on this
// same field for why (a placeholder ahead of the per-student QR feature,
// which now exists — see StudentCode above — but this column hasn't been
// wired up to it yet).
export interface StudentExamGradeRow {
  user_id: string;
  full_name: string | null;
  email: string;
  student_code: string | null;
  course_id: string;
  course_title: string;
  // The chapter's OWN assigned grade level (Course.grade_level) — null for
  // a chapter that was never filed under one. Deliberately NOT the
  // student's own enrolled grade.
  course_grade_level: string | null;
  exam_id: string;
  exam_title: string;
  correct_count: number;
  question_count: number;
  score_percent: number | null;
  passed: boolean;
  submitted_at: string;
  // This student's average score across their completed attempts in the
  // last 30 days, across every exam in every chapter this teacher manages.
  month_avg_score_percent: number | null;
  // This student's average score across ALL of their completed attempts
  // within this row's own chapter — all-time, not time-boxed.
  chapter_avg_score_percent: number | null;
}

export interface GradesMatrixData {
  rows: StudentExamGradeRow[];
}

// One student's one completed sitting of an exam — the teacher-facing
// "grades" view (GET /api/v1/exams/{examId}/attempts). is_fast flags an
// attempt whose average time-per-question fell suspiciously low — a nudge
// for the teacher to take a closer look, never something that blocks or
// penalizes the student.
export interface ExamAttemptRow {
  attempt_id: string;
  user_id: string;
  full_name: string | null;
  email: string;
  score_percent: number | null;
  // Raw "X out of Y correct" — pair with the parent ExamAttemptsData's
  // question_count for the denominator.
  correct_count: number;
  passed: boolean;
  duration_seconds: number | null;
  started_at: string;
  submitted_at: string | null;
  is_fast: boolean;
  // Essay answers still waiting for a teacher's grade (score_percent null).
  pending_review?: boolean;
}

export interface ExamAttemptsData {
  exam_id: string;
  exam_title: string;
  question_count: number;
  attempts: ExamAttemptRow[];
}

export interface Lesson {
  id: string;
  title: string;
  video_url: string | null;
  // Same b2:<key> / http(s):// / /media/... convention as Course.cover_image_url
  // — lets the chapter screen render lectures as poster cards, same visual
  // treatment as chapters get on the subject screen. null = show a
  // placeholder tile (the common case for a lecture with no cover set).
  cover_image_url: string | null;
  order_index: number;
  // True when this lecture has no segment quizzes, or the signed-in student
  // has passed every one of them — computed server-side per-request (see
  // GET /api/v1/courses/{id} in the backend). Locks the NEXT lecture in the
  // chapter list until this one's segment quizzes are cleared; see
  // app/(tabs)/courses/[subjectId]/index.tsx and app/lessons/[id].tsx.
  quiz_passed: boolean;
  // How many times ONE student account may open this lecture's video — null
  // (the default) means unlimited. Set per-lecture from the admin "Lectures"
  // screen; enforced server-side in GET /api/v1/lessons/{id}. See
  // app/admin/video-views.tsx for how an admin fixes up a student who hit
  // this by mistake (e.g. an accidental reload).
  max_views: number | null;
  // True once an instructor/admin has generated at least one redemption
  // code for this lecture (see lib/api.ts's generateLessonCodes) — false for
  // every lecture that never opted into this, same as max_views being null.
  // Independent of quiz_passed/max_views: a lecture can be code-gated with
  // or without also having a view limit. Only ever meaningful for a
  // signed-in STUDENT (always false for instructors/admins, who are never
  // gated — see backend/app/api/routes/courses.py's _annotate_code_gate).
  requires_code: boolean;
  // Meaningless when requires_code is false. True once the signed-in
  // student has redeemed ANY code for this specific lecture — see
  // app/(tabs)/courses/[subjectId]/[courseId].tsx for the "enter a code"
  // prompt shown while this is false.
  code_unlocked: boolean;
  // True once the signed-in student is blocked from this lecture by one or
  // more unpassed standalone Exams earlier in the same chapter (see the
  // `exams` array on CourseDetail below) — always false for
  // instructors/admins, and for any lecture with exempt_from_exam_gate set.
  // video_url is already null server-side whenever this is true.
  locked_by_exam: boolean;
  // Admin-only escape hatch: this lecture stays reachable even though an
  // earlier standalone exam in the chapter hasn't been passed yet. Shown
  // as a toggle on the admin lecture-edit form.
  exempt_from_exam_gate: boolean;
}

export interface LessonDetail extends Lesson {
  content: string | null;
  // TeacherProfile.id of the teacher who owns this lesson's chapter — used by
  // the lesson screen to call the enrollment check. Null when the chapter has
  // no teacher card assigned.
  teacher_id: string | null;
  // The next three are only ever meaningful for a signed-in STUDENT on a
  // max_views-capped lesson (null/false otherwise — instructors/admins are
  // never capped, and uncapped lessons don't track this at all). See
  // app/lessons/[id].tsx: when view_limit_reached is true, video_url above
  // is already null (the backend won't hand it back), so the screen shows a
  // locked message instead of trying to render a player.
  views_used: number | null;
  views_allowed: number | null;
  view_limit_reached: boolean;
}

// ── Teacher groups + student enrollment ───────────────────────────────────────

export interface TeacherGroup {
  id: string;
  name: string;
}

export interface EnrollmentStatus {
  enrolled: boolean;
  // True when the student is enrolled but has no group assigned while the
  // teacher now has groups — mobile should re-show the group picker.
  needs_group: boolean;
  available_groups: TeacherGroup[];
  current_group_id: string | null;
  full_name_ar: string | null;
  grade: string | null;
}

export interface EnrollmentSubmit {
  full_name_ar: string;
  grade: GradeLevel;
  group_id: string | null;
}

// ── Attendance (per-student QR code + group scanning) ──────────────────────────
// Real in-person attendance for a physical tutoring session — separate from
// LessonProgress (video-watch tracking) and LessonAccessCode (per-lecture
// unlock codes). See backend/app/models/attendance.py.

// GET /api/v1/students/me/code — a student's own permanent code, generated
// lazily server-side the first time it's requested. Rendered as a QR code
// on their profile screen (see app/(tabs)/profile.tsx).
export interface StudentCode {
  code: string;
}

// What POST /api/v1/attendance/scan returns right after a successful scan —
// enough for the scanner screen to flash a name without a second round
// trip. already_marked is true (not an error) when this student was
// already scanned into this group today.
export interface AttendanceScanResult {
  user_id: string;
  full_name: string | null;
  email: string;
  group_id: string;
  group_name: string;
  session_date: string;
  already_marked: boolean;
}

// One present student in GroupAttendance below.
export interface AttendanceRow {
  user_id: string;
  full_name: string | null;
  email: string;
  scanned_at: string;
}

// GET /api/v1/teachers/{teacherId}/groups/{groupId}/attendance — who's been
// scanned present in this group today (see app/admin/attendance/[groupId].tsx).
export interface GroupAttendance {
  group_id: string;
  group_name: string;
  session_date: string;
  present: AttendanceRow[];
}

// One student's view-count standing on one max_views-capped lesson — see
// GET /api/v1/admin/users/{id}/lesson-views and app/admin/video-views.tsx.
export interface LessonViewInfo {
  lesson_id: string;
  lesson_title: string;
  course_title: string;
  max_views: number;
  view_count: number;
  bonus_views: number;
  views_allowed: number;
  view_limit_reached: boolean;
}

export interface CourseDetail extends Course {
  lessons: Lesson[];
  // Empty for the common case (a chapter with no standalone exams) — see
  // app/(tabs)/courses/[subjectId]/[courseId].tsx, which renders these
  // interleaved with `lessons` by order_index.
  exams: ExamSummary[];
}

// --- Per-lecture redemption codes (admin-generated, student-redeemed) -----
// See backend/app/models/lesson_access_code.py. A code unlocks ONE specific
// lecture for whichever student redeems it, is single-use, and is unique
// across the WHOLE platform (never just within one lecture) — see
// app/admin/course/[id].tsx (generate/manage) and
// app/(tabs)/courses/[subjectId]/[courseId].tsx (student redeem prompt).
export interface LessonAccessCode {
  id: string;
  code: string;
  redeemed: boolean;
  redeemed_at: string | null;
  created_at: string;
}

export interface RedeemCodeResult {
  lesson_id: string;
  course_id: string;
  lesson_title: string;
}

export interface ProgressEntry {
  lesson_id: string;
  completion_percent: number;
}

export interface VisualizationPayload {
  type: 'motion_diagram' | 'graph' | 'free_body_diagram' | 'circuit' | 'wave' | 'vector_field' | string;
  data: Record<string, unknown>;
}

export interface AskResponse {
  session_id: string;
  answer: string;
  steps: string[];
  visualization: VisualizationPayload | null;
  // null = unlimited (always true for admin accounts). daily_limit is the
  // TOTAL available today — base limit plus any bonus_questions_today.
  remaining_today: number | null;
  daily_limit: number | null;
  bonus_questions_today: number;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  visualization: VisualizationPayload | null;
  created_at: string;
}

/** Today's AI-question quota — see GET /api/v1/ai/usage and the
 * remaining_today/daily_limit fields on AskResponse. null = unlimited. */
export interface UsageInfo {
  used_today: number;
  daily_limit: number | null;
  remaining_today: number | null;
  bonus_questions_today: number;
}

// --- Instructor / admin content-management -------------------------------
export interface CourseCreateInput {
  // Optional because an instructor creating their own chapter never sends
  // one — the server derives it from their linked TeacherProfile (see
  // backend/app/api/routes/courses.py's create_course). Still required in
  // practice for an admin's request, which is enforced server-side, not by
  // this type.
  subject_id?: string;
  title: string;
  description?: string;
  grade_level?: GradeLevel;
  teacher_id?: string;
  cover_image_url?: string;
  order_index?: number;
}

export interface CourseUpdateInput {
  title?: string;
  description?: string;
  grade_level?: GradeLevel;
  teacher_id?: string | null;
  cover_image_url?: string;
  order_index?: number;
}

export interface LessonCreateInput {
  course_id: string;
  title: string;
  content?: string;
  video_url?: string;
  cover_image_url?: string | null;
  order_index?: number;
  max_views?: number | null;
  exempt_from_exam_gate?: boolean;
}

export interface LessonUpdateInput {
  title?: string;
  content?: string;
  video_url?: string;
  // Explicitly pass null (not undefined) to clear a lecture's cover image —
  // same "explicit null is a real update, omitted is not" convention as
  // Question.image_url (see backend/app/api/routes/questions.py).
  cover_image_url?: string | null;
  order_index?: number;
  // Explicitly pass null (not undefined) to clear a lecture's view cap back
  // to unlimited — see PUT /api/v1/lessons/{id}, which only applies fields
  // actually present in the request body.
  max_views?: number | null;
  exempt_from_exam_gate?: boolean;
}

// --- Segment quiz questions ------------------------------------------------
// A lecture's video can be split into "parts" — every Question sharing the
// same pause_at_seconds belongs to the same part's quiz, shown when
// playback reaches that timestamp (null = shown once the video ends
// instead). See app/lessons/[id].tsx and app/components/LessonVideoPlayer.tsx.
// 'essay' = exam-only, graded by the teacher (correct_answer is then a model
// answer / grading notes).
export type QuestionType = 'multiple_choice' | 'numeric' | 'free_response' | 'essay' | string;

export interface QuestionAttemptState {
  is_correct: boolean;
}

export interface Question {
  id: string;
  // Belongs to EXACTLY ONE of lesson_id (an in-video segment quiz
  // question) or exam_id (a standalone-exam question — see the Exam types
  // below). Both optional for that reason.
  lesson_id?: string | null;
  exam_id?: string | null;
  prompt: string;
  question_type: QuestionType;
  // multiple_choice: {"A": "...", "B": "..."} — see QuestionAdmin's own
  // authoring form for how these are entered.
  choices: Record<string, string> | null;
  pause_at_seconds: number | null;
  // An optional diagram/photo of the physics problem, rendered above the
  // prompt via <ResolvedImage> — same b2:/http/relative resolution as a
  // teacher photo or chapter cover. Null for a question with no image.
  image_url: string | null;
  // This student's most recent attempt at this question, if any — lets the
  // app resume a partially-answered segment without a second round-trip.
  your_attempt: QuestionAttemptState | null;
}

export interface QuestionAttemptResult {
  is_correct: boolean;
  correct_answer: string;
  explanation: string | null;
}

// Instructor/admin authoring — includes the answer key, unlike Question.
export interface QuestionAdmin {
  id: string;
  lesson_id?: string | null;
  exam_id?: string | null;
  prompt: string;
  question_type: QuestionType;
  choices: Record<string, string> | null;
  correct_answer: string;
  explanation: string | null;
  pause_at_seconds: number | null;
  image_url: string | null;
  points?: number;
}

export interface QuestionCreateInput {
  // Set exactly one of lesson_id/exam_id.
  lesson_id?: string;
  exam_id?: string;
  prompt: string;
  question_type?: QuestionType;
  choices?: Record<string, string> | null;
  correct_answer: string;
  explanation?: string;
  pause_at_seconds?: number | null;
  image_url?: string | null;
  points?: number;
}

export interface QuestionUpdateInput {
  prompt?: string;
  question_type?: QuestionType;
  choices?: Record<string, string> | null;
  correct_answer?: string;
  explanation?: string;
  pause_at_seconds?: number | null;
  image_url?: string | null;
  points?: number;
}

// --- Standalone exams -------------------------------------------------------
// A full exam attached to a chapter — separate from the in-video segment
// quizzes above. Sits at a specific point in the chapter's lecture order
// (order_index, sharing Lesson.order_index's numbering space) and gates
// every lecture after it until the student passes it (score >=
// passing_percent) — see backend/app/services/exam_gate.py. See
// app/(tabs)/courses/[subjectId]/[courseId].tsx (student: card + take/result
// screen) and app/admin/course/[id].tsx (admin: create/edit + questions).

// The chapter/lecture LIST view's summary of one exam — enough to render an
// exam "card" interleaved with lessons and a start/result button.
export interface ExamSummary {
  id: string;
  title: string;
  order_index: number;
  passing_percent: number;
  question_count: number;
  // Only ever meaningful for a signed-in STUDENT — null for
  // instructors/admins and for a student who hasn't submitted it yet.
  passed: boolean | null;
  best_score_percent: number | null;
  // What the card's button says, for a student; null for staff. Missing on
  // servers older than this field.
  student_state?: 'start' | 'resume' | 'pending' | 'retake' | 'passed' | null;
}

// Instructor/admin management view of one exam.
export interface ExamAdmin {
  id: string;
  course_id: string;
  title: string;
  description: string | null;
  order_index: number;
  passing_percent: number;
  question_count: number;
  pending_reviews?: number;
  total_points?: number;
  // Exam rules — null means no limit. Optional so an older backend that
  // doesn't send them yet still type-checks at runtime.
  time_limit_minutes?: number | null;
  max_attempts?: number | null;
  retake_cooldown_minutes?: number | null;
  shuffle_questions?: boolean;
  shuffle_choices?: boolean;
  show_answers_on_fail?: boolean;
}

export interface ExamCreateInput {
  course_id: string;
  title: string;
  description?: string;
  order_index?: number;
  passing_percent?: number;
  // Exam rules — null means no limit. Optional so an older backend that
  // doesn't send them yet still type-checks at runtime.
  time_limit_minutes?: number | null;
  max_attempts?: number | null;
  retake_cooldown_minutes?: number | null;
  shuffle_questions?: boolean;
  shuffle_choices?: boolean;
  show_answers_on_fail?: boolean;
}

export interface ExamUpdateInput {
  title?: string;
  description?: string;
  order_index?: number;
  passing_percent?: number;
  // Exam rules — null means no limit. Optional so an older backend that
  // doesn't send them yet still type-checks at runtime.
  time_limit_minutes?: number | null;
  max_attempts?: number | null;
  retake_cooldown_minutes?: number | null;
  shuffle_questions?: boolean;
  shuffle_choices?: boolean;
  show_answers_on_fail?: boolean;
}

// What a student sees before deciding to start/resume an exam.
export interface ExamStatus {
  title?: string;
  passed: boolean;
  best_score_percent: number | null;
  // Set when a previous sitting was started but never submitted — the app
  // resumes it (same attempt_id, same server-anchored started_at) instead
  // of starting a fresh one, so the timer can't be "reset" by force-closing
  // the app.
  in_progress_attempt_id: string | null;
  in_progress_started_at: string | null;
  // Rules + history for the intro screen (all optional: older backend).
  question_count?: number;
  time_limit_minutes?: number | null;
  max_attempts?: number | null;
  attempts_used?: number;
  attempts_remaining?: number | null;
  can_start?: boolean;
  blocked_reason?: 'max_attempts' | 'cooldown' | 'no_questions' | null;
  next_attempt_at?: string | null;
  server_now?: string | null;
  history?: ExamHistoryRow[];
}

// One of the student's own submitted attempts, newest first.
export interface ExamHistoryRow {
  attempt_id: string;
  score_percent: number | null;
  passed: boolean;
  duration_seconds: number | null;
  submitted_at: string | null;
  auto_submitted: boolean;
  pending_review?: boolean;
}

// What a student sees while taking the exam — no correct_answer, no
// explanation (revealed only after submitting, in ExamAnswerResult below).
export interface ExamQuestionForStudent {
  id: string;
  prompt: string;
  question_type: QuestionType;
  choices: Record<string, string> | null;
  image_url: string | null;
  // This attempt's display order for `choices` keys (shuffled per attempt).
  choice_order?: string[] | null;
  points?: number;
}

export interface ExamStartResult {
  attempt_id: string;
  // Server-anchored — the app's timer counts up from this, never from its
  // own clock.
  started_at: string;
  passing_percent: number;
  questions: ExamQuestionForStudent[];
  time_limit_seconds?: number | null;
  expires_at?: string | null;
  server_now?: string | null;
  saved_answers?: Record<string, string>;
  flagged_question_ids?: string[];
  // Signed view links for saved photo answers ({question_id: url}).
  saved_answer_images?: Record<string, string>;
}

export interface ExamAnswerSubmit {
  question_id: string;
  submitted_answer: string;
}

export interface ExamAnswerResult {
  question_id: string;
  is_correct: boolean;
  // null when the attempt failed and the exam hides answers on fail.
  correct_answer: string | null;
  explanation: string | null;
  question_type?: QuestionType;
  prompt?: string | null;
  points?: number;
  points_awarded?: number | null;
  pending_review?: boolean;
  teacher_comment?: string | null;
  submitted_answer?: string | null;
  // Signed link to the student's photo answer (essay questions).
  answer_image_url?: string | null;
}

export interface ExamSubmitResult {
  attempt_id?: string;
  // null while essay answers wait for the teacher (see pending_review).
  score_percent: number | null;
  passed: boolean;
  correct_count: number;
  total_count: number;
  duration_seconds: number;
  answers: ExamAnswerResult[];
  answers_revealed?: boolean;
  auto_submitted?: boolean;
  earned_points?: number | null;
  total_points?: number | null;
  pending_review?: boolean;
}

// Teacher exam analytics (GET /api/v1/exams/{id}/analytics).
export interface ChoiceCount {
  answer: string;
  label: string | null;
  count: number;
}

export interface QuestionAnalytics {
  question_id: string;
  prompt: string;
  question_type: QuestionType;
  correct_answer: string;
  correct_answer_label: string | null;
  correct_count: number;
  answered_count: number;
  correct_rate: number; // 0..1, unanswered counts as wrong
  most_common_wrong: ChoiceCount | null;
  choice_counts: ChoiceCount[];
  // Essay (teacher-graded) questions:
  points?: number;
  graded_count?: number;
  pending_count?: number;
  average_points?: number | null;
}

export interface ExamAnalytics {
  exam_id: string;
  exam_title: string;
  passing_percent: number;
  attempt_count: number;
  student_count: number;
  pass_rate: number | null;
  average_score: number | null;
  average_duration_seconds: number | null;
  pending_reviews?: number;
  questions: QuestionAnalytics[]; // hardest first
}

// GET /api/v1/progress/summary — home-screen numbers.
export interface CourseProgress {
  course_id: string;
  lesson_count: number;
  completed_count: number;
  percent: number; // 0..100
}

export interface ProgressSummary {
  streak_days: number;
  active_today: boolean;
  lessons_completed: number;
  courses: CourseProgress[];
}

// Essay answers for the teacher to grade (GET /api/v1/exams/{id}/reviews).
// One exam with essay answers waiting for the teacher (GET /exams/reviews/pending).
export interface PendingReviewGroup {
  exam_id: string;
  exam_title: string;
  course_id: string;
  course_title: string;
  pending: number;
}

export interface ReviewItem {
  question_attempt_id: string;
  attempt_id: string;
  student_name: string | null;
  student_email: string;
  question_id: string;
  prompt: string;
  image_url: string | null;
  model_answer: string | null;
  max_points: number;
  submitted_answer: string;
  answer_image_url?: string | null;
  submitted_at: string | null;
  points_awarded: number | null;
  teacher_comment: string | null;
  reviewed_at: string | null;
}

export interface ReviewResult {
  question_attempt_id: string;
  points_awarded: number;
  attempt_finalized: boolean;
  attempt_score_percent: number | null;
  attempt_passed: boolean | null;
}
