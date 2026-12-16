import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FileCheck2, RefreshCw } from 'lucide-react';
import { apiGet } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import type { AdminSubmission } from '../../lib/types';
import { Button, Card, EmptyState, PageHeader, Skeleton } from '../../components/ui';
import { LateChip } from '../../components/StatusChip';
import { FormattedText } from '../../components/FormattedText';

function reviewWaitLabel(submittedAt: string) {
  const hours = Math.floor((Date.now() - new Date(submittedAt).getTime()) / 3600000);
  if (hours < 24) return null;
  const days = Math.floor(hours / 24);
  return `Waiting ${days ? `${days}d` : `${hours}h`}`;
}

export default function ReviewQueue() {
  const [items, setItems] = useState<AdminSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const data = await apiGet<{ submissions: AdminSubmission[] }>(
        '/api/submissions?action=pending'
      );
      setItems(data.submissions);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load the review queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pending review"
        action={
          <Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : error ? (
        <Card className="p-6 text-rose-700 dark:text-rose-300">{error}</Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FileCheck2 className="h-7 w-7" />}
            title="All caught up"
            description="There is nothing waiting for review right now."
          />
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <Link key={item.id} to={`/admin/review/${item.id}`} className="block">
              <Card className="border border-gray-200/80 p-4 transition hover:border-teal-400 hover:shadow-md dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-base font-bold text-slate-900 dark:text-slate-50">
                        {item.trainee?.full_name || 'Trainee'}
                      </p>
                      {item.is_late ? <LateChip size="sm" /> : null}
                      {reviewWaitLabel(item.submitted_at) ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900 dark:bg-amber-950 dark:text-amber-200">{reviewWaitLabel(item.submitted_at)}</span> : null}
                    </div>
                    <p className="truncate text-sm text-slate-600 dark:text-slate-300">
                      {item.task?.title || 'Task'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatDateTime(item.submitted_at)} · {item.files.length} file(s)
                    </p>
                    {item.task?.description ? <div className="mt-3 mb-3 rounded-xl border border-[#146C38]/35 bg-[#F2F9F4] p-3.5 sm:p-4 text-sm text-gray-800 leading-relaxed whitespace-pre-line break-words dark:border-emerald-700/60 dark:bg-emerald-950/30 dark:text-slate-200"><FormattedText>{item.task.description}</FormattedText></div> : null}
                  </div>
                  <ArrowRight className="h-5 w-5 shrink-0 text-slate-400" />
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
