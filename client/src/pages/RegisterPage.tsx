import { PageHeading } from '../app/PageHeading';
import { EmptyState } from '../components/ui/EmptyState';
import { usePageTitle } from '../lib/usePageTitle';

/** Placeholder route. T-B-2 builds the real page (FR-AUTH-1). */
export default function RegisterPage() {
  usePageTitle('Sign up');

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Create an account</PageHeading>
      <EmptyState title="Coming soon" description="This page is still being built." />
    </section>
  );
}
