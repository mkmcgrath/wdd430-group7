import { QueryClient } from '@tanstack/react-query';
import { isApiClientError } from '../lib/apiClient';

const MAX_QUERY_RETRIES = 2;

/** Retry network and 5xx failures; a 4xx won't change on retry (e.g. 401 just means "guest"). */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (isApiClientError(error) && error.status >= 400 && error.status < 500) return false;
  return failureCount < MAX_QUERY_RETRIES;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: shouldRetryQuery,
      },
      mutations: { retry: false },
    },
  });
}
