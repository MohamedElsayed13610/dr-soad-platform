import type { CourseStage, CourseTrack } from "@/lib/courses";

export type Role = "admin" | "student" | "parent";

export interface Me {
  id: number;
  role: Role;
  full_name: string;
  student_code: string | null;
  email: string | null;
  grade_level: "G10" | "G11" | "G12" | null;
  must_change_password: boolean;
  is_primary_admin: boolean | null;
}

export interface LoginResponse {
  user: Me;
  must_change_password: boolean;
}

export interface Branding {
  display_name: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  theme_key: string;
  custom_primary: string | null;
  custom_accent: string | null;
  whatsapp_url: string;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

export type Grade = "G10" | "G11" | "G12";
export type SubscriptionStatus = "active" | "pending" | "expired" | "suspended";

export interface StudentRow {
  id: number;
  full_name: string;
  student_code: string | null;
  email: string | null;
  grade_level: Grade | null;
  effective_subscription: SubscriptionStatus;
  guardian_phone: string;
  phone: string;
  /** SPEC §16 D15: free text, up to 200 characters. */
  address: string;
  is_active: boolean;
  last_login_at: string | null;
  groups_count: number;
  courses_count: number;
  // PHASE-R R6 folders.
  group_id: number | null;
  group_name: string | null;
  group_color: number | null;
  points: number | null;
  sticker: string | null;
  average_percent: number | null;
}

export interface StudentGroupSummary {
  id: number;
  name: string;
  color_key: number;
}

export interface StudentEnrollment {
  course_id: number;
  course_title: string;
  expires_at: string | null;
  /** Access only comes through the group (SPEC §16 D2). */
  source: "group";
}

export interface StudentDetail extends StudentRow {
  school: string;
  guardian_name: string;
  guardian_relation: string;
  admin_notes: string;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  created_at: string;
  groups: StudentGroupSummary[];
  enrollments: StudentEnrollment[];
}

export interface StudentCreateInput {
  // No student_code: the backend always generates it (Scope B). Still editable afterwards via
  // StudentUpdateInput, for the rare manual correction.
  full_name: string;
  email?: string | null;
  phone?: string;
  address?: string;
  school?: string;
  guardian_name?: string;
  guardian_relation?: string;
  guardian_phone?: string;
  grade_level?: Grade | null;
  subscription_status?: SubscriptionStatus;
  subscription_expires_at?: string | null;
  admin_notes?: string;
  password?: string | null;
  group_ids?: number[];
}

export type StudentUpdateInput = Partial<Omit<StudentCreateInput, "password" | "group_ids">> & {
  student_code?: string;
  is_active?: boolean;
};

/** GET /admin/students/{id}/overview: the admin student profile (design Admin-Student). */
export interface StudentOverview {
  student: StudentDetail;
  group: {
    id: number;
    name: string;
    schedule_text: string;
    course_id: number | null;
    course_title: string | null;
    stage: CourseStage | null;
    track: CourseTrack | null;
    /** The group's object colour pair, 0–7 (lib/object-palette.ts). */
    color_key: number;
  } | null;
  points: { points: number; rank: number; of: number } | null;
  attendance: {
    total: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    rate: number;
    avg_late_minutes: number | null;
    by_stage: { stage: CourseStage; total: number; rate: number }[];
    /** Oldest first, at most 34. */
    recent: { session_id: number; title: string; starts_at: string; status: "present" | "late" | "absent" | "excused"; stage: CourseStage | null }[];
  };
  stages: { stage: CourseStage; average: number | null; count: number; average_scaled: number | null; mocks: number }[];
  /** Newest first, at most 20. */
  exams: {
    attempt_id: number;
    exam_title: string;
    course_title: string;
    stage: CourseStage | null;
    score_points: number;
    total_points: number;
    percentage: number;
    passed: boolean;
    submitted_at: string | null;
    /** Mocks only: the scaled score (SPEC §6.2). */
    scaled: number | null;
    correct: number;
    wrong: number;
    skipped: number;
    minutes: number | null;
    duration_minutes: number | null;
    group_avg: number | null;
  }[];
  parent_portal: ParentPortal;
  /** Teacher notes, newest first (SPEC §12). */
  notes: StudentNote[];
  /** PHASE-R R6: the design's analytics blocks. */
  file: StudentFile | null;
}

/** The student file's blocks (design v2 Main `student`): graded, scored tries that count, in %. */
export interface StudentFile {
  /** Oldest first, at most 12; `value` is the %, `group_avg` the group's average on that exam. */
  trend: AnalyticsPoint[];
  average: number | null;
  group_average: number | null;
  best_percentage: number | null;
  best_title: string | null;
  last_percentage: number | null;
  last_change: number | null;
  exams_count: number;
  correct: number;
  wrong: number;
  skipped: number;
  seconds_per_question: number | null;
  mistakes_total: number;
  mistakes_closed: number;
  /** Course order; % right per difficulty, null where there was no such question. */
  lessons: { lesson_id: number; title: string; percentage: number; easy: number | null; medium: number | null; hard: number | null }[];
  /** 56 Cairo days from a Saturday, oldest first. */
  days: { day: string; answered: number }[];
  stickers: StickerOut[];
  next_sticker: { name: string; points_needed: number; progress_percent: number } | null;
}

export interface StudentCreateResponse {
  student: StudentDetail;
  generated_password: string | null;
}

/** «بوابة ولي الأمر» on the student file (Phase R4): the switch and whether a parent can log in
 * with the child's code + the guardian phone. */
export interface ParentPortal {
  enabled: boolean;
  /** The guardian phone is a number a parent can log in with. */
  phone_ok: boolean;
  /** enabled and phone_ok. */
  open: boolean;
  has_logged_in: boolean;
  last_login_at: string | null;
}

export interface StudentNote {
  id: number;
  body: string;
  visible_to_parent: boolean;
  created_at: string;
  created_by_name: string;
}

export type StudentBulkActionType = "activate" | "deactivate" | "add_to_group" | "remove_from_group" | "delete";

export interface StudentBulkActionInput {
  student_ids: number[];
  action: StudentBulkActionType;
  group_id?: number | null;
}

export interface DeletePreview {
  enrollments: number;
  groups: number;
  attempts: number;
  attendance: number;
  progress: number;
}

export interface ImportRowResult {
  row_no: number;
  data: Record<string, string | null>;
  errors: string[];
  warnings: string[];
}

export interface ImportPreview {
  rows: ImportRowResult[];
  valid_count: number;
  error_count: number;
}

export interface ImportCommitResult {
  created: { row_no: number; id: number; student_code: string; full_name: string; generated_password: string | null }[];
  failed: { row_no: number; errors: string[] }[];
}

export interface AdminGroupCourse {
  id: number;
  title: string;
  expires_at: string | null;
  /** Advanced groups keep the Basics lessons of their track, read-only (SPEC §16 D5). */
  is_review: boolean;
}

export interface AdminGroup {
  id: number;
  name: string;
  description: string;
  members_count: number;
  courses: AdminGroupCourse[];
  course_id: number | null;
  course_title: string | null;
  track: CourseTrack | null;
  stage: CourseStage | null;
  schedule_text: string;
  /** The group's object colour pair, 0–7 (lib/object-palette.ts). */
  color_key: number;
}

/** One card in the groups screen's Basics / Advanced lanes (GET /admin/groups/board). */
export interface GroupCard {
  id: number;
  name: string;
  schedule_text: string;
  course_id: number | null;
  course_title: string | null;
  track: CourseTrack | null;
  stage: CourseStage | null;
  members_count: number;
  progress_done: number;
  progress_total: number;
  progress_percent: number;
  attendance_percent: number | null;
  average_percent: number | null;
  color_key: number;
}

export interface GroupsBoard {
  basics: GroupCard[];
  advanced: GroupCard[];
  no_course: GroupCard[];
}

export interface StandingRow {
  rank: number;
  student_id: number;
  full_name: string;
  student_code: string | null;
  points: number;
  score_percent: number | null;
  /** Places gained (+) or lost (-) this week; null for a student who joined this week. */
  trend: number | null;
}

export interface GroupStandings {
  group: GroupCard;
  members: StandingRow[];
}

export interface AdminCourse {
  id: number;
  title: string;
  track: CourseTrack;
  stage: CourseStage;
  accent: string;
  is_published: boolean;
  lesson_count: number;
  student_count: number;
}

export type CourseAccent = "blue" | "navy" | "sky" | "teal" | "gold" | "violet" | "rose";
export type MaterialType = "pdf" | "link" | "file";

export interface CourseIn {
  title: string;
  subtitle?: string;
  description?: string;
  track?: CourseTrack;
  stage?: CourseStage;
  accent?: CourseAccent;
  cover_file_id?: string | null;
  is_published?: boolean;
}

export type CoursePatch = Partial<CourseIn>;

export interface AdminMaterial {
  id: number;
  title: string;
  material_type: MaterialType;
  url: string | null;
  file_id: string | null;
  is_downloadable: boolean;
  position: number;
}

export interface AdminLesson {
  id: number;
  title: string;
  description: string;
  duration_minutes: number;
  recording_url: string | null;
  position: number;
  is_preview: boolean;
  materials: AdminMaterial[];
  video: AdminVideo | null;
}

export type VideoSource = "zoom" | "zoom_link" | "youtube" | "drive" | "bunny" | "cfstream" | "other";

/** A lesson's video as the admin sees it (badges and the untracked warning). */
export interface AdminVideo {
  source: VideoSource | null;
  /** false: «الفيديو ده مش هيتحسبله مشاهدة ولا نقط». */
  tracked: boolean;
  zoom_topic: string | null;
  duration_s: number | null;
  size_bytes: number | null;
  /** «التسجيل اتمسح من Zoom». */
  missing: boolean;
}

export interface ZoomRecording {
  meeting_uuid: string;
  file_id: string;
  topic: string;
  start_time: string | null;
  duration_s: number;
  size_bytes: number;
  recording_type: string;
}

export interface ZoomPick {
  meeting_uuid: string;
  file_id: string;
}

export interface ZoomStatus {
  configured: boolean;
  connected: boolean | null;
}

export interface AdminSection {
  id: number;
  title: string;
  position: number;
  lessons: AdminLesson[];
}

export interface AdminCourseDetail {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  track: CourseTrack;
  stage: CourseStage;
  accent: string;
  cover_file_id: string | null;
  cover_url: string | null;
  is_published: boolean;
  student_count: number;
  lesson_count: number;
  sections: AdminSection[];
}

export interface CourseDeletePreview {
  sections: number;
  lessons: number;
  materials: number;
  enrollments: number;
  exams: number;
  live_sessions: number;
  students_with_progress: number;
}

export interface CourseStudentRow {
  student_id: number;
  full_name: string;
  student_code: string | null;
  source: "direct" | "group";
  source_label: string;
  progress: number;
}

export interface FileOut {
  id: string;
  purpose: string;
  content_type: string;
  size_bytes: number;
  original_name: string;
}

// ------------------------------------------------------------------------------- student ----

export interface CourseCard {
  id: number;
  title: string;
  subtitle: string;
  track: CourseTrack;
  stage: CourseStage;
  accent: string;
  cover_url: string | null;
  progress: number;
  lesson_count: number;
  completed_count: number;
}

/** One notebook on «الدروس» (design v2 Lessons). */
export interface LessonCard {
  id: number;
  /** 1, 2, 3… in the stage's order (the review list is numbered on its own). */
  number: number;
  title: string;
  unit: string;
  duration_minutes: number;
  state: "new" | "mid" | "done";
  /** Where she stopped («واقف عند m:ss»). */
  position_s: number;
  percent: number;
  /** Watching it can complete it: false for review lessons and videos that can't be measured. */
  counts: boolean;
  has_video: boolean;
  /** R3: what its first full watch actually paid her; the «خدت الـ N ✓» stamp shows this. */
  paid: number;
}

export interface MyLessons {
  lessons: LessonCard[];
  /** D5: Basics lessons of an Advanced student («مراجعة»): play only, never counted. */
  review: LessonCard[];
  seen: number;
  total: number;
  /** R3: what a lesson's first full watch earns (the "+N" tags); 0 = off. */
  lesson_points: number;
}

export interface StudentMaterial {
  id: number;
  title: string;
  material_type: MaterialType;
  url: string | null;
  is_downloadable: boolean;
}

// The player never gets the stored recording link (SECURITY.md B4). "stream": a Zoom cloud recording
// played by our own player (its source comes from /playback); an embed URL for YouTube / Drive /
// Bunny / Cloudflare; or, for a Zoom link not matched to a recording, an access-checked redirect.
export interface Recording {
  kind: "stream" | "bunny" | "cfstream" | "youtube" | "drive" | "zoom" | "other";
  embed_url: string | null;
  open_url: string | null;
  expires_at: string | null;
  /** Zoom deleted the recording: «التسجيل ده مش متاح دلوقتي. كلّم د. سعاد.» */
  missing: boolean;
}

/** Her watch of one lesson, as the server counted it (services/lesson_watch.py). */
export interface LessonWatch {
  /** The player's heartbeat counts toward completion. */
  tracked: boolean;
  completed: boolean;
  /** This heartbeat completed it (the "won" burst). */
  completed_now: boolean;
  /** The furthest point credited: on a first watch she can't seek past it. */
  max_position_s: number;
  last_position_s: number;
  watched_s: number;
  required_s: number;
  /** R3: what this heartbeat's completion earned, the new group total and the sticker it unlocked. */
  points_awarded?: number;
  points_total?: number | null;
  sticker?: string | null;
}

export interface Playback {
  src: string;
  expires_at: string;
  duration_s: number | null;
}

export interface LessonDetail {
  id: number;
  title: string;
  description: string;
  course_id: number;
  course_title: string;
  recording: Recording | null;
  materials: StudentMaterial[];
  prev_id: number | null;
  next_id: number | null;
  number: number;
  is_review: boolean;
  duration_minutes: number;
  watch: LessonWatch;
  /** R3 (the prize pill); 0 = off. */
  lesson_points: number;
  /** R3: what her first full watch of it paid (0: not yet, before R3, or while off). */
  paid: number;
}

// ------------------------------------------------------------------------ live sessions ----

export type AttendanceStatus = "present" | "late" | "absent" | "excused" | "unmarked";
export type LiveSessionStatusFilter = "upcoming" | "live" | "ended";

export interface LiveSessionIn {
  title: string;
  description?: string;
  /** SPEC §16 R1.7: the form sends track + stage (or only a group); the API resolves the course. */
  course_id?: number | null;
  track?: CourseTrack;
  stage?: CourseStage;
  group_id?: number | null;
  provider?: string;
  join_url: string;
  starts_at: string;
  ends_at: string;
  recording_url?: string | null;
  is_active?: boolean;
}

export type LiveSessionPatch = Partial<LiveSessionIn>;

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  excused: number;
  unmarked: number;
}

