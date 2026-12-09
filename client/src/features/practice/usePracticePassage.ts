import { passageDtoSchema, type PassageDTO } from '@keyclashr/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { apiClient } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

export function fetchRandomPassage(
  exclude: string | null,
  signal?: AbortSignal,
): Promise<PassageDTO> {
  const query = exclude === null ? '' : `?${new URLSearchParams({ exclude }).toString()}`;
  return apiClient(`/passages/random${query}`, { schema: passageDtoSchema, signal });
}

/**
 * The passage to practise (FR-SOLO-1). `next` loads a different one, excluding the passage
 * just typed (FR-SOLO-4).
 */
export function usePracticePassage() {
  const [request, setRequest] = useState<{ round: number; exclude: string | null }>({
    round: 0,
    exclude: null,
  });

  const query = useQuery({
    queryKey: queryKeys.practicePassage(request.round, request.exclude),
    queryFn: ({ signal }) => fetchRandomPassage(request.exclude, signal),
    // A random passage must not change under the player: never refetch it in the background,
    // and drop it once the page is left so the next visit gets a fresh one.
    staleTime: Infinity,
    gcTime: 0,
  });

  const next = useCallback((currentId: string) => {
    setRequest((previous) => ({ round: previous.round + 1, exclude: currentId }));
  }, []);

  return { ...query, next };
}
