import { roomCodeSchema } from '@keyclashr/shared';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { Spinner } from '../components/ui';
import { useCurrentUser } from '../features/auth/useCurrentUser';
import { JoinError, NicknamePrompt, RoomView, selectRace, useRaceStore } from '../features/race';
import { loadNickname, saveNickname } from '../lib/storage';
import { usePageTitle } from '../lib/usePageTitle';

/**
 * `/r/:code` (§15.1, FR-ROOM-*). Connects and joins on mount, disconnects on unmount (§15.3),
 * and renders the lobby, countdown, race or results from the server's phase.
 */
export default function RoomPage() {
  const { code = '' } = useParams();
  const parsedCode = roomCodeSchema.safeParse(code);
  const roomCode = parsedCode.data ?? code.trim().toUpperCase();
  usePageTitle(`Room ${roomCode}`);

  const [nickname, setNickname] = useState(loadNickname);
  const race = useRaceStore(selectRace);
  const joinRoom = useRaceStore((s) => s.joinRoom);
  const releaseRoom = useRaceStore((s) => s.releaseRoom);

  // Logged-in users race as their username; the server ignores any nickname we send (§5.1).
  const { data: user, isPending: checkingSession } = useCurrentUser();

  // Already seated here (e.g. just created the room from Home): no nickname needed.
  const seatedHere = race.status === 'inRoom' && race.code === roomCode;
  const mayNeedNickname = nickname === null && !seatedHere;
  // Don't flash the guest prompt at a logged-in user while /auth/me is in flight.
  const waitingForSession = mayNeedNickname && checkingSession;
  // If the session check fails, fall back to treating the visitor as a guest (FR-ROOM-2).
  const needsNickname = mayNeedNickname && !checkingSession && !user;
  const canJoin = parsedCode.success && !waitingForSession && !needsNickname;

  useEffect(() => {
    if (!canJoin) return;
    joinRoom(roomCode, nickname ?? undefined);
    return releaseRoom;
  }, [canJoin, roomCode, nickname, joinRoom, releaseRoom]);

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Room {roomCode}</PageHeading>
      {!parsedCode.success ? (
        // A code that can't exist (FR-HOME-3 format): same message as an unknown room.
        <JoinError error="ROOM_NOT_FOUND" onRetry={() => undefined} />
      ) : waitingForSession ? (
        <div className="flex min-h-64 items-center justify-center">
          <Spinner label="Checking your session" />
        </div>
      ) : needsNickname ? (
        <NicknamePrompt
          onSubmit={(chosen) => {
            saveNickname(chosen);
            setNickname(chosen);
          }}
        />
      ) : (
        <RoomView
          code={roomCode}
          onRetry={() => {
            joinRoom(roomCode, nickname ?? undefined);
          }}
        />
      )}
    </section>
  );
}