export interface AdminLiveSession {
  id: number;
  title: string;
  description: string;
  course_id: number;
  course_title: string;
  /** PHASE-R R6: the list names the stage. */
  track?: "est" | "sat" | null;
  stage?: "basics" | "advanced" | null;
  group_id: number | null;
  group_name: string | null;
  provider: string;
  join_url: string;
  starts_at: string;
  ends_at: string;
  recording_url: string | null;
  is_active: boolean;
  attendance_finalized_at: string | null;
  audience_count: number;
  attendance: AttendanceSummary;
}

export interface AttendanceRow {
  student_id: number;
  full_name: string;
  student_code: string | null;
  grade_level: string | null;
  status: AttendanceStatus;
  source: string | null;
  joined_at: string | null;
  note: string;
  phone: string;
  guardian_phone: string;
}

/** SPEC §10 "محتاجين متابعة". */
export interface FollowUpRow {
  student_id: number;
  full_name: string;
  reason: "absent_streak" | "late_month";
  count: number;
  guardian_phone: string;
}

export interface AttendanceSheet {
  session: AdminLiveSession;
  counts: AttendanceSummary;
  students: AttendanceRow[];
  late_threshold_minutes: number;
  follow_up: FollowUpRow[];
}

export interface MyAttendance {
  status: AttendanceStatus;
  joined_at: string | null;
}

