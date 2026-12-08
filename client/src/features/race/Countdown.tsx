import type { RoomSnapshotOf } from '@keyclashr/shared';
import { useEffect } from 'react';
import { Button } from '../../components/ui';
import { PassageDisplay, TypingInput } from '../typing';
import { useAnnounce } from './Announcer';
import { secondsUntil, useServerNow } from './useServerNow';

export type CountdownProps = {
  room: RoomSnapshotOf<'countdown'>;
  clockOffsetMs: number;
  online: boolean;
  /** FR-ROOM-6: un-readying cancels the countdown. */
  onCancel: () => void;
};

/** "3", "2", "1", then "Go!" once the server's start time has passed. */
export const countdownLabel = (startsAt: number, now: number): string => {
  const seconds = secondsUntil(startsAt, now);
  return seconds === 0 ? 'Go!' : String(seconds);
};

/**
 * FR-RACE-1: a 3-2-1 countdown timed to the server's `startsAt`. The passage is visible but the
 * input is disabled. Each number is announced assertively (NFR-A11Y-6). No scaling animation,
 * so there is nothing to turn off for reduced motion (NFR-A11Y-8).
 */
export function Countdown({ room, clockOffsetMs, online, onCancel }: CountdownProps) {
  const label = countdownLabel(room.startsAt, useServerNow(clockOffsetMs, 100));
  const announce = useAnnounce();
  useEffect(() => {
    announce(label);
  }, [announce, label]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-2" aria-hidden="true">
        <p className="text-sm font-medium tracking-wide text-slate-600 uppercase">Race starts in</p>
        <p className="font-mono text-7xl font-bold text-slate-900 tabular-nums">{label}</p>
      </div>

      <PassageDisplay passage={room.passage.text} committed={0} input="" />
      <TypingInput label="Type the passage" value="" onChange={() => undefined} disabled />

      <div>
        <Button variant="secondary" disabled={!online} onClick={onCancel}>
          Not ready
        </Button>
      </div>
    </div>
  );
}
