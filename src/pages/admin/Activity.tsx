import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiGet } from '../../lib/api';
import { activityLabel, formatDateTime } from '../../lib/format';
import type { ActivityRow } from '../../lib/types';
import { Button, Card, EmptyState, PageHeader, Skeleton } from '../../components/ui';

export default function Activity() {
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await apiGet<{ activity: ActivityRow[] }>('/api/admin?section=activity');
      setRows(data.activity);
    } catch {
      setRows([]);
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
        title="Activity log"
        subtitle="Latest first: sign-ins, submissions, file opens and failed sign-in lockouts."
        action={
          <Button variant="secondary" size="sm" icon={<RefreshCw className="h-4 w-4" />} onClick={() => void load()}>
            Refresh
          </Button>
        }
      />

      {loading ? (
        <Skeleton className="h-64" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState title="Nothing logged yet" />
        </Card>
      ) : (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {rows.map((row) => (
            <div key={row.id} className="p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    row.action === 'lockout'
                      ? 'bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-200'
                      : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {activityLabel(row.action)}
                </span>
                <span className="text-xs text-slate-400">{formatDateTime(row.created_at)}</span>
              </div>
              <p className="mt-1.5 text-sm text-slate-700 dark:text-slate-200 break-anywhere">
                {row.detail}
              </p>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
