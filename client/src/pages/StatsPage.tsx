import { PageHeading } from '../app/PageHeading';
import { EmptyState } from '../components/ui/EmptyState';
import { usePageTitle } from '../lib/usePageTitle';

/** Placeholder route. T-C-3 builds the real page (FR-STATS-*). */
export default function StatsPage() {
  usePageTitle('Stats');

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Your stats</PageHeading>
      <EmptyState title="Coming soon" description="This page is still being built." />
    </section>
  );
}