export interface LiveSessionCard {
  id: number;
  title: string;
  course_id: number;
  course_title: string;
  provider: string;
  starts_at: string;
  ends_at: string;
  // An access-checked redirect on the API, never the stored link (SECURITY.md B4).
  recording_open_url: string | null;
  can_join: boolean;
  join_opens_at: string;
  my_attendance: MyAttendance;
}

/** GET /me/live — design Student-Live in one request. */
export interface LiveWeekItem {
  kind: "session" | "exam";
  title: string;
  starts_at: string;
}

export interface LivePastRow {
  id: number;
  title: string;
  starts_at: string;
  /** present / late / absent / excused; unmarked = closed before she joined the group. */
  status: AttendanceStatus;
  minutes_late: number | null;
  recording_open_url: string | null;
}

export interface LivePage {
  group_name: string | null;
  schedule_text: string;
  late_threshold_minutes: number;
  join_open_minutes: number;
  next: LiveSessionCard | null;
  week: LiveWeekItem[];
  attendance: { present: number; late: number; absent: number; excused: number };
  past: LivePastRow[];
}

export interface JoinResponse {
  join_url: string;
  attendance_status: "present" | "late" | "absent" | "excused";
}

// -------------------------------------------------------------------------------------- exams ----

export type QuestionType = "image_mcq" | "text_mcq";
export type Difficulty = "easy" | "medium" | "hard";
export type ChoiceLabel = "A" | "B" | "C" | "D";
export type ExamState = "draft" | "upcoming" | "available" | "ended";

