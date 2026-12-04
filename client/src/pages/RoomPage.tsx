import { useParams } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { EmptyState } from '../components/ui/EmptyState';
import { usePageTitle } from '../lib/usePageTitle';

/** Placeholder route. T-A-7 builds the real page (FR-ROOM-*, FR-RACE-*). */
export default function RoomPage() {
  const { code = '' } = useParams();
  const roomCode = code.trim().toUpperCase();
  usePageTitle(`Room ${roomCode}`);

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Room {roomCode}</PageHeading>
      <EmptyState title="Coming soon" description="Live races are still being built." />
    </section>
  );
}
