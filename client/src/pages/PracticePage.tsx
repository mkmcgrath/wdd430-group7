import { PageHeading } from '../app/PageHeading';
import { EmptyState } from '../components/ui/EmptyState';
import { usePageTitle } from '../lib/usePageTitle';

/** Placeholder route. T-B-4 builds the real page (FR-SOLO-*). */
export default function PracticePage() {
  usePageTitle('Practice');

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Solo practice</PageHeading>
      <EmptyState title="Coming soon" description="This page is still being built." />
    </section>
  );
}