export interface ExamIn {
  title: string;
  description?: string;
  /** SPEC §16 R1.7: the form sends track + stage (or only a group); the API resolves the course. */
  course_id?: number | null;
  track?: CourseTrack;
  stage?: CourseStage;
  group_id?: number | null;
  duration_minutes?: number;
  passing_score?: number;
  max_attempts?: number;
  starts_at?: string | null;
  ends_at?: string | null;
}

export type ExamPatch = Partial<ExamIn>;

export type ExamKind = "basic" | "mock" | "practice" | "challenge";

export interface AdminExamRow {
  id: number;
  title: string;
  kind: ExamKind;
  course_title: string;
  /** PHASE-R R6: the list groups the papers by stage. */
  track: "est" | "sat" | null;
  stage: "basics" | "advanced" | null;
  duration_minutes: number;
  group_name: string | null;
  state: ExamState;
  question_count: number;
  total_points: number;
  attempts_count: number;
  average_score: number | null;
  locked_count: number;
  starts_at: string | null;
  ends_at: string | null;
}

export interface ExamChoiceOut {
  id: number;
  label: ChoiceLabel;
  text: string;
  is_correct: boolean;
}

export interface ExamQuestionOut {
  id: number;
  question_type: QuestionType;
  position: number;
  prompt_text: string;
  image_url: string | null;
  topic: string;
  difficulty: Difficulty;
  points: number;
  choices: ExamChoiceOut[];
  lesson_id: number | null;
  bank_question_id: number | null;
  explanation_text: string;
  explanation_image_url: string | null;
}

export interface AdminExamDetail {
  id: number;
  title: string;
  description: string;
  course_id: number;
  course_title: string;
  group_id: number | null;
  group_name: string | null;
  duration_minutes: number;
  passing_score: number;
  max_attempts: number;
  starts_at: string | null;
  ends_at: string | null;
  is_published: boolean;
  published_at: string | null;
  state: ExamState;
  has_attempts: boolean;
  question_count: number;
  total_points: number;
  questions: ExamQuestionOut[];
  kind: ExamKind;
  blueprint: Blueprint | null;
}

export interface ExamDeletePreview {
  questions: number;
  attempts: number;
  answers: number;
}

export interface ChoiceIn {
  label: ChoiceLabel;
  text: string;
}

export interface TextQuestionIn {
  question_type: "text_mcq";
  prompt_text: string;
  choices: ChoiceIn[];
  correct_label: ChoiceLabel;
  topic?: string;
  difficulty?: Difficulty;
  points?: number;
}

export interface QuestionPatch {
  prompt_text?: string;
  topic?: string;
  difficulty?: Difficulty;
  points?: number;
  choices?: ChoiceIn[];
  correct_label?: ChoiceLabel;
}

export interface AnswerKeyPreview {
  parsed: ChoiceLabel[];
  count: number;
  question_count: number;
  errors: string[];
}

export interface AnswerKeyApplyIn {
  answers: string;
  points_per_question?: number | null;
  publish?: boolean;
}

// ------------------------------------------------------------------------- student exam runner ----

export type AttemptStatus = "granted" | "in_progress" | "locked" | "submitted" | "expired" | "superseded";
export type StudentExamStatus = "upcoming" | "available" | "in_progress" | "submitted" | "expired" | "completed";
export type ViolationType = "page_hidden" | "window_blur" | "fullscreen_exit";

export interface LatestResult {
  /** Opens the full report (SPEC §6.4). */
  attempt_id: number | null;
  percentage: number;
  score_points: number;
  total_points: number;
  submitted_at: string | null;
  passed: boolean;
}

export interface StudentExamCard {
  id: number;
  title: string;
  /** R6: the paper's edge (Quiz / Mock). */
  kind?: "basic" | "mock" | "practice" | "challenge";
  course_title: string;
  group_name: string | null;
  status: StudentExamStatus;
  duration: number;
  question_count: number;
  total_points: number;
  passing_score: number;
  max_attempts: number;
  attempts_used: number;
  best_score: number | null;
  latest: LatestResult | null;
  open_attempt_status: AttemptStatus | null;
  starts_at: string | null;
  ends_at: string | null;
}

export interface ExamPreStartOut extends StudentExamCard {
  description: string;
}

export interface AttemptChoiceOut {
  id: number;
  label: ChoiceLabel;
  text: string | null;
}

export interface AttemptQuestionOut {
  id: number;
  position: number;
  type: QuestionType;
  prompt_text: string | null;
  image_url: string | null;
  topic: string;
  difficulty: Difficulty;
  points: number;
  choices: AttemptChoiceOut[];
}

