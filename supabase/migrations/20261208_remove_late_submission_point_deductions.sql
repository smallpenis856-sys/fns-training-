-- Restore the single point deducted by the legacy late-scoring rule while
-- preserving all other ledger values and bonuses. Match only ledger reasons
-- emitted by that rule; the cleanup makes repeated runs safe.
update public.points_ledger as ledger
set points = ledger.points + 1,
    reason = regexp_replace(ledger.reason, '[[:space:]]*[−-][[:space:]]*1 late[[:space:]]*$', '', 'i')
from public.submissions as submission
where ledger.submission_id = submission.id
  and ledger.source_type = 'task'
  and submission.status = 'approved'
  and submission.is_late = true
  and coalesce(submission.points_is_custom, false) = false
  and coalesce(submission.is_historical, false) = false
  and ledger.reason ~* '[−-][[:space:]]*1 late[[:space:]]*$';
