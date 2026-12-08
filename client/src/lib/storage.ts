import { NICKNAME_STORAGE_KEY, nameSchema, seatTokenStorageKey } from '@keyclashr/shared';

/**
 * Browser storage for the guest nickname (`localStorage`, FR-HOME-2) and per-room seat tokens
 * (`sessionStorage`, FR-ROOM-1). Storage can throw (private mode, quota, disabled cookies), so
 * every call fails soft: reads return null and writes are skipped.
 */

function read(storage: () => Storage, key: string): string | null {
  try {
    return storage().getItem(key);
  } catch {
    return null;
  }
}

function write(storage: () => Storage, key: string, value: string | null): void {
  try {
    if (value === null) storage().removeItem(key);
    else storage().setItem(key, value);
  } catch {
    // Not fatal: the player just re-enters a nickname or loses seat reclaim on reload.
  }
}

const local = (): Storage => window.localStorage;
const session = (): Storage => window.sessionStorage;

/** The saved guest nickname, or null if none is saved or it is no longer valid (§5.1). */
export function loadNickname(): string | null {
  const saved = read(local, NICKNAME_STORAGE_KEY);
  return saved !== null && nameSchema.safeParse(saved).success ? saved : null;
}

export function saveNickname(nickname: string): void {
  write(local, NICKNAME_STORAGE_KEY, nickname);
}

export function loadSeatToken(code: string): string | null {
  return read(session, seatTokenStorageKey(code));
}

export function saveSeatToken(code: string, token: string): void {
  write(session, seatTokenStorageKey(code), token);
}

export function clearSeatToken(code: string): void {
  write(session, seatTokenStorageKey(code), null);
}