export interface AttemptPayload {
  attempt_id: number;
  status: AttemptStatus;
  expires_at: string;
  server_now: string;
  violation_count: number;
  violation_limit: number;
  questions: AttemptQuestionOut[];
  saved_answers: Record<number, number | null>;
  /** Highest client_seq the server has stored; a resumed runner continues numbering above it. */
  last_client_seq: number;
  exam_title: string;
  exam_kind: ExamKind;
  course_stage: CourseStage | null;
  reference_sheet_url: string | null;
}

/** GET /me/attempts/{id}/report and /admin/attempts/{id}/report (SPEC §6.4). */
export type QuestionResult = "correct" | "wrong" | "skipped";

export interface ReportLesson {
  key: string;
  lesson_id: number | null;
  name: string;
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  percentage: number;
}

export interface ReportQuestion {
  id: number;
  position: number;
  lesson_key: string;
  lesson_name: string;
  prompt_text: string | null;
  image_url: string | null;
  choices: { id: number; label: string; text: string | null }[];
  selected_choice_id: number | null;
  correct_choice_id: number | null;
  result: QuestionResult;
  points: number;
  explanation_text: string;
  explanation_image_url: string | null;
  difficulty?: Difficulty; // PHASE-R R6 «بالصعوبة»
}

export interface AttemptReport {
  attempt_id: number;
  exam_id: number;
  exam_title: string;
  exam_kind: ExamKind;
  course_stage: CourseStage | null;
  student_name: string;
  submitted_at: string | null;
  score_points: number;
  total_points: number;
  percentage: number;
  passed: boolean;
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  scaled_score: number | null;
  scaled_base: number;
  scaled_per_correct: number;
  scaled_max: number;
  exam_average: number | null;
  // PHASE-R R6, the report's hero: time used and where she stands in her group on this exam.
  time_used_s?: number | null;
  duration_minutes?: number;
  group_rank?: number | null;
  group_size?: number | null;
  group_average?: number | null;
  mistakes_added: number;
  lessons: ReportLesson[];
  questions: ReportQuestion[];
}

export interface AnswerIn {
  question_id: number;
  choice_id: number | null;
}

export interface AnswersUpsertOut {
  saved: boolean;
  server_now: string;
  expires_at: string;
}

export interface AttemptEventOut {
  violation_count: number;
  locked: boolean;
  message: string | null;
}

export interface ExamResult {
  attempt_id: number;
  exam_title: string;
  score_points: number;
  total_points: number;
  percentage: number;
  passed: boolean;
  submitted_at: string | null;
}

// ------------------------------------------------------------------- admin attempt management ----

export interface AttemptStudentOut {
  id: number;
  full_name: string;
  student_code: string | null;
  grade_level: string | null;
}

export interface AdminAttemptRow {
  attempt_id: number;
  student: AttemptStudentOut;
  attempt_no: number;
  status: AttemptStatus;
  violation_count: number;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  answered_count: number;
  question_count: number;
  percentage: number | null;
}

export interface AdminAttemptEventOut {
  id: number;
  event_type: string;
  detail: string;
  actor_id: number | null;
  actor_name: string | null;
  ip: string;
  created_at: string;
}

export interface AdminAttemptAnswerOut {
  question_id: number;
  position: number;
  prompt_text: string;
  question_type: string;
  points: number;
  choice_id: number | null;
  choice_label: string | null;
  correct_label: string | null;
  is_correct: boolean;
  awarded_points: number;
}

export interface AdminAttemptDetail {
  attempt_id: number;
  exam_id: number;
  exam_title: string;
  student: AttemptStudentOut;
  attempt_no: number;
  status: AttemptStatus;
  started_at: string;
  expires_at: string;
  submitted_at: string | null;
  submit_source: string | null;
  violation_count: number;
  violation_limit: number;
  lock_reason: string;
  locked_at: string | null;
  extra_minutes: number;
  score_points: number;
  total_points: number;
  percentage: number;
  passed: boolean;
  granted_by: number | null;
  granted_reason: string;
  superseded_by_id: number | null;
  events: AdminAttemptEventOut[];
  answers: AdminAttemptAnswerOut[];
}

export interface UnlockAttemptIn {
  reason: string;
  extra_minutes?: number;
}

export interface ExtraTimeIn {
  reason: string;
  minutes: number;
}

export interface NewAttemptIn {
  reason: string;
  extra_minutes?: number;
}

// ------------------------------------------------------------------------------------- Phase 8 ----

export type AccessBlockedReason = "subscription_expired" | "subscription_pending" | "subscription_suspended";

export interface AttendanceSummaryOut {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number;
}

export interface DashboardStudentOut {
  id: number;
  full_name: string;
  student_code: string | null;
  grade_level: string | null;
}

export interface StickerOut {
  name: string;
  threshold: number;
  unlocked: boolean;
}

export interface LeaderboardRow {
  rank: number;
  full_name: string;
  points: number;
  /** Places gained (+) or lost (-) this week; null for a student who joined this week. */
  trend: number | null;
  is_me: boolean;
}

/** SPEC §4: the student's points in their group, rank "4 من 24", stickers and the group board. */
export type PointEventKind = "live_attend" | "lesson_first_watch" | "exam_first_attempt" | "manual_adjust";

/** One line of «نقطي جت منين» (R3). */
export interface PointEvent {
  id: number;
  kind: PointEventKind;
  /** Egyptian Arabic, from the server: «حضرت الحصة», «شفت الدرس», «حليت الكويز»… */
  label: string;
  /** The session / lesson / exam it came from. */
  title: string | null;
  /** Negative for a deduction. */
  points: number;
  created_at: string;
}

