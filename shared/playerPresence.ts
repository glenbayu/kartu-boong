import { OFFLINE_KICK_AFTER_MS } from './constants.js';

export function offlineKickRemainingMs(
  disconnectedAt: number | null,
  now = Date.now()
): number {
  if (disconnectedAt === null) return OFFLINE_KICK_AFTER_MS;
  return Math.max(0, OFFLINE_KICK_AFTER_MS - (now - disconnectedAt));
}

export function isOfflineKickEligible(
  isConnected: boolean,
  disconnectedAt: number | null,
  now = Date.now()
): boolean {
  return (
    !isConnected &&
    disconnectedAt !== null &&
    offlineKickRemainingMs(disconnectedAt, now) === 0
  );
}
