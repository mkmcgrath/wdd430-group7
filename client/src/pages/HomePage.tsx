import { nameSchema, roomCodeSchema, type ErrorCode } from '@keyclashr/shared';
import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { PageHeading } from '../app/PageHeading';
import { Button, buttonClasses, Card, Spinner, TextField } from '../components/ui';
import { useCurrentUser } from '../features/auth/useCurrentUser';
import { loadNickname, saveNickname } from '../lib/storage';
import { usePageTitle } from '../lib/usePageTitle';

/** After this long, mention that the free-tier server may be waking up (NFR-PERF-6). */
export const SLOW_CREATE_HINT_MS = 5000;

const NICKNAME_HINT = '3–20 letters, numbers or underscores.';
const NEEDS_NICKNAME = 'Pick a nickname to create or join a race.';

const CREATE_ERROR_MESSAGES: Partial<Record<ErrorCode, string>> = {
  RATE_LIMITED: "You've created a lot of races. Wait a minute and try again.",
  SERVER_BUSY: 'The server is full right now. Try again in a minute.',
  ALREADY_IN_ROOM: "You're already in a race in another tab. Leave it first, then try again.",
};

/** FR-HOME-4: what to say when `room:create` fails. */
export function createErrorMessage(code: ErrorCode): string {
  return (
    CREATE_ERROR_MESSAGES[code] ?? "Couldn't create a race. Check your connection and try again."
  );
}

type CreateState =
  { status: 'idle' } | { status: 'creating' } | { status: 'failed'; message: string };

/**
 * `/` (FR-HOME-*). In the main bundle, not lazy (§15.1), so the socket client and race store
 * are imported only when Create is pressed (NFR-PERF-3).
 */
export default function HomePage() {
  usePageTitle();
  const navigate = useNavigate();

  // While /auth/me is loading, treat the visitor as a guest: most visitors are.
  const { data: user } = useCurrentUser();
  const isGuest = !user;

  const [nickname, setNickname] = useState(() => loadNickname() ?? '');
  const [nicknameTouched, setNicknameTouched] = useState(false);
  const parsedNickname = nameSchema.safeParse(nickname.trim());
  const canRace = !isGuest || parsedNickname.success;
  const nicknameError =
    isGuest && nicknameTouched && !parsedNickname.success
      ? (parsedNickname.error.issues[0]?.message ?? 'Enter a valid nickname')
      : undefined;
  const needsNicknameId = useId();

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const codeRef = useRef<HTMLInputElement>(null);

  const [create, setCreate] = useState<CreateState>({ status: 'idle' });
  const creating = create.status === 'creating';
  const slowCreate = useSlowFlag(creating);

  // A create that finishes after the user has left Home must not keep a seat (FR-ROOM-7).
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** The nickname to send, saved for next time. Undefined for logged-in users (§5.1). */
  function chosenNickname(): string | undefined {
    if (!isGuest || !parsedNickname.success) return undefined;
    saveNickname(parsedNickname.data);
    return parsedNickname.data;
  }

  async function handleCreate() {
    if (!canRace || creating) return;
    const name = chosenNickname();
    setCreate({ status: 'creating' });
    try {
      const { raceStore } = await import('../features/race/raceStore');
      const result = await raceStore.getState().createRoom(name);
      if (!mounted.current) {
        if (result.ok) raceStore.getState().leaveRoom();
        else raceStore.getState().releaseRoom();
        return;
      }
      if (result.ok) {
        // The room page sees we're already seated and doesn't join again.
        void navigate(`/r/${result.data.room.code}`);
        return;
      }
      raceStore.getState().releaseRoom();
      setCreate({ status: 'failed', message: createErrorMessage(result.error.code) });
    } catch {
      // The race chunk failed to load (e.g. offline, or a deploy replaced it).
      if (mounted.current) setCreate({ status: 'failed', message: createErrorMessage('INTERNAL') });
    }
  }

  function handleJoin(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canRace) return;
    const parsed = roomCodeSchema.safeParse(code);
    if (!parsed.success) {
      setCodeError(parsed.error.issues[0]?.message ?? 'Enter a valid room code');
      // NFR-A11Y-9: focus the invalid field on submit failure.
      codeRef.current?.focus();
      return;
    }
    chosenNickname();
    // FR-HOME-5: the room page performs the actual join.
    void navigate(`/r/${parsed.data}`);
  }

  // Explains the disabled buttons; the field's own error message takes over once shown.
  const showNeedsNickname = !canRace && !nicknameError;
  const raceDisabledHint = showNeedsNickname ? needsNicknameId : undefined;

  return (
    <section className="flex flex-col gap-8">
      <div className="flex flex-col gap-3">
        <PageHeading className="text-4xl">KeyClashr</PageHeading>
        <p className="max-w-prose text-lg text-slate-700">
          Real-time 1v1 typing races. Send a friend a link, race the same passage, and see who types
          faster.
        </p>
      </div>

      <div className="flex max-w-md flex-col gap-2">
        {isGuest ? (
          <TextField
            label="Nickname"
            hint={NICKNAME_HINT}
            error={nicknameError}
            value={nickname}
            autoComplete="nickname"
            maxLength={20}
            onChange={(event) => {
              setNickname(event.currentTarget.value);
            }}
            onBlur={() => {
              setNicknameTouched(true);
            }}
          />
        ) : (
          <p className="text-slate-700">
            Racing as <span className="font-semibold text-slate-900">{user.username}</span>
          </p>
        )}
        {showNeedsNickname && (
          <p id={needsNicknameId} className="text-sm text-slate-600">
            {NEEDS_NICKNAME}
          </p>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-slate-900">Create a race</h2>
          <p className="text-slate-700">Get a room and an invite link to send to a friend.</p>
          <div className="mt-auto flex flex-col gap-3">
            <Button
              disabled={!canRace || creating}
              aria-describedby={raceDisabledHint}
              onClick={() => {
                void handleCreate();
              }}
            >
              {creating ? 'Creating race…' : 'Create a race'}
            </Button>
            {creating && (
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <Spinner label="Creating race" className="shrink-0" />
                {slowCreate && (
                  <span>The server may be waking up. This can take up to a minute.</span>
                )}
              </div>
            )}
            {create.status === 'failed' && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {create.message}
              </p>
            )}
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-slate-900">Join a race</h2>
          <form noValidate onSubmit={handleJoin} className="flex flex-col gap-3">
            <TextField
              ref={codeRef}
              label="Room code"
              hint="The 6 characters in your invite link."
              error={codeError}
              value={code}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              onChange={(event) => {
                setCode(event.currentTarget.value);
                setCodeError(undefined);
              }}
            />
            <Button type="submit" disabled={!canRace} aria-describedby={raceDisabledHint}>
              Join race
            </Button>
          </form>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-slate-900">Practice solo</h2>
          <p className="text-slate-700">Type a passage on your own. No nickname needed.</p>
          <Link
            to="/practice"
            className={buttonClasses({ variant: 'secondary', className: 'mt-auto' })}
          >
            Practice solo
          </Link>
        </Card>
      </div>
    </section>
  );
}

/** True once `active` has been true for SLOW_CREATE_HINT_MS. */
function useSlowFlag(active: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const id = setTimeout(() => {
      setSlow(true);
    }, SLOW_CREATE_HINT_MS);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [active]);
  return slow;
}