export interface PointsCardOut {
  group_name: string;
  stage: CourseStage | null;
  track: CourseTrack | null;
  course_id: number | null;
  course_title: string | null;
  exams_done: number;
  exams_total: number;
  points: number;
  rank: number;
  of: number;
  next_sticker: { name: string; points_needed: number; progress_percent: number } | null;
  stickers: StickerOut[];
  board: LeaderboardRow[];
}

export interface DashboardOut {
  student: DashboardStudentOut;
  /** null when the student has no group yet, or while their access is blocked. */
  points: PointsCardOut | null;
  access_blocked: { reason: AccessBlockedReason } | null;
  courses: CourseCard[];
  next_session: LiveSessionCard | null;
  next_exam: StudentExamCard | null;
  attendance: AttendanceSummaryOut;
  unread_notifications: number;
  recent_results: ExamResult[];
  /** PHASE-R R6 «كمّل»: the first unfinished lesson of her own stage; seen / total of that stage. */
  next_lesson?: NextLessonOut | null;
  lessons_seen?: number;
  lessons_total?: number;
}

/** GET /me/profile (PHASE-R R6): the student's own file. */
export interface MyProfileOut {
  full_name: string;
  student_code: string | null;
  phone: string;
  address: string | null;
  guardian_phone: string;
  group_name: string | null;
  group_color: number | null;
  stage_label: string | null;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
}

export interface NextLessonOut {
  id: number;
  number: number;
  title: string;
  unit: string;
  state: "new" | "mid";
  percent: number;
}

export type AnnouncementTargetType = "all" | "course" | "group";

export interface AnnouncementIn {
  title: string;
  body?: string;
  target_type: AnnouncementTargetType;
  course_id?: number | null;
  group_id?: number | null;
  is_active?: boolean;
}

export type AnnouncementPatch = Partial<AnnouncementIn>;

export interface AdminAnnouncementOut {
  id: number;
  title: string;
  body: string;
  target_type: AnnouncementTargetType;
  course_id: number | null;
  course_title: string | null;
  /** PHASE-R R6: a "course" target is a stage. */
  track?: "est" | "sat" | null;
  stage?: "basics" | "advanced" | null;
  group_id: number | null;
  group_name: string | null;
  is_active: boolean;
  created_at: string;
}

export interface StudentNotificationOut {
  id: number;
  title: string;
  body: string;
  target_type: AnnouncementTargetType;
  course_title: string | null;
  group_name: string | null;
  created_at: string;
  is_read: boolean;
}

export interface StudentReportStudentOut {
  id: number;
  full_name: string;
  student_code: string | null;
  grade_level: string | null;
  effective_subscription: string;
}

export interface ReportAttendanceOut {
  present: number;
  late: number;
  absent: number;
  excused: number;
  rate: number;
}

export interface StudentReportRow {
  student: StudentReportStudentOut;
  overall_progress: number;
  courses_count: number;
  completed_lessons: number;
  total_lessons: number;
  exams_taken: number;
  exam_average: number | null;
  attendance: ReportAttendanceOut;
  last_login_at: string | null;
}

export interface CourseProgressOut {
  course_id: number;
  course_title: string;
  progress: number;
}

export interface ExamSummaryOut {
  exam_id: number;
  exam_title: string;
  best_percentage: number | null;
  latest_percentage: number | null;
  attempts_used: number;
}

export interface StudentReportDetail {
  student: StudentReportStudentOut;
  subscription: string;
  subscription_expires_at: string | null;
  groups: StudentGroupSummary[];
  courses: CourseProgressOut[];
  attendance: ReportAttendanceOut;
  attendance_records_count: number;
  exams: ExamSummaryOut[];
  last_login_at: string | null;
  admin_notes: string;
  whatsapp_summary_text: string;
}

export type ExamResultStatus = "submitted" | "not_taken" | "locked";

export interface ExamResultLatestOut {
  percentage: number;
  score_points: number;
  total_points: number;
  passed: boolean;
  submitted_at: string | null;
}

export interface ExamResultRow {
  student_id: number;
  full_name: string;
  student_code: string | null;
  status: ExamResultStatus;
  best: number | null;
  latest: ExamResultLatestOut | null;
  attempts_used: number;
}

// ------------------------------------------------------------------------------------- Phase 9 ----

export interface AdminDashboardStudentsOut {
  total: number;
  active: number;
  inactive: number;
  by_subscription: Record<string, number>;
  new_this_month: number;
}

export interface AdminDashboardCoursesOut {
  total: number;
  published: number;
  unpublished: number;
}

export interface AdminDashboardGroupsOut {
  total: number;
}

export interface AdminDashboardSessionOut {
  id: number;
  title: string;
  course_title: string;
  starts_at: string;
  ends_at: string;
}

export interface AdminDashboardSessionsOut {
  upcoming_7d: number;
  live_now: number;
  pending_finalization: number;
  next: AdminDashboardSessionOut | null;
}

export interface AdminDashboardExamsOut {
  published: number;
  open_now: number;
  upcoming_7d: number;
}

export interface AdminDashboardAttendanceOut {
  rate_30d: number;
  records_30d: number;
}

export interface AdminActivityRow {
  id: number;
  actor_label: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: Record<string, unknown>;
  created_at: string;
}

export type AdminWarningSeverity = "info" | "warning" | "danger";

export interface AdminWarning {
  code: string;
  message: string;
  count: number | null;
  severity: AdminWarningSeverity;
}

export interface AdminDashboardOut {
  students: AdminDashboardStudentsOut;
  courses: AdminDashboardCoursesOut;
  groups: AdminDashboardGroupsOut;
  sessions: AdminDashboardSessionsOut;
  exams: AdminDashboardExamsOut;
  attendance: AdminDashboardAttendanceOut;
  recent_activity: AdminActivityRow[];
  warnings: AdminWarning[];
  // PHASE-R R6 admin home.
  today: AdminTodaySession[];
  open_exams: AdminOpenExam[];
  groups_preview: GroupCard[];
  needs: AdminNeed[];
  latest_results: AdminLatestResult[];
}

