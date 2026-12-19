import type { LeaderboardRow } from '../../lib/types';
import { LeaderboardDisplay } from '../LeaderboardDisplay';

export function LeaderboardSection({ rows }: { rows: LeaderboardRow[] }) {
  return <LeaderboardDisplay rows={rows} showSpotlight />;
}
