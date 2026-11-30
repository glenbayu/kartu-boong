import { describe, expect, it } from 'vitest';
import { OFFLINE_KICK_AFTER_MS } from '../shared/constants.js';
import {
  isOfflineKickEligible,
  offlineKickRemainingMs,
} from '../shared/playerPresence.js';

describe('Batas kick pemain offline', () => {
  it('belum bisa di-kick sebelum genap 1 menit', () => {
    const disconnectedAt = 10_000;
    expect(isOfflineKickEligible(false, disconnectedAt, disconnectedAt)).toBe(false);
    expect(
      isOfflineKickEligible(
        false,
        disconnectedAt,
        disconnectedAt + OFFLINE_KICK_AFTER_MS - 1
      )
    ).toBe(false);
    expect(
      offlineKickRemainingMs(
        disconnectedAt,
        disconnectedAt + OFFLINE_KICK_AFTER_MS - 1
      )
    ).toBe(1);
  });

  it('bisa di-kick setelah genap 1 menit offline', () => {
    const disconnectedAt = 10_000;
    expect(
      isOfflineKickEligible(
        false,
        disconnectedAt,
        disconnectedAt + OFFLINE_KICK_AFTER_MS
      )
    ).toBe(true);
    expect(
      offlineKickRemainingMs(
        disconnectedAt,
        disconnectedAt + OFFLINE_KICK_AFTER_MS + 5000
      )
    ).toBe(0);
  });

  it('tidak bisa di-kick selama masih online atau belum punya waktu disconnect', () => {
    expect(isOfflineKickEligible(true, 0, OFFLINE_KICK_AFTER_MS * 2)).toBe(false);
    expect(isOfflineKickEligible(false, null, OFFLINE_KICK_AFTER_MS * 2)).toBe(false);
  });
});