export interface AdminTodaySession {
  id: number;
  title: string;
  course_title: string;
  group_name: string | null;
  group_color: number | null;
  starts_at: string;
  ends_at: string;
  finalized: boolean;
}

export interface AdminOpenExam {
  id: number;
  title: string;
  kind: "basic" | "mock" | "challenge";
  track: CourseTrack;
  stage: CourseStage;
  ends_at: string | null;
  solved: number;
  eligible: number;
}

export interface AdminNeed {
  code: string;
  title: string;
  detail: string;
  count: number | null;
  href: string;
  tone: AdminWarningSeverity;
}

export interface AdminLatestResult {
  attempt_id: number;
  student_id: number;
  student_name: string;
  group_color: number | null;
  exam_title: string;
  percentage: number;
  submitted_at: string;
}

export interface AcademySettingsOut {
  display_name: string;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  theme_key: string;
  custom_primary: string | null;
  custom_accent: string | null;
  whatsapp_url: string;
  late_threshold_minutes: number;
  violation_limit: number;
  join_open_minutes_before: number;
  exam_submit_grace_seconds: number;
  // SPEC §6.2: EST mock duration and scaled score (correct × per_correct + base, max 800).
  est_mock_minutes: number;
  scaled_base: number;
  scaled_per_correct: number;
  /** SPEC §16 D10 «النقط»: 0 switches a source off; absence is 0 or a deduction. */
  points_live_on_time: number;
  points_live_late: number;
  points_live_absent: number;
  points_lesson_watch: number;
  points_quiz_max: number;
  points_mock_max: number;
  updated_at: string | null;
  updated_by_name: string | null;
  reference_sheet_url: string | null;
}

export interface AcademySettingsUpdate {
  display_name?: string;
  whatsapp_url?: string;
  late_threshold_minutes?: number;
  violation_limit?: number;
  join_open_minutes_before?: number;
  exam_submit_grace_seconds?: number;
  est_mock_minutes?: number;
  scaled_base?: number;
  scaled_per_correct?: number;
  points_live_on_time?: number;
  points_live_late?: number;
  points_live_absent?: number;
  points_lesson_watch?: number;
  points_quiz_max?: number;
  points_mock_max?: number;
  /** SPEC §6.3 formula sheet: omit = keep, null = remove. */
  reference_sheet_file_id?: string | null;
}

/** PUT /admin/settings/appearance (primary admin only). logo_file_id: omit = keep, null = remove. */
export interface AppearanceUpdate {
  theme_key: string;
  custom_primary?: string | null;
  custom_accent?: string | null;
  logo_file_id?: string | null;
}

export interface AdminAccountOut {
  id: number;
  full_name: string;
  email: string | null;
  title: string | null;
  is_active: boolean;
  is_primary: boolean;
  last_login_at: string | null;
  created_at: string;
}

export interface AdminAccountCreate {
  full_name: string;
  email: string;
  title?: string | null;
  password: string;
}

export interface AdminAccountUpdate {
  full_name?: string;
  email?: string;
  title?: string | null;
  is_active?: boolean;
}

export interface AdminResetPasswordRequest {
  new_password: string;
}

export interface ChangePasswordRequest {
  current_password: string;
  new_password: string;
}

export interface AuditLogRow {
  id: number;
  actor_label: string;
  action: string;
  entity_type: string;
  entity_id: string;
  summary: Record<string, unknown>;
  ip: string;
  created_at: string;
}

// No BackupStatusOut here on purpose (Scope E): backup status is technical-operator
// infrastructure, never surfaced in the app UI.

export interface PeriodOut {
  date_from: string | null;
  date_to: string | null;
}

export interface PeriodExamOut {
  exam_title: string;
  percentage: number;
  passed: boolean;
  submitted_at: string | null;
}

export interface PeriodLessonOut {
  lesson_title: string;
  course_title: string;
  completed_at: string;
}

export interface StudentPeriodReport {
  student: StudentReportStudentOut;
  period: PeriodOut;
  courses: CourseProgressOut[];
  attendance: ReportAttendanceOut;
  exams: PeriodExamOut[];
  completed_lessons: PeriodLessonOut[];
  admin_notes: string;
}

// --------------------------------------------------------------- question bank (P2, SPEC §5) ----
export type BankDifficulty = "easy" | "medium" | "hard";
export type BankSource = "basic" | "real_exam";
export type ChoiceLetter = "A" | "B" | "C" | "D";

export interface BankLessons {
  track: CourseTrack;
  courses: { id: number; title: string; lessons: { id: number; title: string; count: number; by_difficulty: Record<BankDifficulty, number> }[] }[];
  no_lesson_count: number;
}

export interface BankQuestion {
  id: number;
  lesson_id: number | null;
  lesson_title: string | null;
  track: CourseTrack;
  question_type: "mcq" | "numeric";
  prompt_text: string;
  image_file_id: string | null;
  image_url: string | null;
  difficulty: BankDifficulty;
  explanation_text: string;
  explanation_image_file_id: string | null;
  explanation_image_url: string | null;
  source_kind: BankSource;
  source_label: string;
  source_number: number | null;
  choices: { label: ChoiceLetter; text: string; is_correct: boolean }[];
  correct_label: ChoiceLetter | null;
  used_in_exams: number;
  created_at: string;
}

