# Online Internship Program — PWA

A production-ready progressive web app for an 8-week online internship (~50 trainees per batch).

Every week the **Admin Officer** posts one practical task (a PDF form). **Trainees** submit their
work, the Admin Officer reviews, grades and approves or rejects it. The app also handles automatic
email reminders, events with attendance, a points leaderboard and progress reports.

- English-only, mobile-first, installable PWA with automatic dark mode
- Timezone: **Asia/Karachi** everywhere (deadlines are always 11:59 PM PKT)
- Built for the **Supabase free tier** (lean schema, private buckets, no heavy background jobs)

---

## 1. Stack

| Layer     | Choice                                                              |
| --------- | ------------------------------------------------------------------- |
| Frontend  | React 19 + Vite + TypeScript + Tailwind CSS v4                      |
| Backend   | Vercel serverless functions in `api/` + shared code in `server/lib/` |
| Database  | Supabase Postgres (via `@supabase/supabase-js`, no ORM)             |
| Auth      | Supabase Auth — username + password only                            |
| Files     | Supabase Storage (private) + Google Drive for videos / >25 MB       |
| Email     | Hostinger SMTP through `nodemailer`, triggered by cron + app events |
| PWA       | `manifest.webmanifest` + service worker + icons                     |

---

## 2. Roles and sign-in

| Role              | What they can do                                                                       |
| ----------------- | -------------------------------------------------------------------------------------- |
| **Admin Officer** | Everything: tasks, trainees, review, events, reports, settings, exports, reset          |
| **Trainee**       | Own tasks, own submissions, own progress, events, leaderboard (names, rank, points only) |

- **No public sign-up.** The Admin Officer creates every trainee account.
- Sign-in is **username + password** for everyone, including the Admin Officer. A username is
  mapped internally to a hidden email (`username@internship.local`), so users never see or type an
  email address. The real email is stored in `profiles.real_email` and used only for notifications.
- **Remember me** keeps the session in `localStorage`; without it the session ends with the tab.
- After **5 failed attempts** the username is locked for 15 minutes and the lockout is written to
  the activity log.
- Trainees cannot change their username or password — only the Admin Officer can.
- The Admin Officer can reveal a trainee password behind a **Show** button. The copy is stored
  **encrypted (AES-256-GCM)** in the separate `credentials` table and is only readable by the
  Admin Officer route. Passwords are never emailed.
- **Delete trainee** removes the login account, the leaderboard entry and the trainee's own views,
  while historical submissions, grades, attendance and points stay in the Admin Officer's reports
  and exports. There is no deactivate feature.

---

## 3. Database schema

| Table               | Purpose                                                                |
| ------------------- | ---------------------------------------------------------------------- |
| `profiles`          | Admin Officer + trainees (`role`, `username`, hidden `auth_email`, `real_email`, soft delete) |
| `credentials`       | Encrypted password copy for the Admin Officer's "Show" button          |
| `settings`          | Admin Officer email, WhatsApp number, program/batch name, Drive token  |
| `tasks`             | Weekly task (title, description, deadline)                             |
| `task_files`        | PDF form + extra files (private Supabase Storage)                      |
| `task_assignments`  | Which trainee sees which task                                          |
| `submissions`       | One row per submission (unlimited per task), note, `is_late`, status, grade, feedback |
| `submission_files`  | Uploaded files (Supabase Storage or Google Drive)                      |
| `events`            | Learning Session / Public Speaking Talk / Professional Visit / Announcement |
| `attendance`        | Present / Absent per trainee per event                                 |
| `points_ledger`     | Recalculated points (best approved submission per task + attendance)   |
| `email_log`         | Every email ever queued/sent — prevents duplicates                     |
| `activity_log`      | Sign-ins, submissions, file opens, lockouts (kept until Reset)         |
| `login_attempts`    | Failed sign-in counter for the lockout                                 |

