import { publicUserSchema } from '@keyclashr/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  ApiClientError,
  GENERIC_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  UNEXPECTED_RESPONSE_MESSAGE,
  apiClient,
  isApiClientError,
} from './apiClient';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** The `RequestInit` of the first fetch call. */
const firstInit = (): RequestInit => {
  const call = fetchMock.mock.calls[0];
  if (!call) throw new Error('fetch was not called');
  return call[1] ?? {};
};

/** Runs the request and returns what it rejected with. */
async function rejection(promise: Promise<unknown>): Promise<ApiClientError> {
  const error: unknown = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  if (!isApiClientError(error)) throw new Error('expected an ApiClientError');
  return error;
}

const user = { id: '0b6c1b0e-4a9b-4d47-9a43-6f2b3c1d2e4f', username: 'ada' };
const userSchema = z.object({ id: z.string(), username: z.string() });

describe('apiClient', () => {
  it('GETs /api/v1 + path same-origin and returns the parsed body', async () => {
    fetchMock.mockResolvedValue(jsonResponse(user));

    await expect(apiClient('/auth/me', { schema: userSchema })).resolves.toEqual(user);

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/auth/me', expect.anything());
    const init = firstInit();
    expect(init.method).toBe('GET');
    expect(init.credentials).toBe('same-origin');
    expect(init.body).toBeUndefined();
    expect(init.headers).toEqual({ Accept: 'application/json' });
  });

  it('sends a body as JSON with a JSON content type', async () => {
    fetchMock.mockResolvedValue(jsonResponse(user, 201));
    const body = { usernameOrEmail: 'ada', password: 'correct horse' };

    await apiClient('/auth/login', { method: 'POST', body, schema: userSchema });

    const init = firstInit();
    expect(init.method).toBe('POST');
    expect(init.body).toBe(JSON.stringify(body));
    expect(init.headers).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
  });

  it('works with the shared schemas', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ ...user, createdAt: '2026-12-01T10:00:00.000Z' }));
    const parsed = await apiClient('/auth/me', { schema: publicUserSchema.partial() });
    expect(parsed.username).toBe('ada');
  });

  it('resolves 204 No Content with z.undefined()', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    await expect(
      apiClient('/auth/logout', { method: 'POST', schema: z.undefined() }),
    ).resolves.toBeUndefined();
  });

  it('turns the §13.1 error envelope into an ApiClientError', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        { error: { code: 'CONFLICT', message: 'Username taken', details: { field: 'username' } } },
        409,
      ),
    );

    const error = await rejection(apiClient('/auth/register', { schema: userSchema }));

    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.code).toBe('CONFLICT');
    expect(error.status).toBe(409);
    expect(error.message).toBe('Username taken');
    expect(error.details).toEqual({ field: 'username' });
  });

  it('uses a generic INTERNAL error when the error body is not the envelope', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad gateway</html>', { status: 502 }));

    const error = await rejection(apiClient('/auth/me', { schema: userSchema }));

    expect(error.code).toBe('INTERNAL');
    expect(error.status).toBe(502);
    expect(error.message).toBe(GENERIC_ERROR_MESSAGE);
  });

  it('rejects a success body that does not match the schema', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: 42 }));

    const error = await rejection(apiClient('/auth/me', { schema: userSchema }));

    expect(error.code).toBe('INTERNAL');
    expect(error.status).toBe(200);
    expect(error.message).toBe(UNEXPECTED_RESPONSE_MESSAGE);
  });

  it('reports a network failure with status 0', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await rejection(apiClient('/auth/me', { schema: userSchema }));

    expect(error.code).toBe('INTERNAL');
    expect(error.status).toBe(0);
    expect(error.message).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('passes an abort through untouched so TanStack Query can cancel', async () => {
    const controller = new AbortController();
    controller.abort();
    const abortError = new DOMException('Aborted', 'AbortError');
    fetchMock.mockRejectedValue(abortError);

    await expect(
      apiClient('/auth/me', { schema: userSchema, signal: controller.signal }),
    ).rejects.toBe(abortError);
    expect(firstInit().signal).toBe(controller.signal);
  });
});
