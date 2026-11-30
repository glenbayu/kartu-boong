import { describe, expect, it } from 'vitest';
import { MAX_GUESS_LOG_ENTRIES, RANKS, SUITS, TOTAL_CARDS, TOTAL_SETS } from '../shared/constants.js';
import type { Card, Rank, ServerGameState, ServerPlayer } from '../shared/types.js';
import { createStandardDeck } from '../server/src/engine/deck.js';
import {
  applyGuess,
  createInitialLobbyState,
  GameRuleError,
  startGame,
  submitHompimpaChoice,
  validateGuess,
} from '../server/src/engine/gameEngine.js';

function makePlayers(count: number): ServerPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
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
}

function makeLobby(playerCount: number): ServerGameState {
  const state = createInitialLobbyState('room_1', 'TEST');
  state.players = makePlayers(playerCount);
  return state;
}

function card(rank: Rank, suit: Card['suit']): Card {
  return { rank, suit };
}

function makePlayingState(
  hands: Card[][],
  options?: {
    currentTurnIdx?: number;
    scores?: number[];
    completedRanks?: Rank[][];
  }
): ServerGameState {
  const state = makeLobby(hands.length);
  const completedSets: ServerGameState['completedSets'] = [];

  state.players.forEach((p, idx) => {
    p.hand = hands[idx].map((c) => ({ ...c }));
    p.score = options?.scores?.[idx] ?? 0;
    p.completedRanks = [...(options?.completedRanks?.[idx] ?? [])];
    for (const rank of p.completedRanks) {
      completedSets.push({ rank, ownerId: p.id, completedAt: 1000 });
    }
  });

  state.phase = 'playing';
  state.completedSets = completedSets;
  state.currentTurnPlayerId = state.players[options?.currentTurnIdx ?? 0].id;
  state.turnNumber = 1;
  return state;
}

/**
 * Deterministic deck ordered by suit-first so round-robin dealing across 4..7
 * players never creates accidental deal-time quartets.
 */
function makeNoQuartetDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

describe('Game Engine — Pembagian 52 Kartu', () => {
  it.each([
    { count: 3, expected: [18, 17, 17] },
    { count: 4, expected: [13, 13, 13, 13] },
    { count: 5, expected: [11, 11, 10, 10, 10] },
    { count: 6, expected: [9, 9, 9, 9, 8, 8] },
    { count: 7, expected: [8, 8, 8, 7, 7, 7, 7] },
  ])(
    'membagi habis 52 kartu unik secara merata untuk $count pemain (selisih maks 1)',
    ({ count, expected }) => {
      const lobby = makeLobby(count);
      const started = startGame(lobby, { deck: makeNoQuartetDeck() });

      expect(started.phase).toBe('hompimpa');
      const handSizes = started.players.map(
        (p) => p.hand.length + p.completedRanks.length * 4
      );
      expect(handSizes).toEqual(expected);

      const maxDiff = Math.max(...handSizes) - Math.min(...handSizes);
      expect(maxDiff).toBeLessThanOrEqual(1);

      const allCards = started.players.flatMap((p) => p.hand);
      expect(allCards.length + started.completedSets.length * 4).toBe(TOTAL_CARDS);

      const uniqueKeys = new Set(allCards.map((c) => `${c.rank}:${c.suit}`));
      expect(uniqueKeys.size).toBe(allCards.length);
    }
  );

  it('menerima minimal 3 pemain dan menolak kurang dari 3 atau lebih dari 7', () => {
    expect(startGame(makeLobby(3)).phase).toBe('hompimpa');
    expect(() => startGame(makeLobby(2))).toThrow(GameRuleError);
    expect(() => startGame(makeLobby(8))).toThrow(GameRuleError);
  });

  it('langsung menghitung kwartet (+1 poin) jika pemain mendapat 4 simbol lengkap saat pembagian', () => {
    // Construct a 52-card deck where indices 0, 4, 8, 12 all belong to Player 0 and form rank 'A'
    const allCards = createStandardDeck();
    const aces = allCards.filter((c) => c.rank === 'A');
    const rest = allCards.filter((c) => c.rank !== 'A');

    const riggedDeck: Card[] = new Array(TOTAL_CARDS);
    const p0Indices = [0, 4, 8, 12];
    p0Indices.forEach((slot, i) => {
      riggedDeck[slot] = aces[i];
    });
    let restIdx = 0;
    for (let i = 0; i < TOTAL_CARDS; i++) {
      if (!riggedDeck[i]) {
        riggedDeck[i] = rest[restIdx++];
      }
    }

    const started = startGame(makeLobby(4), { deck: riggedDeck });
    const p0 = started.players[0];

    expect(p0.score).toBe(1);
    expect(p0.completedRanks).toContain('A');
    expect(p0.hand.some((c) => c.rank === 'A')).toBe(false);
    expect(p0.hand.length).toBe(9);
    expect(started.completedSets).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ rank: 'A', ownerId: 'p0', duringDeal: true }),
      ])
    );
    expect(started.actionLog.some((e) => e.type === 'deal_quartet')).toBe(true);
  });
});

