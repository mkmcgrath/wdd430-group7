import { apiErrorSchema, type ErrorCode } from '@keyclashr/shared';
import type { z } from 'zod';

export const API_BASE = '/api/v1';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type ApiClientOptions<TResponse> = {
  method?: HttpMethod;
  /** Sent as JSON. Leave out for requests without a body. */
  body?: unknown;
  /** Parses the success body. For `204 No Content` responses pass `z.undefined()`. */
  schema: z.ZodType<TResponse>;
  signal?: AbortSignal;
};

/** Message shown when the request never reached the server (offline, DNS, CORS, …). */
export const NETWORK_ERROR_MESSAGE = "Can't reach the server. Check your connection and try again.";
export const UNEXPECTED_RESPONSE_MESSAGE = 'The server sent an unexpected response.';
export const GENERIC_ERROR_MESSAGE = 'Something went wrong on the server. Please try again.';

/**
 * Thrown by `apiClient` for every failed request. `code` is a shared `ErrorCode` (§13.1).
 * `status` is the HTTP status, or 0 when the request never got a response.
 */
export class ApiClientError extends Error {
  override readonly name = 'ApiClientError';

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    readonly details?: Readonly<Record<string, string>>,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

export const isApiClientError = (error: unknown): error is ApiClientError =>
  error instanceof ApiClientError;

/**
 * The one typed fetch wrapper for the REST API (§15.2). Resolves with the body parsed by
 * `schema`, or rejects with an `ApiClientError`.
 *
 * @example
 *   const user = await apiClient('/auth/me', { schema: publicUserSchema });
 */
export async function apiClient<TResponse>(
  path: string,
  { method = 'GET', body, schema, signal }: ApiClientOptions<TResponse>,
): Promise<TResponse> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const init: RequestInit = { method, headers, credentials: 'same-origin' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  if (signal) init.signal = signal;

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch (cause) {
    // A cancelled query is not an error to show; let TanStack Query see the AbortError.
    if (signal?.aborted) throw cause;
    throw new ApiClientError('INTERNAL', NETWORK_ERROR_MESSAGE, 0, undefined, { cause });
  }

  const payload = await readJson(response);
  if (!response.ok) throw toApiClientError(response.status, payload);

  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    throw new ApiClientError('INTERNAL', UNEXPECTED_RESPONSE_MESSAGE, response.status, undefined, {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

/** The body as JSON, or `undefined` when it is empty or not JSON (e.g. a proxy's HTML page). */
async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === '') return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    return undefined;
  }
}

function toApiClientError(status: number, payload: unknown): ApiClientError {
  const parsed = apiErrorSchema.safeParse(payload);
  if (!parsed.success) return new ApiClientError('INTERNAL', GENERIC_ERROR_MESSAGE, status);
  const { code, message, details } = parsed.data.error;
  return new ApiClientError(code, message, status, details);
}
