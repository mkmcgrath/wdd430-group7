
import { useQuery } from '@tanstack/react-query';
import { publicUserSchema, type PublicUser } from '@keyclashr/shared';
import { apiClient, isApiClientError } from '../../lib/apiClient';
import { queryKeys } from '../../lib/queryKeys';

async function fetchCurrentUser(): Promise<PublicUser | null> {
  try {
    return await apiClient('/auth/me', {
      schema: publicUserSchema,
    });
  } catch (error) {
    // A 401 simply means the visitor is a guest.
    if (isApiClientError(error) && error.status === 401) {
      return null;
    }

    throw error;
  }
}

export function useCurrentUser() {
  return useQuery({
    queryKey: queryKeys.me,
    queryFn: fetchCurrentUser,
  });
}