Row Level Security is enabled on every table. Policies only allow a signed-in trainee to read
**their own** rows; everything else is denied. All traffic goes through the API routes, which check
the caller's role on every request, so no route can leak another trainee's data.

### Points

| Rule                                              | Points |
| ------------------------------------------------- | ------ |
| Grade A / B / C (approved submission)             | 3 / 2 / 1 |
| Submitted before the deadline                     | +1     |
| Submitted at least 2 days before the deadline     | +2 (instead of +1) |
| Submitted after the deadline (Late)               | −1     |
| Present at a Session, Talk or Visit               | +1 each |

Only the **best approved submission per task** counts. The leaderboard ranks trainees by total
points and shows names, rank and points only.

---

## 4. Setup

### 4.1 Supabase

1. Create a free Supabase project.
2. Run the SQL in `supabase/schema.sql` (or create the tables listed above) — the app expects the
   column names shown in section 3.
3. Create two **private** storage buckets: `task-files` and `submission-files`.
4. Create the Admin Officer user (email `admin@internship.local`, password of your choice) and add
   a matching row in `profiles` with `role = 'admin'`. On a fresh deployment the app can also create
   it automatically from `ADMIN_OFFICER_USERNAME` / `ADMIN_OFFICER_PASSWORD`.
5. Enable `pg_cron` and `pg_net` and run `supabase/cron.sql` (keep-alive + reminder sweep).

### 4.2 Local development

```bash
npm install
cp .env.example .env      # fill in the values
npm run dev               # http://localhost:5173
```

The API routes run on Vercel (`vercel dev`) — plain `vite` only serves the frontend.

### 4.3 Deploy

```bash
npm run build
vercel deploy --prod
```

Set every variable from `.env.example` in the Vercel project settings. `APP_URL` must be the public
URL (it is used in email links and the Google Drive OAuth redirect).

---

## 5. Environment variables

See `.env.example` for the full list with comments. The important ones:

| Variable | Purpose |
| -------- | ------- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Server-side Supabase access |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key used by the API routes |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | Frontend Supabase client (auth only) |
| `APP_URL` | Public URL of the app |
| `ADMIN_OFFICER_*` | Seeds the Admin Officer account, email and WhatsApp number |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES` | Sign-in lockout |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Hostinger mailbox |
| `REMINDER_HOUR_PKT` | Hour (Asia/Karachi) at which reminders are sent (default 9) |
| `CRON_SECRET` | Shared secret for the cron-triggered reminder sweep |
| `CREDENTIALS_ENCRYPTION_KEY` | Encryption key for the password vault |
| `GOOGLE_DRIVE_*` | Google Drive OAuth (see below) |

If SMTP is not configured, every email is still generated and stored in the outbox
(**Settings → Emails**) with status `queued`, so nothing is lost.

---

## 6. Emails

All emails are sent from the Hostinger mailbox and logged in `email_log` with a unique key, so the
same email can never be sent twice. Every email ends with:

> Please do not reply to this email. For any question, message your Admin Officer on WhatsApp
> (wa.me link built from the Settings number).

**Trainee emails**

1. New task — immediately when the task is assigned
2. Reminder — 1 day before the deadline (~9:00 AM Asia/Karachi)
3. Reminder — on the deadline day
4. Overdue — **once**, the day after the deadline
5. Decision (approve with grade + feedback, or reject with feedback)
6. Deadline changed
7. Events and announcements

Reminders stop as soon as the trainee has a submission waiting for review, stop **permanently**
after an approval, and resume (only the ones not sent yet) after a rejection. When a deadline
changes, reminders whose time has already passed are skipped. There is no manual reminder button —
reminders are automatic only.

**Admin Officer emails**

- Every new submission (including new submissions on already-approved tasks): trainee name, task
  title, time, Late tag, review link
- Post-deadline summary per task: how many submitted, who submitted, who did not

---

## 7. Google Drive (videos and files over 25 MB)

Uploads are routed automatically — the trainee never chooses:

- any **video**, or any file **larger than 25 MB** → Google Drive
- everything else → Supabase Storage

Files are stored as **Task name / Trainee name / file** (e.g. `Week 3 Task / Ali Khan / video.mp4`),
and large uploads use a resumable, chunked upload with a progress bar.

Service accounts cannot write to a personal My Drive, so the Admin Officer connects **their own
Google account** with OAuth.

### 7.1 Create the OAuth client

1. Open <https://console.cloud.google.com/> and create (or pick) a project.
2. **APIs & Services → Library** → enable **Google Drive API**.
3. **APIs & Services → OAuth consent screen** → type *External*, fill in the app name and your
   email, add the scope `https://www.googleapis.com/auth/drive.file` and add your own Google
   address as a test user.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID** → type *Web
   application*.
