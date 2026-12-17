-- Run this once in the Supabase SQL editor.
--
-- 1) Keep-alive: a free-tier project pauses after a week without activity.
--    This daily ping keeps it awake.
-- 2) Reminder sweep: hourly call to the app so reminders go out at ~9:00 AM
--    Asia/Karachi (the hour itself is set with REMINDER_HOUR_PKT).

create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Keep-alive (daily at 03:00 UTC)
select cron.schedule(
  'internship-keep-alive',
  '0 3 * * *',
  $$ select count(*) from public.profiles; $$
);

-- Automatic reminders (every hour at minute 5)
-- Replace the URL and the secret with your own values.
select cron.schedule(
  'internship-email-sweep',
  '5 * * * *',
  $$
  select net.http_post(
    url := 'https://www.fnstraining.online/api/admin?action=email-sweep',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', 'YOUR_CRON_SECRET'
    ),
    body := '{}'::jsonb
  );
  $$
);

-- To remove them later:
-- select cron.unschedule('internship-keep-alive');
-- select cron.unschedule('internship-email-sweep');