describe('Game Engine — Fase Hompimpa & Suit', () => {
  it('mengeliminasi minoritas, mengulang saat seri, lalu masuk Suit saat tersisa 2 pemain', () => {
    let state = startGame(makeLobby(5), { deck: makeNoQuartetDeck() });
    expect(state.phase).toBe('hompimpa');
    expect(state.hompimpa?.mode).toBe('hompimpa');
    expect(state.hompimpa?.contenders).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);

    // Ronde 1: Semua pilih Putih -> Seri, ulangi
    for (const id of ['p0', 'p1', 'p2', 'p3', 'p4']) {
      state = submitHompimpaChoice(state, id, 'putih').state;
    }
    expect(state.phase).toBe('hompimpa');
    expect(state.hompimpa?.lastRound?.outcome).toBe('tie');
    expect(state.hompimpa?.contenders).toHaveLength(5);
    expect(state.hompimpa?.roundNumber).toBe(2);

    // Ronde 2: 3 Putih (p0,p1,p2) vs 2 Hitam (p3,p4) -> minoritas Hitam tereliminasi
    state = submitHompimpaChoice(state, 'p0', 'putih').state;
    state = submitHompimpaChoice(state, 'p1', 'putih').state;
    state = submitHompimpaChoice(state, 'p2', 'putih').state;
    state = submitHompimpaChoice(state, 'p3', 'hitam').state;
    const round2 = submitHompimpaChoice(state, 'p4', 'hitam');
    state = round2.state;

    expect(round2.roundResolved).toBe(true);
    expect(round2.roundRecord?.outcome).toBe('eliminated');
    expect(round2.roundRecord?.eliminatedIds).toEqual(['p3', 'p4']);
    expect(state.hompimpa?.contenders).toEqual(['p0', 'p1', 'p2']);
    expect(state.hompimpa?.mode).toBe('hompimpa');

    // Ronde 3: 2 Hitam (p0,p2) vs 1 Putih (p1) -> p1 tereliminasi -> tersisa 2 -> mode Suit
    state = submitHompimpaChoice(state, 'p0', 'hitam').state;
    state = submitHompimpaChoice(state, 'p1', 'putih').state;
    state = submitHompimpaChoice(state, 'p2', 'hitam').state;

    expect(state.hompimpa?.contenders).toEqual(['p0', 'p2']);
    expect(state.hompimpa?.mode).toBe('suit');
    expect(state.phase).toBe('hompimpa');

    // Ronde 4 (Suit): Seri Batu vs Batu -> ulangi Suit
    state = submitHompimpaChoice(state, 'p0', 'batu').state;
    state = submitHompimpaChoice(state, 'p2', 'batu').state;
    expect(state.phase).toBe('hompimpa');
    expect(state.hompimpa?.lastRound?.outcome).toBe('tie');
    expect(state.hompimpa?.mode).toBe('suit');

    // Ronde 5 (Suit): p2 (Kertas) kalahkan p0 (Batu) -> p2 jadi pemain pertama
    state = submitHompimpaChoice(state, 'p0', 'batu').state;
    const finalSuit = submitHompimpaChoice(state, 'p2', 'kertas');
    state = finalSuit.state;

    expect(finalSuit.roundRecord?.outcome).toBe('winner');
    expect(finalSuit.roundRecord?.winnerId).toBe('p2');
    expect(state.phase).toBe('playing');
    expect(state.currentTurnPlayerId).toBe('p2');
  });

  it('mengulang Hompimpa saat jumlah Putih dan Hitam seimbang (2 vs 2)', () => {
    let state = startGame(makeLobby(4), { deck: makeNoQuartetDeck() });
    state = submitHompimpaChoice(state, 'p0', 'putih').state;
    state = submitHompimpaChoice(state, 'p1', 'putih').state;
    state = submitHompimpaChoice(state, 'p2', 'hitam').state;
    state = submitHompimpaChoice(state, 'p3', 'hitam').state;

    expect(state.hompimpa?.lastRound?.outcome).toBe('tie');
    expect(state.hompimpa?.contenders).toHaveLength(4);
  });

  it('menolak pilihan Hompimpa/Suit ilegal dan pilihan ganda', () => {
    let state = startGame(makeLobby(4), { deck: makeNoQuartetDeck() });
    expect(() => submitHompimpaChoice(state, 'p0', 'batu')).toThrow(GameRuleError);

    state = submitHompimpaChoice(state, 'p0', 'putih').state;
    expect(() => submitHompimpaChoice(state, 'p0', 'hitam')).toThrow(GameRuleError);
  });

  it('melewati pemenang Hompimpa jika kartunya sudah habis 0 setelah pembagian', () => {
    let state = startGame(makeLobby(4), { deck: makeNoQuartetDeck() });
    // Simulate p0 having 0 cards (e.g., all hands scored during deal)
    state.players[0].hand = [];
    // Eliminate p2, p3 -> p0 vs p1 in suit -> p0 wins suit
    state.hompimpa = {
      roundNumber: 1,
      mode: 'suit',
      contenders: ['p0', 'p1'],
      eliminatedIds: ['p2', 'p3'],
      pendingChoices: {},
      lastRound: null,
      history: [],
      winnerId: null,
    };

    state = submitHompimpaChoice(state, 'p0', 'gunting').state;
    state = submitHompimpaChoice(state, 'p1', 'kertas').state;

    expect(state.phase).toBe('playing');
    expect(state.currentTurnPlayerId).toBe('p1');
    expect(state.actionLog.some((e) => e.type === 'turn_skipped')).toBe(true);
  });
});

