import { raceDetailDtoSchema, type RaceDetailDTO } from '@keyclashr/shared';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

export function fetchSavedRace(id: string, signal?: AbortSignal): Promise<RaceDetailDTO> {
  return apiClient(`/races/${encodeURIComponent(id)}`, {
    schema: raceDetailDtoSchema,
    signal,
  });
}

export function useSavedRace(id: string) {
  return useQuery({
    queryKey: queryKeys.race(id),
    queryFn: ({ signal }) => fetchSavedRace(id, signal),
    enabled: id.length > 0,
  });
}
