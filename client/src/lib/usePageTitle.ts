import { useEffect } from 'react';

export const APP_NAME = 'KeyClashr';

/** "Stats · KeyClashr", or just "KeyClashr" with no page title (§15.1). */
export const formatPageTitle = (title?: string): string =>
  title ? `${title} · ${APP_NAME}` : APP_NAME;

/** Sets `document.title` for the current page (NFR-A11Y-11). */
export function usePageTitle(title?: string): void {
  useEffect(() => {
    document.title = formatPageTitle(title);
  }, [title]);
}
