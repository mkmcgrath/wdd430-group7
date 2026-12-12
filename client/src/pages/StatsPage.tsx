import { PageHeading } from '../app/PageHeading';
import { HistoryTable } from '../features/stats/HistoryTable';
import { StatsFilters } from '../features/stats/StatsFilters';
import { StatsOverview } from '../features/stats/StatsOverview';
import { MODE_LABELS } from '../features/stats/statsData';
import { useStatsFilters } from '../features/stats/useStatsFilters';
import { usePageTitle } from '../lib/usePageTitle';

const H2 = 'text-xl font-semibold text-slate-900';

/** `/stats` (FR-STATS-*): filters, summary, charts and race history. Logged-in users only. */
export default function StatsPage() {
  usePageTitle('Stats');
  const { filters, update } = useStatsFilters();
  const { range, mode, page } = filters;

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
    </section>
  );
}