5. Add an **Authorized redirect URI**:
   `https://YOUR-APP.vercel.app/api/drive?action=callback`
6. Copy the **Client ID** and **Client secret**.

### 7.2 Connect the account

1. Add `GOOGLE_DRIVE_CLIENT_ID`, `GOOGLE_DRIVE_CLIENT_SECRET` and `GOOGLE_DRIVE_REDIRECT_URI` to the
   Vercel environment and redeploy.
2. Sign in as the Admin Officer → **Settings → Google Drive → Connect Google Drive**.
3. Choose the Admin Officer's Google account. The refresh token is stored server-side and the tab
   shows the connected address.

Optional:

- `GOOGLE_DRIVE_ROOT_FOLDER_ID` — the Drive folder that holds the task folders (create a folder in
  Drive, copy the id from its URL).
- `GOOGLE_DRIVE_SHARED_DRIVE_ID` — set this to move to a **Google Workspace Shared Drive**. Every
  call already passes `supportsAllDrives`, so no code change is needed.
- `GOOGLE_DRIVE_REFRESH_TOKEN` — set it directly instead of using the connect button.

While Drive is not connected, videos and large files fall back to Supabase Storage (up to the
50 MB free-tier limit) and the trainee sees a clear message when a file is larger than that.

---

## 8. Storage, exports and reset

**Settings → Storage** shows the Supabase Storage and database usage and lets the Admin Officer
delete old files by task or by trainee. Files stay in storage until they are deleted there.

**Settings → Export** produces an Excel workbook (trainees, tasks, submissions, grades, attendance,
points, summary, leaderboard), a ZIP of every file in Supabase Storage, and — when Google Drive is
connected — the same export as a Google Sheet. Exports are manual; nothing is backed up
automatically.

**Settings → Reset** wipes the batch data for a new batch. It requires typing `RESET`, exports all
data first, and does **not** delete Supabase Storage files.

---

## 9. Project structure

```
api/                 Vercel serverless routes (auth, trainees, tasks, submissions,
                     events, dashboard, reports, admin, drive)
server/lib/          Shared server code (auth guards, points, email, reminders,
                     Drive, uploads, crypto, settings)
src/                 React app (trainee dashboard, Admin Officer console, UI kit)
public/              manifest, service worker, icons
scripts/             icon generator + end-to-end checks
supabase/cron.sql    keep-alive + hourly reminder sweep
```

Useful scripts:

```bash
python3 scripts/make-icons.py                      # regenerate PWA icons
node scripts/e2e-seed.mjs https://your-app.app     # create demo data end-to-end
node scripts/e2e-check.mjs https://your-app.app    # permission checks
node scripts/e2e-features.mjs https://your-app.app # reminders, bulk create, deletes
```

--- 

## 10. Free-tier notes

- The schema is small (a few hundred KB for a full batch) and files are only stored when they are
  actually uploaded.
- `supabase/cron.sql` keeps the project awake with a daily ping.
- Both storage buckets are private; files are only ever served through short-lived signed URLs
  created by the API after an assignment/ownership check.
