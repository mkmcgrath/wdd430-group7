import type { ErrorCode } from '@keyclashr/shared';
import { Link } from 'react-router';
import { Button, buttonClasses } from '../../components/ui';

/** FR-ROOM-3 messages. Anything else gets a generic message and a retry. */
const JOIN_ERROR_MESSAGES: Partial<Record<ErrorCode, string>> = {
  ROOM_NOT_FOUND: "This room doesn't exist or has expired",
  ROOM_FULL: 'This race already has two players',
  RACE_IN_PROGRESS: 'A race is in progress in this room',
  ALREADY_IN_ROOM: "You're already in this room in another tab",
};

export const joinErrorMessage = (code: ErrorCode): string =>
  JOIN_ERROR_MESSAGES[code] ?? "We couldn't join this room. Please try again.";

export type JoinErrorProps = {
  error: ErrorCode;
  /** Shown only for errors that a retry might fix (not the four FR-ROOM-3 cases). */
  onRetry: () => void;
};

/** FR-ROOM-3: a dedicated screen with the reason and a Back home link. */
export function JoinError({ error, onRetry }: JoinErrorProps) {
  const known = error in JOIN_ERROR_MESSAGES;
  return (
    <div
      role="alert"
      className="flex flex-col items-center gap-4 rounded-lg border border-slate-200 bg-slate-50 p-8 text-center"
    >
      <h2 className="text-lg font-semibold text-slate-900">Can't join this race</h2>
      <p className="max-w-prose text-slate-800">{joinErrorMessage(error)}</p>
      <div className="flex flex-wrap justify-center gap-3">
        {!known && (
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        )}
        <Link to="/" className={buttonClasses()}>
          Back home
        </Link>
      </div>
    </div>
  );
}
