import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';

type FeedbackRow = { id: string; trainee_name: string; attended: boolean; comment: string; created_at: string };

export function EventFeedbackPanel({ eventId, eligibleCount }: { eventId: number; eligibleCount: number }) {
  const [comments, setComments] = useState<FeedbackRow[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    void apiGet<{ comments: FeedbackRow[] }>(`/api/events?action=feedback&eventId=${eventId}`).then((result) => setComments(result.comments)).catch(() => {});
  }, [eventId]);
  return <section className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
    <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className="text-sm font-bold text-teal-800 hover:underline dark:text-teal-300">
      Feedback · {comments.length} / {eligibleCount} Lahore trainees submitted
    </button>
    {open ? comments.length ? <ul className="mt-3 space-y-3">{comments.map((item) => <li key={item.id} className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70"><div className="flex flex-wrap items-center gap-2"><strong className="text-sm">{item.trainee_name}</strong><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${item.attended ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{item.attended ? 'Attended' : 'Could not attend'}</span><time className="ml-auto text-xs text-slate-500">{new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' }).format(new Date(item.created_at))}</time></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-700 dark:text-slate-300">{item.comment}</p></li>)}</ul> : <p className="mt-2 text-sm text-slate-500">No feedback submitted yet.</p> : null}
  </section>;
}
