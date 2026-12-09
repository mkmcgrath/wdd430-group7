import { useCallback, useState } from 'react';
import { PageHeading } from '../app/PageHeading';
import { ErrorState, Skeleton } from '../components/ui';
import { useCurrentUser } from '../features/auth/useCurrentUser';
import { PASSAGE_BOX_CLASS, PracticeSession, usePracticePassage } from '../features/practice';
import { isApiClientError } from '../lib/apiClient';
import { cx } from '../lib/cx';
import { usePageTitle } from '../lib/usePageTitle';

/** FR-SOLO-1…7: solo practice on a random passage. */
export default function PracticePage() {
  usePageTitle('Practice');
  const passageQuery = usePracticePassage();
  const me = useCurrentUser();
  // Each restart remounts the session with a fresh engine and clock (FR-SOLO-7).
  const [attempt, setAttempt] = useState(0);

  const restart = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  const { data: passage, next } = passageQuery;
  const tryAnother = useCallback(() => {
    if (passage) next(passage.id);
  }, [next, passage]);

  return (
    <section className="flex flex-col gap-6">
      <PageHeading>Solo practice</PageHeading>
      {passageQuery.isPending ? (
        <PracticeSkeleton />
      ) : passageQuery.isError ? (
        <ErrorState
          title={
            isApiClientError(passageQuery.error) && passageQuery.error.status === 404
              ? 'No passages available'
              : "Couldn't load a passage"
          }
          message={passageQuery.error.message}
          onRetry={() => void passageQuery.refetch()}
        />
      ) : (
        <PracticeSession
          key={`${passageQuery.data.id}:${String(attempt)}`}
          passage={passageQuery.data}
          onRestart={restart}
          onTryAnother={tryAnother}
          // Only a confirmed guest sees the prompt; an unknown session shows nothing.
          isGuest={me.data === null}
        />
      )}
    </section>
  );
}

/** FR-SOLO-1: the session's layout, so nothing moves when the passage arrives. */
function PracticeSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <p role="status" className="sr-only">
        Loading a passage…
      </p>
      <div className="flex flex-wrap gap-x-8 gap-y-2">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex flex-col gap-1">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-8 w-20" />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-1">
        <Skeleton className="h-5 w-20" />
        <Skeleton className="h-3 w-full rounded-full" />
      </div>
      <div className={cx('flex flex-col justify-around gap-3', PASSAGE_BOX_CLASS)}>
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-full" />
        <Skeleton className="h-5 w-11/12" />
        <Skeleton className="h-5 w-2/3" />
      </div>
      <div className="flex flex-col gap-1">
        <Skeleton className="h-6 w-36" />
        <Skeleton className="h-12 w-full" />
      </div>
    </div>
  );
}
