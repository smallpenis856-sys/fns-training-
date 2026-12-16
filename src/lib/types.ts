export type Role = 'admin' | 'trainee';

export interface Profile {
  id: string;
  role: Role;
  username: string;
  full_name: string;
  real_email: string;
  roll_number?: string | null;
  batch?: string | null;
  department?: string | null;
  enrollment_status?: 'active' | 'left' | 'removed';
  is_hidden?: boolean;
  officer_slot?: 1 | 2 | null;
}

export interface PublicSettings {
  program_name: string;
  batch_name: string;
  admin_whatsapp: string;
  admin_name: string;
}

export interface TaskFile {
  id: number;
  task_id: number;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  is_main: boolean;
}

export interface SubmissionFileMeta {
  id: number;
  submission_id: number;
  file_name: string;
  uploaded_at: string;
  size_bytes: number;
}

export interface Submission {
  id: number;
  task_id: number;
  trainee_id?: string;
  note: string | null;
  is_late: boolean;
  status: 'submitted' | 'approved' | 'rejected';
  grade: 'A' | 'B' | 'C' | null;
  feedback: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  is_historical?: boolean;
  historical_label?: string | null;
  awarded_points?: number;
  points_awarded?: number;
  points_is_custom?: boolean;
  files: SubmissionFileMeta[];
}

export type TaskStatus = 'pending' | 'submitted' | 'approved' | 'rejected';

export interface Task {
  id: number;
  title: string;
  description: string | null;
  deadline: string;
  default_points?: number;
  created_at: string;
  files: TaskFile[];
  submissions: Submission[];
  assigned_count?: number;
  assigned_ids?: string[];
  submission_count?: number;
  pending_review_count?: number;
  approved_count?: number;
  approval_status?: 'pending_approval' | 'approved' | 'rejected';
  send_email_on_publish?: boolean;
  email_sent_at?: string | null;
  rejection_reason?: string | null;
  rejected_by_name?: string | null;
  officer_1_status?: 'pending' | 'approved' | 'rejected';
  officer_2_status?: 'pending' | 'approved' | 'rejected';
}

export type EventType =
  | 'learning_session'
  | 'public_speaking_talk'
  | 'professional_visit'
  | 'workshop_other'
  | 'announcement';

export interface EventItem {
  id: number;
  type: EventType;
  title: string;
  starts_at: string;
  announcement_date?: string | null;
  announcement_time?: string | null;
  created_at: string;
  message: string | null;
  speaker_name?: string | null;
  image_url?: string | null;
  location?: string | null;
  venue?: string | null;
  meeting_link?: string | null;
  recipient_ids?: string[] | null;
  approval_status?: 'pending_approval' | 'approved' | 'rejected';
  send_email_on_publish?: boolean;
  email_sent_at?: string | null;
  rejection_reason?: string | null;
  rejected_by_name?: string | null;
  created_by?: string | null;
  officer_1_status?: 'pending' | 'approved' | 'rejected';
  officer_2_status?: 'pending' | 'approved' | 'rejected';
  my_attendance?: 'present' | 'absent' | null;
  my_rsvp?: 'going' | 'not_going' | null;
  is_pinned?: boolean;
  duration?: string;
  rsvps?: EventRsvpRow[];
  attendance?: AttendanceRow[];
  event_attendance?: { trainee_id: string; attended: boolean; points_awarded: number }[];
  session_attendance?: { trainee_id: string; attended: boolean; points_awarded: number }[];
  speech_scores?: { trainee_id: string; points_awarded: number; notes?: string | null }[];
}

export interface EventRsvpRow {
  id?: string;
  event_id: number;
  trainee_id: string;
  status: 'going' | 'not_going';
  updated_at?: string;
  full_name?: string;
  roll_number?: string | null;
}

export interface AttendanceRow {
  id?: number;
  event_id: number;
  trainee_id: string;
  status: 'present' | 'absent';
}

