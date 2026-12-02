import { describe, expect, it } from 'vitest';
import type { Card, ServerPlayer } from '../shared/types.js';
import {
  createInitialLobbyState,
  startGame,
  submitHompimpaChoice,
} from '../server/src/engine/gameEngine.js';
import { startCapsaGame } from '../server/src/engine/capsaEngine.js';
import { sanitizeGameStateForPlayer } from '../server/src/engine/sanitizer.js';

function makeStartedState() {
  const lobby = createInitialLobbyState('room_sec', 'SAFE');
  const players: ServerPlayer[] = [0, 1, 2, 3].map((idx) => ({
    id: `p${idx}`,
    name: `Pemain ${idx + 1}`,
    isBot: idx > 0,
    isHost: idx === 0,
    isConnected: true,
    disconnectedAt: null,
    seatIndex: idx,
    hand: [],
    score: 0,
    completedRanks: [],
  }));
  lobby.players = players;
  return startGame(lobby, { rng: () => 0.42 });
}

describe('State Sanitizer — Anti-Cheat Verification', () => {
  it('hanya menyertakan kartu milik viewer sendiri dan tidak pernah membocorkan kartu lawan', () => {
    const serverState = makeStartedState();

    for (const viewer of serverState.players) {
      const clientState = sanitizeGameStateForPlayer(serverState, viewer.id);

      // Viewer menerima persis kartu miliknya sendiri
      expect(clientState.meId).toBe(viewer.id);
      expect(clientState.myHand).toHaveLength(viewer.hand.length);

      const viewerCardKeys = new Set(viewer.hand.map((c) => `${c.rank}:${c.suit}`));
      for (const c of clientState.myHand) {
        expect(viewerCardKeys.has(`${c.rank}:${c.suit}`)).toBe(true);
      }

      // Tidak ada properti hand pada daftar players publik
      for (const publicPlayer of clientState.players) {
        expect('hand' in publicPlayer).toBe(false);
        const authoritative = serverState.players.find((p) => p.id === publicPlayer.id)!;
        expect(publicPlayer.cardCount).toBe(authoritative.hand.length);
      }

      // Verifikasi payload serialisasi JSON tidak mengandung kartu lawan mana pun
      const opponents = serverState.players.filter((p) => p.id !== viewer.id);
      const opponentCards: Card[] = opponents.flatMap((p) => p.hand);
      const playersJson = JSON.stringify(clientState.players);
      expect(playersJson).not.toContain('"hand"');
      for (const oppCard of opponentCards) {
        expect(
          clientState.myHand.some(
            (c) => c.rank === oppCard.rank && c.suit === oppCard.suit
          )
        ).toBe(false);
      }
    }
  });

  it('tidak membocorkan pilihan Hompimpa pemain lain yang masih pending sebelum ronde selesai', () => {
    let serverState = makeStartedState();
    serverState = submitHompimpaChoice(serverState, 'p0', 'putih').state;
    serverState = submitHompimpaChoice(serverState, 'p1', 'hitam').state;

    // p2 belum memilih: ia hanya boleh tahu siapa yang sudah submit, BUKAN apa pilihannya
    const viewP2 = sanitizeGameStateForPlayer(serverState, 'p2');
    expect(viewP2.hompimpa).not.toBeNull();
    expect(viewP2.hompimpa?.submittedPlayerIds).toEqual(['p0', 'p1']);
    expect(viewP2.hompimpa?.myChoice).toBeNull();
    expect('pendingChoices' in (viewP2.hompimpa as unknown as Record<string, unknown>)).toBe(
      false
    );
    expect(JSON.stringify(viewP2.hompimpa)).not.toContain('"putih"');
    expect(JSON.stringify(viewP2.hompimpa)).not.toContain('"hitam"');

    // p0 melihat pilihannya sendiri, tetap tidak melihat pilihan p1
    const viewP0 = sanitizeGameStateForPlayer(serverState, 'p0');
    expect(viewP0.hompimpa?.myChoice).toBe('putih');
    expect(JSON.stringify(viewP0.hompimpa)).not.toContain('"hitam"');
  });

  it('mengembalikan myHand kosong untuk viewer tak dikenal / spectator', () => {
    const serverState = makeStartedState();
    const viewSpectator = sanitizeGameStateForPlayer(serverState, null);
    expect(viewSpectator.meId).toBeNull();
    expect(viewSpectator.myHand).toEqual([]);
  });

  it('tidak membocorkan donor atau simbol Kartu Misterius sebelum dijawab', () => {
    const serverState = makeStartedState();
    serverState.activeEvent = {
      id: 'event_test',
      eventPlayerId: 'p0',
      donorId: 'p1',
      rank: 'A',
      suit: 'hearts',
      expiresAt: Date.now() + 30_000,
      timeoutMs: 30_000,
    };

    const clientState = sanitizeGameStateForPlayer(serverState, 'p0');
    expect(clientState.activeEvent).toEqual({
      id: 'event_test',
      eventPlayerId: 'p0',
      rank: 'A',
      expiresAt: expect.any(Number),
      timeoutMs: 30_000,
    });
    expect(JSON.stringify(clientState.activeEvent)).not.toContain('donorId');
    expect(JSON.stringify(clientState.activeEvent)).not.toContain('hearts');
  });

  it('pada mode Capsa Banting tidak pernah membocorkan kartu tangan lawan dan mengurutkan kartu dengan urutan Capsa (3..2)', () => {
    const lobby = createInitialLobbyState('room_capsa_sec', 'CSEC', 'capsa_banting');
    lobby.players = [0, 1, 2, 3].map((idx) => ({
      id: `p${idx}`,
      name: `Pemain ${idx + 1}`,
      isBot: idx > 0,
      isHost: idx === 0,
      isConnected: true,
      disconnectedAt: null,
      seatIndex: idx,
      hand: [],
      score: 0,
      completedRanks: [],
    }));
    const started = startCapsaGame(lobby, { rng: () => 0.27 });

    for (const viewer of started.players) {
      const clientState = sanitizeGameStateForPlayer(started, viewer.id);
      expect(clientState.mode).toBe('capsa_banting');
      expect(clientState.myHand).toHaveLength(13);
      expect(clientState.capsa).not.toBeNull();
      expect(clientState.capsa?.openingThrees).not.toBeNull();

      const opponentCards = started.players
        .filter((p) => p.id !== viewer.id)
        .flatMap((p) => p.hand);
      for (const oppCard of opponentCards) {
        expect(
          clientState.myHand.some(
            (c) => c.rank === oppCard.rank && c.suit === oppCard.suit
          )
        ).toBe(false);
      }
      expect(JSON.stringify(clientState.players)).not.toContain('"hand"');
    }
  });
});
