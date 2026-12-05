import { Link } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { buttonClasses } from '../components/ui/Button';
import { usePageTitle } from '../lib/usePageTitle';

/**
 * In the main bundle, not lazy (§15.1). T-B-8 adds the nickname field and the create/join
 * race actions (FR-HOME-*).
 */
export default function HomePage() {
  usePageTitle();

  return (
    <section className="flex flex-col items-start gap-6">
      <PageHeading className="text-4xl">KeyClashr</PageHeading>
      <p className="max-w-prose text-lg text-slate-700">
        Real-time 1v1 typing races. Send a friend a link, race the same passage, and see who types
        faster.
      </p>
      <Link to="/practice" className={buttonClasses()}>
        Practice solo
      </Link>
    </section>
  );
}
