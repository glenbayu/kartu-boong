import { useEffect, useState } from 'react';
import type { PublicPlayer } from '@shared/types';
import { offlineKickRemainingMs } from '@shared/playerPresence';

export function useOfflineKickClock(players: readonly PublicPlayer[]): number {
  const hasOfflinePlayers = players.some(
    (player) => !player.isBot && !player.isConnected && player.disconnectedAt !== null
  );
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!hasOfflinePlayers) return;

    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasOfflinePlayers]);

  return now;
}

export function offlineKickSecondsRemaining(
  disconnectedAt: number | null,
  now: number
): number {
  return Math.ceil(offlineKickRemainingMs(disconnectedAt, now) / 1000);
}

export function formatOfflineKickCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, '0')}`;
}
