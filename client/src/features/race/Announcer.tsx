import { createContext, useContext, useState, type ReactNode } from 'react';
import { LiveRegion } from '../../components/ui';

const AnnounceContext = createContext<(message: string) => void>(() => undefined);

/**
 * One assertive live region for the whole room page (NFR-A11Y-6: countdown numbers, race start
 * and finish). It stays mounted across phases, so a message is read even when the component
 * that sends it has only just mounted.
 */
export function Announcer({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  return (
    <AnnounceContext value={setMessage}>
      <LiveRegion politeness="assertive">{message}</LiveRegion>
      {children}
    </AnnounceContext>
  );
}

/** `announce('Go!')`. Call it from an effect or an event handler, not during render. */
export const useAnnounce = (): ((message: string) => void) => useContext(AnnounceContext);
