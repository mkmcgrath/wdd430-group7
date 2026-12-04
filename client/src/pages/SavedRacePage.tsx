import { PageHeading } from '../app/PageHeading';
import { EmptyState } from '../components/ui/EmptyState';
import { usePageTitle } from '../lib/usePageTitle';

/** Placeholder route. T-B-7 builds the real page (FR-SAVED-*). */
export default function SavedRacePage() {
  usePageTitle('Race result');

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Race result</PageHeading>
      <EmptyState title="Coming soon" description="Saved race pages are still being built." />
    </section>
  );
}