describe('Game Engine — Validasi Tebakan Ilegal', () => {
  it('menolak semua kasus tebakan ilegal', () => {
    const state = makePlayingState(
      [
        [card('A', 'spades'), card('7', 'hearts')],
        [card('A', 'hearts'), card('7', 'spades')],
        [], // p2 has 0 cards
        [card('A', 'clubs'), card('A', 'diamonds'), card('7', 'clubs'), card('7', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    // Bukan giliran
    expect(
      validateGuess(state, 'p1', { targetPlayerId: 'p0', rank: 'A', suit: 'spades' }).valid
    ).toBe(false);

    // Target diri sendiri
    expect(
      validateGuess(state, 'p0', { targetPlayerId: 'p0', rank: 'A', suit: 'hearts' }).valid
    ).toBe(false);

    // Target punya 0 kartu
    expect(
      validateGuess(state, 'p0', { targetPlayerId: 'p2', rank: 'A', suit: 'hearts' }).valid
    ).toBe(false);

    // Menebak rank yang tidak dipegang
    expect(
      validateGuess(state, 'p0', { targetPlayerId: 'p1', rank: 'K', suit: 'hearts' }).valid
    ).toBe(false);

    // Menebak simbol yang sudah dimiliki
    expect(
      validateGuess(state, 'p0', { targetPlayerId: 'p1', rank: 'A', suit: 'spades' }).valid
    ).toBe(false);

    // applyGuess juga harus melempar GameRuleError
    expect(() =>
      applyGuess(state, 'p0', { targetPlayerId: 'p2', rank: 'A', suit: 'hearts' })
    ).toThrow(GameRuleError);

    // Tebakan sah diterima
    expect(
      validateGuess(state, 'p0', { targetPlayerId: 'p1', rank: 'A', suit: 'hearts' }).valid
    ).toBe(true);
  });
});

describe('Game Engine — Streak Benar, Salah Pindah Giliran, Kwartet & Skip 0 Kartu', () => {
  it('memindahkan kartu dan mempertahankan giliran (streak) saat tebakan benar', () => {
    let state = makePlayingState(
      [
        [card('A', 'spades'), card('2', 'spades')],
        [card('A', 'hearts'), card('2', 'hearts')],
        [card('A', 'clubs'), card('2', 'clubs')],
        [card('A', 'diamonds'), card('2', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    const step1 = applyGuess(state, 'p0', {
      targetPlayerId: 'p1',
      rank: 'A',
      suit: 'hearts',
    });
    state = step1.state;

    expect(step1.result.hit).toBe(true);
    expect(state.currentTurnPlayerId).toBe('p0');
    expect(state.streakCount).toBe(1);
    expect(state.players[0].hand).toContainEqual(card('A', 'hearts'));
    expect(state.players[1].hand).not.toContainEqual(card('A', 'hearts'));

    const step2 = applyGuess(state, 'p0', {
      targetPlayerId: 'p2',
      rank: 'A',
      suit: 'clubs',
    });
    state = step2.state;

    expect(step2.result.hit).toBe(true);
    expect(state.currentTurnPlayerId).toBe('p0');
    expect(state.streakCount).toBe(2);
  });

  it('memindahkan giliran searah jarum jam saat tebakan salah dan melewati pemain berkartu 0', () => {
    const state = makePlayingState(
      [
        [card('A', 'spades'), card('A', 'hearts')],
        [], // p1 habis
        [], // p2 habis
        [card('A', 'clubs'), card('A', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    // p0 salah menebak p3 tidak punya... tunggu: p3 punya clubs & diamonds, kita buat 2 rank agar bisa miss
    const missState = makePlayingState(
      [
        [card('A', 'spades'), card('2', 'spades')],
        [], // p1 habis (harus dilewati)
        [card('A', 'hearts'), card('2', 'hearts')],
        [card('A', 'clubs'), card('A', 'diamonds'), card('2', 'clubs'), card('2', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    // p0 menebak A clubs milik p2 (padahal ada di p3) -> SALAH!
    const { state: next, result } = applyGuess(missState, 'p0', {
      targetPlayerId: 'p2',
      rank: 'A',
      suit: 'clubs',
    });

    expect(result.hit).toBe(false);
    expect(next.streakCount).toBe(0);
    // p1 dilewati karena 0 kartu -> langsung ke p2
    expect(next.currentTurnPlayerId).toBe('p2');
    expect(next.actionLog.some((e) => e.type === 'turn_skipped' && e.actorId === 'p1')).toBe(
      true
    );

    // Pastikan state original tidak ikut bermutasi
    expect(state.currentTurnPlayerId).toBe('p0');
  });

  it('otomatis mencetak kwartet (+1 poin) saat tebakan benar melengkapi 4 simbol, dan lanjut jika masih pegang kartu', () => {
    const state = makePlayingState(
      [
        [card('7', 'spades'), card('7', 'clubs'), card('7', 'hearts'), card('K', 'spades')],
        [card('7', 'diamonds'), card('K', 'hearts')],
        [card('K', 'clubs')],
        [card('K', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    const { state: next, result } = applyGuess(state, 'p0', {
      targetPlayerId: 'p1',
      rank: '7',
      suit: 'diamonds',
    });

    expect(result.hit).toBe(true);
    expect(result.completedSetRank).toBe('7');
    expect(next.players[0].score).toBe(1);
    expect(next.players[0].completedRanks).toEqual(['7']);
    expect(next.players[0].hand).toEqual([card('K', 'spades')]);
    expect(next.completedSets).toHaveLength(1);
    // Masih pegang K spades -> giliran tetap di p0!
    expect(next.currentTurnPlayerId).toBe('p0');
  });

  it('memindahkan giliran searah jarum jam jika kartu pemain habis (0 kartu) tepat setelah melengkapi kwartet', () => {
    const state = makePlayingState(
      [
        [card('7', 'spades'), card('7', 'clubs'), card('7', 'hearts')],
        [], // p1 sudah 0 kartu -> harus dilewati juga!
        [card('7', 'diamonds'), card('K', 'spades'), card('K', 'hearts')],
        [card('K', 'clubs'), card('K', 'diamonds')],
      ],
      { currentTurnIdx: 0 }
    );

    const { state: next, result } = applyGuess(state, 'p0', {
      targetPlayerId: 'p2',
      rank: '7',
      suit: 'diamonds',
    });

    expect(result.hit).toBe(true);
    expect(result.completedSetRank).toBe('7');
    expect(next.players[0].hand).toHaveLength(0);
    expect(next.players[0].score).toBe(1);
    // p0 kini 0 kartu, p1 juga 0 kartu -> giliran pindah ke p2!
    expect(next.currentTurnPlayerId).toBe('p2');
    expect(next.phase).toBe('playing');
  });
});

describe('Game Engine — Batas Catatan Tebakan (Anti-Tracking)', () => {
  it(`hanya menyimpan ${MAX_GUESS_LOG_ENTRIES} tebakan terakhir tanpa menghapus catatan non-tebakan`, () => {
    const ranks: Rank[] = ['A', '2', '3', '4', '5', '6', '7'];
    const state = makePlayingState(
      [
        ranks.map((rank) => card(rank, 'spades')),
        ranks.map((rank) => card(rank, 'hearts')),
        [],
        [],
      ],
      { currentTurnIdx: 0 }
    );
    state.actionLog = [
      { id: 'log_start', type: 'game_start', message: 'Permainan dimulai!', timestamp: 1000 },
    ];

    let current = state;
    for (const rank of ranks) {
      current = applyGuess(current, 'p0', {
        targetPlayerId: 'p1',
        rank,
        suit: 'hearts',
      }).state;
    }

    const guessEntries = current.actionLog.filter(
      (entry) => entry.type === 'guess_hit' || entry.type === 'guess_miss'
    );

    expect(guessEntries).toHaveLength(MAX_GUESS_LOG_ENTRIES);
    // Hanya 5 tebakan terbaru (angka 3..7) yang tersisa; A dan 2 dibuang.
    expect(guessEntries.map((entry) => entry.rank)).toEqual(['3', '4', '5', '6', '7']);
    // Catatan non-tebakan tetap ada agar meja masih bisa dibaca.
    expect(current.actionLog[0]).toMatchObject({ id: 'log_start', type: 'game_start' });
  });

  it('tetap menyimpan seluruh tebakan selama jumlahnya belum melewati batas', () => {
    const state = makePlayingState(
      [
        [card('A', 'spades'), card('2', 'spades')],
        [card('A', 'hearts'), card('2', 'hearts')],
        [],
        [],
      ],
      { currentTurnIdx: 0 }
    );

    let current = state;
    for (const rank of ['A', '2'] as Rank[]) {
      current = applyGuess(current, 'p0', {
        targetPlayerId: 'p1',
        rank,
        suit: 'hearts',
      }).state;
    }

    expect(current.actionLog.filter((e) => e.type === 'guess_hit')).toHaveLength(2);
  });
});

describe('Game Engine — Kondisi Selesai & Pemenang (Tunggal dan Seri)', () => {
  it('menyelesaikan permainan saat 13 set selesai dan menentukan pemenang tunggal', () => {
    const doneRanks: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'];
    const state = makePlayingState(
      [
        [card('K', 'spades'), card('K', 'clubs'), card('K', 'hearts')],
        [card('K', 'diamonds')],
        [],
        [],
      ],
      {
        currentTurnIdx: 0,
        scores: [4, 3, 3, 2],
        completedRanks: [
          doneRanks.slice(0, 4),
          doneRanks.slice(4, 7),
          doneRanks.slice(7, 10),
          doneRanks.slice(10, 12),
        ],
      }
    );

    const { state: finished, result } = applyGuess(state, 'p0', {
      targetPlayerId: 'p1',
      rank: 'K',
      suit: 'diamonds',
    });

    expect(result.gameFinished).toBe(true);
    expect(finished.phase).toBe('finished');
    expect(finished.completedSets).toHaveLength(TOTAL_SETS);
    expect(finished.currentTurnPlayerId).toBeNull();
    expect(finished.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(finished.players[0].score).toBe(5);
    expect(finished.winnerIds).toEqual(['p0']);
  });

  it('mendukung kondisi seri (multiple winners) dengan poin terbanyak yang sama', () => {
    const doneRanks: Rank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q'];
    // Before last set: p0=3, p1=4, p2=3, p3=2 -> p0 gets final K set -> p0=4, p1=4 (SERI!)
    const state = makePlayingState(
      [
        [card('K', 'spades'), card('K', 'clubs'), card('K', 'hearts')],
        [card('K', 'diamonds')],
        [],
        [],
      ],
      {
        currentTurnIdx: 0,
        scores: [3, 4, 3, 2],
        completedRanks: [
          doneRanks.slice(0, 3),
          doneRanks.slice(3, 7),
          doneRanks.slice(7, 10),
          doneRanks.slice(10, 12),
        ],
      }
    );

    const { state: finished } = applyGuess(state, 'p0', {
      targetPlayerId: 'p1',
      rank: 'K',
      suit: 'diamonds',
    });

    expect(finished.phase).toBe('finished');
    expect(finished.players[0].score).toBe(4);
    expect(finished.players[1].score).toBe(4);
    expect(finished.winnerIds).toEqual(['p0', 'p1']);
  });
});
