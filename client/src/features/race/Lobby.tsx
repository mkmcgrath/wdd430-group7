import { SEAT_IDS, type RoomSnapshotOf, type SeatId, type SeatView } from '@keyclashr/shared';
import { Badge, Button, Card } from '../../components/ui';
import { CopyInviteLink } from './CopyInviteLink';
import { findSeat } from './seats';

export type LobbyProps = {
  room: RoomSnapshotOf<'waiting' | 'lobby'>;
  seatId: SeatId;
  /** False while reconnecting: actions are disabled (FR-DC-6). */
  online: boolean;
  onReady: (ready: boolean) => void;
  onLeave: () => void;
};

/** FR-ROOM-4/5/7: room code, invite link, both seats, Ready toggle and Leave. */
export function Lobby({ room, seatId, online, onReady, onLeave }: LobbyProps) {
  const me = findSeat(room, seatId);
  const bothSeated = room.seats.length === SEAT_IDS.length;
  const ready = me?.ready ?? false;

  return (
    <div className="flex flex-col gap-6">
      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-slate-900">Invite a friend</h2>
        <p className="text-slate-700">
          Room code <span className="font-mono text-xl font-bold tracking-widest">{room.code}</span>
        </p>
        <CopyInviteLink code={room.code} />
      </Card>

      <section aria-labelledby="players-heading" className="flex flex-col gap-3">
        <h2 id="players-heading" className="text-lg font-semibold text-slate-900">
          Players
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2">
          {SEAT_IDS.map((id) => (
            <li key={id}>
              <SeatCard seat={findSeat(room, id)} isYou={id === seatId} />
            </li>
          ))}
        </ul>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          aria-pressed={ready}
          disabled={!online || !bothSeated}
          onClick={() => {
            onReady(!ready);
          }}
        >
          {/* A toggle keeps one label; aria-pressed and the seat card carry the state. */}
          {ready && <span aria-hidden="true">✓</span>}
          Ready
        </Button>
        <Button variant="ghost" onClick={onLeave}>
          Leave room
        </Button>
      </div>
      <p className="text-sm text-slate-600">
        {bothSeated
          ? 'The race starts when both players are ready.'
          : 'Ready becomes available when your opponent joins.'}
      </p>
    </div>
  );
}

type SeatCardProps = { seat: SeatView | undefined; isYou: boolean };

function SeatCard({ seat, isYou }: SeatCardProps) {
  if (!seat) {
    return (
      <Card className="flex h-full items-center border-dashed text-slate-600">
        Waiting for opponent…
      </Card>
    );
  }
  const connected = seat.connection === 'connected';
  return (
    <Card className="flex h-full flex-col gap-2">
      <p className="text-lg font-semibold text-slate-900">
        {seat.displayName}
        {isYou && <span className="font-normal text-slate-600"> (you)</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        <Badge tone="neutral">{seat.isGuest ? 'Guest' : 'Registered'}</Badge>
        <Badge tone={seat.ready ? 'success' : 'neutral'}>
          {seat.ready ? 'Ready' : 'Not ready'}
        </Badge>
        <Badge tone={connected ? 'info' : 'warning'}>
          {connected ? 'Connected' : 'Disconnected'}
        </Badge>
      </div>
    </Card>
  );
}
