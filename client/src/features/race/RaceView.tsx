import { wpm, type ProgressPayload, type RoomSnapshotOf, type SeatId } from '@keyclashr/shared';
import { useEffect, useRef, useState } from 'react';
import { LiveRegion, ProgressTrack } from '../../components/ui';
import { useAnnounce } from './Announcer';
import { hasTypingError, PassageDisplay, TypingInput, useTypingEngine } from '../typing';
import { createProgressThrottle } from './progressThrottle';
import { findSeat, formatAccuracy, formatDuration, formatWpm, opponentOf } from './seats';
import { formatClock, useServerNow } from './useServerNow';

/** FR-RACE-3: the "time remaining" warning shows in the last 30 s. */
export const TIME_WARNING_MS = 30_000;

/** NFR-A11Y-6: opponent milestones announced politely, not on every update. */
const MILESTONES = [25, 50, 75, 100] as const;

export type RaceViewProps = {
  room: RoomSnapshotOf<'racing'>;
  seatId: SeatId;
  clockOffsetMs: number;
  /** False while reconnecting: typing is disabled (FR-DC-6). */
  online: boolean;
  sendProgress: (payload: ProgressPayload) => void;
  resumeProgress?: ProgressPayload | undefined;
};

const percentOf = (position: number, charCount: number): number =>
  charCount === 0 ? 0 : (position / charCount) * 100;

/** FR-RACE-2…6: live typing, both progress tracks, the race timer and the finish state. */
export function RaceView({
  room,
  seatId,
  clockOffsetMs,
  online,
  sendProgress,
  resumeProgress,
}: RaceViewProps) {
  const { passage } = room;
  const engine = useTypingEngine(passage.text, resumeProgress);
  const serverNow = useServerNow(clockOffsetMs, 250);
  const elapsedMs = Math.max(0, serverNow - room.startedAt);
  const remainingMs = Math.max(0, room.endsAt - serverNow);

  const mine = room.progress[seatId];
  const finishedByServer = mine?.finished === true;
  const typingEnabled = online && !engine.finished && !finishedByServer;

  useProgressSender(
    {
      position: engine.position,
      totalKeystrokes: engine.totalKeystrokes,
      errorKeystrokes: engine.errorKeystrokes,
    },
    engine.finished,
    online && !finishedByServer,
    sendProgress,
    resumeProgress,
  );

  // FR-RACE-2: focus the input when the race starts, and again after a reconnect.
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (typingEnabled) inputRef.current?.focus();
  }, [typingEnabled]);

  const opponentId = opponentOf(seatId);
  const opponent = findSeat(room, opponentId);
  const opponentProgress = room.progress[opponentId];
  const opponentName = opponent?.displayName ?? 'Opponent';
  const opponentPercent = percentOf(opponentProgress?.position ?? 0, passage.charCount);
  const opponentWpm = opponentProgress?.wpm ?? 0;
  const opponentAnnouncement = milestoneAnnouncement(opponentName, opponentPercent);

  const announce = useAnnounce();
  useEffect(() => {
    announce(engine.finished ? 'You finished!' : 'Go!');
  }, [announce, engine.finished]);

  const myPercent = percentOf(engine.position, passage.charCount);
  // Cosmetic until the server confirms the finish (§7.3); then the server's numbers are shown.
  const myWpm = finishedByServer ? mine.wpm : wpm(engine.position, elapsedMs);
  const pct = (value: number) => String(Math.round(value));

  return (
    <div className="flex flex-col gap-6">
      <LiveRegion>{opponentAnnouncement}</LiveRegion>

      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <p className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
          <span className="sr-only">Time elapsed </span>
          {formatClock(elapsedMs / 1000)}
        </p>
        {remainingMs <= TIME_WARNING_MS && (
          <p className="font-medium text-amber-900">
            {formatClock(Math.ceil(remainingMs / 1000))} left
          </p>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <ProgressTrack
          label="You"
          value={myPercent}
          valueText={`You: ${pct(myPercent)} percent, ${formatWpm(myWpm)} words per minute`}
        />
        <ProgressTrack
          label={opponentName}
          tone="opponent"
          value={opponentPercent}
          valueText={`${opponentName}: ${pct(opponentPercent)} percent, ${formatWpm(opponentWpm)} words per minute`}
        />
      </div>

      <PassageDisplay passage={passage.text} committed={engine.committed} input={engine.input} />

      {engine.finished || finishedByServer ? (
        <FinishedPanel
          stats={
            finishedByServer
              ? {
                  wpm: mine.wpm,
                  accuracy: mine.finishStats?.accuracy,
                  durationMs: mine.finishStats?.durationMs,
                }
              : null
          }
          opponentStillRacing={opponentProgress?.finished !== true}
          opponentName={opponentName}
        />
      ) : (
        <TypingInput
          ref={inputRef}
          label="Type the passage"
          value={engine.input}
          onChange={engine.handleInputChange}
          onKeyDown={engine.handleKeyDown}
          invalid={hasTypingError(passage.text, engine.committed, engine.input)}
          disabled={!typingEnabled}
        />
      )}
    </div>
  );
}

type FinishedPanelProps = {
  stats: { wpm: number; accuracy?: number | undefined; durationMs?: number | undefined } | null;
  opponentStillRacing: boolean;
  opponentName: string;
};

/** FR-RACE-6: your own result straight away, then the opponent's live progress above. */
function FinishedPanel({ stats, opponentStillRacing, opponentName }: FinishedPanelProps) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-green-200 bg-green-50 p-4">
      <h2 className="text-lg font-semibold text-green-900">You finished!</h2>
      {stats ? (
        <p className="text-slate-800">
          {formatWpm(stats.wpm)} WPM
          {stats.accuracy !== undefined && <> · {formatAccuracy(stats.accuracy)} accuracy</>}
          {stats.durationMs !== undefined && <> · {formatDuration(stats.durationMs)}</>}
        </p>
      ) : (
        <p className="text-slate-700">Confirming your time…</p>
      )}
      {opponentStillRacing && (
        <p className="text-slate-700">Waiting for {opponentName} to finish.</p>
      )}
    </div>
  );
}

/**
 * Sends progress through a throttle (FR-RACE-4): at most every 150 ms while it changes, and
 * immediately when the passage is completed.
 */
function useProgressSender(
  payload: ProgressPayload,
  finished: boolean,
  enabled: boolean,
  send: (payload: ProgressPayload) => void,
  initial?: ProgressPayload,
): void {
  const [throttle] = useState(() => createProgressThrottle(send, undefined, undefined, initial));
  useEffect(
    () => () => {
      throttle.dispose();
    },
    [throttle],
  );

  const { position, totalKeystrokes, errorKeystrokes } = payload;
  useEffect(() => {
    if (!enabled) {
      throttle.dispose();
      return;
    }
    throttle.update({ position, totalKeystrokes, errorKeystrokes }, finished);
  }, [throttle, enabled, position, totalKeystrokes, errorKeystrokes, finished]);
}

/** "Kim reached 50%": the highest milestone crossed so far, announced once each. */
function milestoneAnnouncement(name: string, percent: number): string {
  const reached = MILESTONES.filter((milestone) => percent >= milestone).at(-1);
  return reached === undefined ? '' : `${name} reached ${String(reached)}%`;
}
