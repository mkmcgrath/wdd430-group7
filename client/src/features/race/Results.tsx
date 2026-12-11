import type { ParticipantResult, RoomSnapshotOf, SeatId } from '@keyclashr/shared';
import { Link } from 'react-router';
import { Badge, Button, buttonClasses, LiveRegion, type BadgeTone } from '../../components/ui';
import { CopyInviteLink } from './CopyInviteLink';
import { findSeat, formatAccuracy, formatDuration, formatWpm, opponentOf } from './seats';
import { RaceWpmChart } from './wpm/RaceWpmChart';

export type ResultsProps = {
  room: RoomSnapshotOf<'results'>;
  seatId: SeatId;
  online: boolean;
  onRematch: () => void;
  onLeave: () => void;
};

const RESULT_LABEL = { WIN: 'Win', LOSS: 'Loss', DRAW: 'Draw' } as const;
const RESULT_TONE = { WIN: 'success', LOSS: 'neutral', DRAW: 'info' } as const satisfies Record<
  ParticipantResult['result'],
  BadgeTone
>;
const STATUS_LABEL = { FINISHED: 'Finished', DNF: 'DNF', FORFEIT: 'Forfeit' } as const;

/** FR-RES-1 to FR-RES-5: the results table, WPM chart, rematch, and a link to the saved race. */
export function Results({ room, seatId, online, onRematch, onLeave }: ResultsProps) {
  const { results, rematchRequestedBy } = room;
  const participants = [...results.participants].sort((a, b) => a.place - b.place);
  const opponentId = opponentOf(seatId);
  const opponentPresent = findSeat(room, opponentId) !== undefined;
  const iRequested = rematchRequestedBy.includes(seatId);
  const opponentRequested = rematchRequestedBy.includes(opponentId);

  return (
    <div className="flex flex-col gap-6">
      <div className="overflow-x-auto">
        <table className="w-full min-w-xl text-left">
          <caption className="mb-2 text-left text-lg font-semibold text-slate-900">
            Race results
          </caption>
          <thead className="border-b border-slate-300 text-sm text-slate-600">
            <tr>
              <th scope="col" className="py-2 pr-4">
                Place
              </th>
              <th scope="col" className="py-2 pr-4">
                Player
              </th>
              <th scope="col" className="py-2 pr-4">
                Result
              </th>
              <th scope="col" className="py-2 pr-4">
                Status
              </th>
              <th scope="col" className="py-2 pr-4 text-right">
                WPM
              </th>
              <th scope="col" className="py-2 pr-4 text-right">
                Accuracy
              </th>
              <th scope="col" className="py-2 text-right">
                Time
              </th>
            </tr>
          </thead>
          <tbody>
            {participants.map((p) => (
              <tr key={p.seatId} className="border-b border-slate-200">
                <td className="py-2 pr-4 tabular-nums">{p.place}</td>
                <th scope="row" className="py-2 pr-4 font-medium text-slate-900">
                  {p.displayName}
                  {p.seatId === seatId && (
                    <span className="font-normal text-slate-600"> (you)</span>
                  )}
                </th>
                <td className="py-2 pr-4">
                  <Badge tone={RESULT_TONE[p.result]}>{RESULT_LABEL[p.result]}</Badge>
                </td>
                <td className="py-2 pr-4">{STATUS_LABEL[p.status]}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatWpm(p.wpm)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatAccuracy(p.accuracy)}</td>
                <td className="py-2 text-right tabular-nums">{formatDuration(p.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-slate-600">Passage: {room.passage.source}</p>

      <RaceWpmChart
        series={participants.map((p) => ({
          name: p.seatId === seatId ? `${p.displayName} (you)` : p.displayName,
          samples: p.wpmSamples,
        }))}
      />

      <LiveRegion>
        {opponentPresent && opponentRequested && !iRequested && (
          <span className="font-medium text-slate-900">Opponent wants a rematch</span>
        )}
      </LiveRegion>

      {opponentPresent ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!online || iRequested} onClick={onRematch}>
            Rematch
          </Button>
          {iRequested && <p className="text-slate-700">Waiting for your opponent…</p>}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-slate-700">
            Opponent left — share the invite link to race someone new.
          </p>
          <CopyInviteLink code={room.code} />
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        {results.raceId !== null && (
          <Link to={`/races/${results.raceId}`} className={buttonClasses({ variant: 'secondary' })}>
            View saved result
          </Link>
        )}
        <Button variant="ghost" onClick={onLeave}>
          Leave room
        </Button>
      </div>
    </div>
  );
}
