import type { StatsQuery, StatsRange } from '@keyclashr/shared';
import { Link } from 'react-router';
import { buttonClasses, EmptyState, ErrorState, Skeleton } from '../../components/ui';
import { AccuracyChart, OutcomeChart, STATS_CHART_HEIGHT, WpmTrendChart } from './StatsCharts';
import { SummaryCards, SummaryCardsSkeleton } from './SummaryCards';
import { useStats } from './useStats';

const EMPTY_DESCRIPTIONS: Readonly<Record<StatsRange, string>> = {
  '7d': 'No races saved in the last 7 days.',
  '30d': 'No races saved in the last 30 days.',
  all: 'No races saved yet.',
};

const CHART_SKELETON_HEIGHT = { height: STATS_CHART_HEIGHT + 120 };

function OverviewSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-6">
      <span className="sr-only">Loading your stats</span>
      <SummaryCardsSkeleton />
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1, 2].map((i) => (
          <div key={i} style={CHART_SKELETON_HEIGHT} className={i === 0 ? 'lg:col-span-2' : ''}>
            <Skeleton className="h-full w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Summary cards and charts for the current range and mode (FR-STATS-1 to FR-STATS-4, FR-STATS-8),
 * with loading, error and empty states (FR-UI-1).
 */
export function StatsOverview({ query }: { query: StatsQuery }) {
  const stats = useStats(query);

  if (stats.isPending) return <OverviewSkeleton />;

  if (stats.isError) {
    return (
      <ErrorState
        headingLevel="h3"
        title="Couldn't load your stats"
        message={stats.error.message}
        onRetry={() => void stats.refetch()}
      />
    );
  }

  const data = stats.data;

  if (data.summary.totalRaces === 0) {
    return (
      <EmptyState
        headingLevel="h3"
        title="No races in this range"
        description={`${EMPTY_DESCRIPTIONS[query.range]} Race to start filling this page.`}
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/practice" className={buttonClasses()}>
              Practice solo
            </Link>
            <Link to="/" className={buttonClasses({ variant: 'secondary' })}>
              Create a race
            </Link>
          </div>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <SummaryCards summary={data.summary} />
      <div className="grid gap-6 lg:grid-cols-2">
        <WpmTrendChart stats={data} className="lg:col-span-2" />
        <AccuracyChart stats={data} />
        {query.mode !== 'solo' && <OutcomeChart stats={data} />}
      </div>
    </div>
  );
}
