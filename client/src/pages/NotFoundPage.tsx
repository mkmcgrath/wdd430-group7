import { Link } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { buttonClasses } from '../components/ui/Button';
import { usePageTitle } from '../lib/usePageTitle';

/** FR-UI-3: unknown routes get a 404 page with a link home. */
export default function NotFoundPage() {
  usePageTitle('Page not found');

  return (
    <section className="flex flex-col items-start gap-6">
      <PageHeading>Page not found</PageHeading>
      <p className="max-w-prose text-slate-700">
        There's nothing at this address. Check the link, or head back to the home page.
      </p>
      <Link to="/" className={buttonClasses()}>
        Go home
      </Link>
    </section>
  );
}
