import { NICKNAME_STORAGE_KEY, seatTokenStorageKey } from '@keyclashr/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearSeatToken,
  loadNickname,
  loadSeatToken,
  saveNickname,
  saveSeatToken,
} from './storage';

describe('storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('round-trips the nickname in localStorage (FR-HOME-2)', () => {
    expect(loadNickname()).toBeNull();
    saveNickname('speedy_kim');
    expect(localStorage.getItem(NICKNAME_STORAGE_KEY)).toBe('speedy_kim');
    expect(loadNickname()).toBe('speedy_kim');
  });

  it('ignores a saved nickname that is no longer valid (§5.1)', () => {
    localStorage.setItem(NICKNAME_STORAGE_KEY, 'no spaces allowed');
    expect(loadNickname()).toBeNull();
  });

  it('keeps seat tokens per room in sessionStorage (FR-ROOM-1)', () => {
    saveSeatToken('ABCD23', 'tok');
    expect(sessionStorage.getItem(seatTokenStorageKey('ABCD23'))).toBe('tok');
    expect(loadSeatToken('ABCD23')).toBe('tok');
    expect(loadSeatToken('ZZZZ22')).toBeNull();
    clearSeatToken('ABCD23');
    expect(loadSeatToken('ABCD23')).toBeNull();
  });

  it('fails soft when storage throws (private mode, quota)', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(loadNickname()).toBeNull();
    expect(loadSeatToken('ABCD23')).toBeNull();
    expect(() => {
      saveNickname('kim');
      saveSeatToken('ABCD23', 'tok');
    }).not.toThrow();
  });
});
