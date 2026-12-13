import { HISTORY_PAGE_SIZE } from '@keyclashr/shared';
import { useState } from 'react';
import { PageHeading } from '../app/PageHeading';
import { HistoryTable } from '../features/stats/HistoryTable';
import { StatsFilters } from '../features/stats/StatsFilters';
import { StatsOverview } from '../features/stats/StatsOverview';
import { MODE_LABELS } from '../features/stats/statsData';
import { useMyRaces, useStats } from '../features/stats/useStats';
import { useStatsFilters } from '../features/stats/useStatsFilters';
import { usePageTitle } from '../lib/usePageTitle';

const H2 = 'text-xl font-semibold text-slate-900';

/** `/stats` (FR-STATS-*): filters, summary, charts and race history. Logged-in users only. */
export default function StatsPage() {
  usePageTitle('Stats');
  const { filters, update } = useStatsFilters();
  const { range, mode, page } = filters;

  // Both requests start together; the components below read the same cached queries.
  const stats = useStats({ range, mode });
  useMyRaces({ page, pageSize: HISTORY_PAGE_SIZE, mode });

  // The history appears once the overview has loaded the first time. Otherwise it would sit
  // under the tall overview skeleton and jump up when that turns into the short empty state
  // (NFR-PERF-2, CLS).
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  if (!overviewLoaded && !stats.isPending) setOverviewLoaded(true);

  return (
    <section className="flex flex-col gap-8">
      <PageHeading>Your stats</PageHeading>

      <StatsFilters range={range} mode={mode} onChange={update} />

      <section aria-labelledby="stats-overview" className="flex flex-col gap-4">
        <h2 id="stats-overview" className={H2}>
          Overview
        </h2>
        <StatsOverview query={{ range, mode }} />
      </section>

      {overviewLoaded && (
        <section aria-labelledby="stats-history" className="flex flex-col gap-4">
          <div>
            <h2 id="stats-history" className={H2}>
              Race history
            </h2>
            <p className="text-sm text-slate-600">{`${MODE_LABELS[mode]}, all dates, newest first.`}</p>
          </div>
          <HistoryTable
            mode={mode}
            page={page}
            onPageChange={(next) => {
              update({ page: next });
            }}
          />
        </section>
      )}
    </section>
  );
}
