import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../lib/apiClient';
import { shouldRetryQuery } from './queryClient';

describe('shouldRetryQuery', () => {
  it('never retries a 4xx', () => {
    expect(shouldRetryQuery(0, new ApiClientError('UNAUTHORIZED', 'Not logged in', 401))).toBe(
      false,
    );
    expect(shouldRetryQuery(0, new ApiClientError('NOT_FOUND', 'No such race', 404))).toBe(false);
  });

  it('retries network and server errors twice', () => {
    const offline = new ApiClientError('INTERNAL', 'offline', 0);
    const serverError = new ApiClientError('INTERNAL', 'boom', 500);
    expect(shouldRetryQuery(0, offline)).toBe(true);
    expect(shouldRetryQuery(1, serverError)).toBe(true);
    expect(shouldRetryQuery(2, serverError)).toBe(false);
  });

  it('retries unknown errors too', () => {
    expect(shouldRetryQuery(0, new Error('unexpected'))).toBe(true);
  });
});
