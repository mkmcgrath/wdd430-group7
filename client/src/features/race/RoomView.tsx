import type { SeatView } from '@keyclashr/shared';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, LiveRegion, Spinner } from '../../components/ui';
import { Announcer } from './Announcer';
import { Countdown } from './Countdown';
import { JoinError } from './JoinError';
import { Lobby } from './Lobby';
import { RaceView } from './RaceView';
import { selectNotice, selectRace, useRaceStore, type InRoomState } from './raceStore';
import { Results } from './Results';
import { findSeat, opponentOf } from './seats';
import { secondsUntil, useServerNow } from './useServerNow';

/** After this long, the joining spinner explains a cold start (NFR-PERF-6). */
export const SLOW_JOIN_HINT_MS = 5000;

export type RoomViewProps = {
  /** The normalised room code from the URL. */
  code: string;
  /** Retries a failed join (generic errors only). */
  onRetry: () => void;
};

/** Renders the room from the race store: joining, join errors, then one screen per phase. */
export function RoomView({ code, onRetry }: RoomViewProps) {
  const race = useRaceStore(selectRace);

  if (race.status === 'joinError' && race.code === code) {
    return <JoinError error={race.error} onRetry={onRetry} />;
  }
  if (race.status !== 'inRoom' || race.code !== code) return <Joining />;
  return (
    <Announcer>
      <InRoom race={race} />
    </Announcer>
  );
}

function InRoom({ race }: { race: InRoomState }) {
  const { room, seatId, clockOffsetMs } = race;
  const online = race.connection === 'online';
  const setReady = useRaceStore((s) => s.setReady);
  const leaveRoom = useRaceStore((s) => s.leaveRoom);
  const navigate = useNavigate();
  // FR-ROOM-7: leaving frees the seat, forgets its token and goes home.
  const leave = () => {
    leaveRoom();
    void navigate('/');
  };
  const sendProgress = useRaceStore((s) => s.sendProgress);
  const requestRematch = useRaceStore((s) => s.requestRematch);
  const opponent = findSeat(room, opponentOf(seatId));

  return (
    <div className="flex flex-col gap-6">
      <ConnectionBanner online={online} />
      <ServerNotice />
      {opponent?.connection === 'disconnected' && opponent.graceEndsAt !== null && (
        <OpponentDisconnected
          opponent={opponent}
          graceEndsAt={opponent.graceEndsAt}
          clockOffsetMs={clockOffsetMs}
        />
      )}
      {(() => {
        switch (room.phase) {
          case 'waiting':
          case 'lobby':
            return (
              <Lobby
                room={room}
                seatId={seatId}
                online={online}
                onReady={setReady}
                onLeave={leave}
              />
            );
          case 'countdown':
            return (
              <Countdown
                room={room}
                clockOffsetMs={clockOffsetMs}
                online={online}
                onCancel={() => {
                  setReady(false);
                }}
              />
            );
          case 'racing': {
            const resume = race.resume?.startedAt === room.startedAt ? race.resume : undefined;
            return (
              <RaceView
                // A new race or seat reclaim starts from its own accepted progress.
                key={`${room.startedAt}:${resume?.generation ?? 0}`}
                resumeProgress={resume?.progress}
                room={room}
                seatId={seatId}
                clockOffsetMs={clockOffsetMs}
                online={online}
                sendProgress={sendProgress}
              />
            );
          }
          case 'results':
            return (
              <Results
                room={room}
                seatId={seatId}
                online={online}
                onRematch={requestRematch}
                onLeave={leave}
              />
            );
        }
      })()}
    </div>
  );
}

/** Spinner while connecting and joining; mentions the free tier's cold start if it's slow. */
function Joining() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      setSlow(true);
    }, SLOW_JOIN_HINT_MS);
    return () => {
      clearTimeout(id);
    };
  }, []);

  return (
    <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-center">
      <Spinner label="Joining room" />
      <p className="text-slate-700">Joining room…</p>
      {slow && (
        <p className="max-w-prose text-sm text-slate-600">
          The server may be waking up. This can take up to a minute.
        </p>
      )}
    </div>
  );
}

/**
 * FR-DC-6: a banner while our own socket is down (inputs are disabled meanwhile), and polite
 * "lost"/"restored" announcements (NFR-A11Y-6).
 */
function ConnectionBanner({ online }: { online: boolean }) {
  const [wasOffline, setWasOffline] = useState(false);
  if (!online && !wasOffline) setWasOffline(true);

  return (
    <>
      <LiveRegion>
        {online ? (wasOffline ? 'Connection restored' : '') : 'Connection lost — reconnecting…'}
      </LiveRegion>
      {!online && (
        <p className="flex items-center gap-3 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 font-medium text-amber-900">
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-amber-300 border-t-amber-800 motion-reduce:animate-none"
          />
          Connection lost — reconnecting…
        </p>
      )}
    </>
  );
}

/** `server:error` events (e.g. rate limits): shown until dismissed or the room changes. */
function ServerNotice() {
  const notice = useRaceStore(selectNotice);
  const dismiss = useRaceStore((s) => s.dismissNotice);
  if (!notice) return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-4 py-3"
    >
      <p className="text-red-800">{notice.message}</p>
      <Button variant="ghost" size="sm" onClick={dismiss}>
        Dismiss
      </Button>
    </div>
  );
}

type OpponentDisconnectedProps = {
  opponent: SeatView;
  graceEndsAt: number;
  clockOffsetMs: number;
};

/** FR-DC-1: "Kim disconnected — waiting 12s", counting down to the server's grace deadline. */
function OpponentDisconnected({ opponent, graceEndsAt, clockOffsetMs }: OpponentDisconnectedProps) {
  const seconds = secondsUntil(graceEndsAt, useServerNow(clockOffsetMs, 250));
  return (
    // Not a live region: a ticking countdown would be read out every second.
    <p className="rounded-md border border-slate-300 bg-slate-50 px-4 py-3 text-slate-800">
      {opponent.displayName} disconnected — waiting {seconds}s
    </p>
  );
}
