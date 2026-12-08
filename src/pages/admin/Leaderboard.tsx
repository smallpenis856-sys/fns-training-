import { useEffect, useState } from 'react';
import { apiGet } from '../../lib/api';
import type { LeaderboardRow } from '../../lib/types';
import { LeaderboardDisplay } from '../../components/LeaderboardDisplay';
import { Skeleton } from '../../components/ui';

export default function Leaderboard() {
  const [rows, setRows] = useState<LeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiGet<{ leaderboard: LeaderboardRow[] }>('/api/reports?type=summary')
      .then((data) => setRows(data.leaderboard || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, []);

  return loading ? <Skeleton className="h-80" /> : <LeaderboardDisplay rows={rows} />;
}