export interface LeaderboardRow {
  rank: number;
  full_name: string;
  enrollment_status?: 'active' | 'left' | 'removed';
  points: number;
  leaderboard_points?: number;
  is_me?: boolean;
}

export interface ProgressSummary {
  approved_tasks: number;
  late_count: number;
  grade_counts: Record<string, number>;
  total_points: number;
  leaderboard_points: number;
  event_attendance_count: number;
  task_points: number;
  event_points: number;
  session_points: number;
  speaking_topic_points: number;
  attendance_points: number;
}

export interface TraineeDashboardData {
  role: 'trainee';
  profile: Profile;
  settings: PublicSettings;
  serverNow: string;
  tasks: Task[];
  events: EventItem[];
  notification_reads?: string[];
  progress: ProgressSummary;
  leaderboard: LeaderboardRow[];
}

export interface AdminDashboardData {
  role: 'admin';
  settings: {
    program_name: string;
    batch_name: string;
    admin_email: string;
    admin_whatsapp: string;
  };
  serverNow: string;
  counts: {
    trainees: number;
    active_tasks: number;
    pending_reviews: number;
    overdue: number;
  };
  today: {
    deadlines: { id: number; title: string; deadline: string }[];
    pending: {
      id: number;
      trainee: string;
      task: string;
      submitted_at: string;
      is_late: boolean;
    }[];
    events: { id: number; title: string; type: EventType; starts_at: string }[];
  };
}

export interface ActivityRow {
  id: number;
  actor_name: string | null;
  action: string;
  detail: string | null;
  created_at: string;
}

export interface AdminTrainee {
  id: string;
  full_name: string;
  username: string;
  real_email: string;
  roll_number?: string | null;
  batch?: string | null;
  department?: string | null;
  enrollment_status?: 'active' | 'left' | 'removed';
  created_at: string;
  is_deleted: boolean;
  stats: { submitted: number; approved: number; rejected: number; total_points: number; leaderboard_points: number; event_attendance_count: number; task_points: number; event_points: number; session_points: number; speaking_topic_points: number };
}

export interface HydratedSubmissionFile {
  id: number;
  submission_id: number;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  provider: 'supabase' | 'drive';
  storage_path: string | null;
  drive_file_id: string | null;
  drive_folder_id: string | null;
  uploaded_at: string;
  url: string | null;
}

export interface AdminSubmission {
  id: number;
  task_id: number;
  trainee_id: string;
  note: string | null;
  is_late: boolean;
  status: 'submitted' | 'approved' | 'rejected';
  grade: string | null;
  points_awarded?: number;
  points_is_custom?: boolean;
  feedback: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  files: HydratedSubmissionFile[];
  task: { id: number; title: string; deadline: string; description?: string | null; default_points?: number } | null;
  trainee: { id: string; full_name: string; username: string } | null;
}

export interface TaskStatusRow {
  trainee_id: string;
  full_name: string;
  username: string;
  status: TaskStatus;
  is_late: boolean;
  overdue: boolean;
  submissions: number;
  last_submitted_at: string | null;
  grade: string | null;
  points_awarded?: number | null;
  latest_submission_id: number | null;
}

export interface SummaryRow {
  trainee_id: string;
  full_name: string;
  username: string;
  real_email: string;
  is_deleted: boolean;
  assigned_tasks: number;
  approved_tasks: number;
  submitted_count: number;
  late_count: number;
  rejected_count: number;
  pending_count: number;
  grade_counts: Record<string, number>;
  attendance_present: number;
  task_points: number;
  event_points: number;
  session_points: number;
  speaking_topic_points: number;
  attendance_points: number;
  total_points: number;
  leaderboard_points: number;
}

export interface EmailLogRow {
  id: number;
  recipient: string;
  subject: string;
  category: string;
  status: string;
  error: string | null;
  created_at: string;
  body_html: string;
}