export interface BankQuestionInput {
  lesson_id: number;
  prompt_text: string;
  image_file_id: string | null;
  difficulty: BankDifficulty;
  explanation_text: string;
  source_kind: BankSource;
  source_label: string;
  source_number: number | null;
  choices: { label: ChoiceLetter; text: string }[];
  correct_label: ChoiceLetter;
}

export interface BankImportRow {
  row: number;
  data: Record<string, string>;
  lesson_id: number | null;
  errors: string[];
}

// ------------------------------------------------------------ Basics builder (P3, SPEC §6.1) ----
export interface Blueprint {
  total: number;
  lessons: { lesson_id: number; percent: number }[];
  difficulty: Record<BankDifficulty, number> | null;
}

export interface BasicExamInput {
  title: string;
  course_id: number;
  group_id: number | null;
  duration_minutes: number;
  blueprint: Blueprint;
}


// «أخطائي» (SPEC §7, design Student-Mistakes).
export interface MistakeLesson {
  lesson_id: number; // 0 = questions whose lesson was removed
  title: string;
  open: number;
}

export interface MistakeItem {
  id: number;
  lesson_id: number;
  lesson_title: string;
  prompt_text: string | null;
  image_url: string | null;
  your_label: ChoiceLabel | null; // null = skipped
  correct_label: ChoiceLabel | null;
  source_exam_title: string | null;
  source_position: number | null;
  correct_streak: number;
}

export interface MistakesOut {
  open_count: number;
  resolved_count: number;
  lessons: MistakeLesson[];
  items: MistakeItem[];
  items_capped: boolean;
  resolve_streak: number;
}

// ------------------------------------------------------------------- mock exams (P4, SPEC §6.2) ----
export type MockTemplate = "est1_math" | "sat_math";

export interface MockBlueprint {
  template: MockTemplate;
  questions: number;
  source_label: string;
}

export interface MockExamInput {
  template: MockTemplate;
  source_label: string;
  title?: string | null;
  course_id: number;
  group_id: number | null;
  duration_minutes?: number | null;
}

export interface LessonRange {
  from_position: number;
  to_position: number;
  lesson_id: number | null;
}

export interface SaveToBankOut {
  saved: number;
  already_in_bank: number;
  without_lesson: number[];
  exam: AdminExamDetail;
}

// «تحليلاتي» (SPEC §13, design Analytics) — GET /me/analytics?stage=
export type AnalyticsStage = "basics" | "advanced";
export interface AnalyticsLesson { lesson_id: number; title: string; correct: number; total: number; percentage: number }
export interface AnalyticsWeek { week_start: string; answered: number }
/** One exam on the trend line; `group_avg` is the group's average on it (R5.5, the dashed line). */
export interface AnalyticsPoint { exam_id: number; attempt_id: number; title: string; value: number; submitted_at: string; group_avg?: number | null }
export interface AnalyticsSection { id: number; title: string; done: number; total: number }
export interface AnalyticsMock { exam_id: number; title: string; attempt_id: number | null; scaled: number | null; starts_at: string | null }
export interface AnalyticsOut {
  stage: AnalyticsStage;
  current_stage: AnalyticsStage | null;
  track: "est" | "sat" | null;
  stages: AnalyticsStage[];
  attendance: { rate: number | null; total: number; absent: number; late: number };
  points: { group_name: string; points: number; rank: number; of: number } | null;
  trend: AnalyticsPoint[];
  lessons: AnalyticsLesson[];
  weeks: AnalyticsWeek[];
  basics: {
    quizzes_total: number; quizzes_done: number; avg_points: number | null; avg_total: number | null; avg_percentage: number | null;
    lessons_total: number; lessons_done: number; sections: AnalyticsSection[];
  } | null;
  advanced: {
    mocks_total: number; mocks_done: number; avg_scaled: number | null; best_scaled: number | null; best_title: string | null;
    next_mock_at: string | null; scaled_max: number; mocks: AnalyticsMock[];
  } | null;
}

// PHASE-R R6 «إضافة طلبة» (POST /admin/students/quick).
export type QuickAddStatus = "ready" | "created" | "name" | "phone_missing" | "phone_invalid" | "phone_taken";

export interface QuickAddRow {
  status: QuickAddStatus;
  message: string;
  full_name: string;
  phone: string;
  student_id: number | null;
  student_code: string | null;
  generated_password: string | null;
}

export interface QuickAddInput {
  group_id: number | null;
  students: { full_name: string; phone: string; address?: string }[];
  dry_run?: boolean;
}

// PHASE-R R6 «ملف الجروب» (GET /admin/groups/{id}/file).
export interface GroupFileMember {
  student_id: number;
  full_name: string;
  student_code: string | null;
  phone: string;
  address: string;
  points: number;
  rank: number;
  trend: number | null;
  sticker: string | null;
  average: number | null;
  exams: number;
  last_change: number | null;
  attendance: number | null;
  /** lesson_id → % right */
  lessons: Record<string, number>;
}

export interface GroupFile {
  detail: AdminGroup;
  group: GroupCard;
  /** By rank. */
  members: GroupFileMember[];
  /** Oldest first, the last 12. */
  exams: { exam_id: number; title: string; kind: string; solved: number; mean: number; top_name: string; top: number; low_name: string; low: number; below_half: number }[];
  /** Oldest first, the last 12. */
  sessions: { session_id: number; title: string; starts_at: string; attended: number; marked: number }[];
  /** Course order. */
  lessons: { lesson_id: number; title: string; average: number }[];
}

// PHASE-R R6 «افتحي الامتحان للطالب ده تاني» (GET /admin/exams/{id}/late).
export interface LateStudent {
  student_id: number;
  full_name: string;
  student_code: string | null;
  phone: string;
  group_name: string | null;
}

export interface LateStudents {
  window_closed: boolean;
  items: LateStudent[];
}
