import { Link, NavLink } from 'react-router';
import { buttonClasses } from '../components/ui/Button';
import { cx } from '../lib/cx';

// Active links get an underline as well as a colour, so the state never relies on colour alone.
const navLinkClasses = ({ isActive }: { isActive: boolean }): string =>
  cx(
    'rounded px-1 py-0.5 font-medium hover:text-blue-800 hover:underline',
    isActive ? 'text-blue-800 underline underline-offset-4' : 'text-slate-700',
  );

/**
 * FR-UI-5 header. For now it always shows the guest links. T-B-2 adds the signed-in state
 * (username, Log out) and the Stats link for logged-in users.
 */
export function Header() {
  return (
    <header className="border-b border-slate-200">
      <nav
        aria-label="Main"
        className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:gap-x-6"
      >
        <Link to="/" className="rounded text-xl font-bold tracking-tight text-slate-900">
          KeyClashr
        </Link>
        <ul className="flex flex-1 items-center gap-4">
          <li>
            <NavLink to="/practice" className={navLinkClasses}>
              Practice
            </NavLink>
          </li>
        </ul>
        <ul className="flex items-center gap-3">
          <li>
            <NavLink to="/login" className={navLinkClasses}>
              Log in
            </NavLink>
          </li>
          <li>
            <Link to="/register" className={buttonClasses({ size: 'sm' })}>
              Sign up
            </Link>
          </li>
        </ul>
      </nav>
    </header>
  );
}
