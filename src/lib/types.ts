export type Role = 'admin' | 'trainee';

export interface Profile {
  id: string;
  role: Role;
  username: string;
  full_name: string;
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
  files: SubmissionFileMeta[];
}

export type TaskStatus = 'pending' | 'submitted' | 'approved' | 'rejected';

export interface Task {
  id: number;
  title: string;
  description: string | null;
  deadline: string;
  created_at: string;
  files: TaskFile[];
  submissions: Submission[];
  assigned_count?: number;
  assigned_ids?: string[];
  submission_count?: number;
  pending_review_count?: number;
  approved_count?: number;
}

export type EventType =
  | 'online_session'
  | 'learning_session'
  | 'public_speaking_talk'
  | 'professional_visit'
  | 'in_person_workshop'
  | 'announcement';

export interface EventItem {
  id: number;
  type: EventType;
  title: string;
  starts_at: string;
  message: string | null;
  meeting_link?: string | null;
  recording_link?: string | null;
  venue?: string | null;
  map_link?: string | null;
  my_attendance?: 'present' | 'absent' | null;
  my_absence_notice?: { reason: string; submitted_at: string } | null;
  absence_notices?: { trainee_id: string; trainee_name: string; reason: string; submitted_at: string }[];
  attendance?: AttendanceRow[];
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
  points: number;
  is_me?: boolean;
}

export interface ProgressSummary {
  approved_tasks: number;
  late_count: number;
  grade_counts: { A: number; B: number; C: number };
  total_points: number;
  task_points: number;
  attendance_points: number;
}

export interface TraineeDashboardData {
  role: 'trainee';
  profile: Profile;
  settings: PublicSettings;
  serverNow: string;
  tasks: Task[];
  events: EventItem[];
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
  recent_activity: ActivityRow[];
  at_risk?: { name: string; username: string; reason: string }[];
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
  created_at: string;
  points: number;
  stats: { submitted: number; approved: number; rejected: number };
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
  grade: 'A' | 'B' | 'C' | null;
  feedback: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  files: HydratedSubmissionFile[];
  task: { id: number; title: string; deadline: string } | null;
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
  grade_counts: { A: number; B: number; C: number };
  attendance_present: number;
  task_points: number;
  attendance_points: number;
  total_points: number;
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
