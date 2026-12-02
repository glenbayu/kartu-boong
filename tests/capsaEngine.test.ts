import { describe, expect, it } from 'vitest';
import {
  canBeatCapsaPlay,
  CAPSA_STARTING_CARD,
  compareCapsaCards,
  evaluateCapsaCombo,
  isDragonHand,
  sortCapsaHand,
} from '../shared/capsa.js';
import { CAPSA_RANKS, CAPSA_SUITS, TOTAL_CARDS } from '../shared/constants.js';
import type {
  CapsaTablePlay,
  Card,
  Rank,
  ServerGameState,
  ServerPlayer,
  Suit,
} from '../shared/types.js';
import {
  applyCapsaPass,
  applyCapsaPlay,
  startCapsaGame,
} from '../server/src/engine/capsaEngine.js';
import { createInitialLobbyState, GameRuleError } from '../server/src/engine/gameEngine.js';

function c(rank: Rank, suit: Suit): Card {
  return { rank, suit };
}

function makeCapsaLobby(count = 4): ServerGameState {
  const state = createInitialLobbyState('room_capsa', 'CPSA', 'capsa_banting');
  state.players = Array.from({ length: count }, (_, idx): ServerPlayer => ({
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
  return state;
}

function makePlay(cards: Card[], playerId = 'p0'): CapsaTablePlay {
  const combo = evaluateCapsaCombo(cards);
  if (!combo) throw new Error('Test setup invalid combo');
  return { id: 'tp_1', playerId, combo, timestamp: 1000 };
}

function makeCustomPlayingState(
  hands: Card[][],
  options?: {
    currentIdx?: number;
    tablePlay?: CapsaTablePlay | null;
    lastPlayPlayerId?: string | null;
    passedPlayerIds?: string[];
    mustIncludeCard?: Card | null;
  }
): ServerGameState {
  const state = makeCapsaLobby(hands.length);
  state.phase = 'playing';
  state.turnNumber = 1;
  state.players.forEach((p, i) => {
    p.hand = sortCapsaHand(hands[i], 'rank');
  });
  state.currentTurnPlayerId = state.players[options?.currentIdx ?? 0].id;
  state.capsa = {
    tablePlay: options?.tablePlay ?? null,
    lastPlayPlayerId: options?.lastPlayPlayerId ?? options?.tablePlay?.playerId ?? null,
    passedPlayerIds: options?.passedPlayerIds ?? [],
    mustIncludeCard: options?.mustIncludeCard ?? null,
    trickNumber: 1,
    finishOrder: [],
    dragonPlayerIds: [],
  };
  return state;
}

describe('Capsa Banting — Hierarki Angka (Tanpa Adu Simbol) & Evaluator Kombo', () => {
  it('mengurutkan kartu tangan 3 < 4 < ... < A < 2 dan simbol ♦ < ♣ < ♥ < ♠ untuk sortir & pembuka', () => {
    expect(compareCapsaCards(c('3', 'diamonds'), c('3', 'clubs'))).toBeLessThan(0);
    expect(compareCapsaCards(c('A', 'spades'), c('2', 'diamonds'))).toBeLessThan(0);
  });

  it('aturan angka sama tidak bisa menimpa: Single 7 tidak bisa ditimpa 7 lagi, Pair 7 tidak bisa Pair 7, Single 2 tidak bisa ditimpa 2 lagi', () => {
    // 7♥ TIDAK bisa menimpa 7♣!
    const single7Clubs = makePlay([c('7', 'clubs')]);
    const single7Hearts = evaluateCapsaCombo([c('7', 'hearts')])!;
    const single8Diamonds = evaluateCapsaCombo([c('8', 'diamonds')])!;
    expect(canBeatCapsaPlay(single7Hearts, single7Clubs).valid).toBe(false);
    expect(canBeatCapsaPlay(single8Diamonds, single7Clubs).valid).toBe(true);

    // Pair 7 (♥♠) TIDAK bisa menimpa Pair 7 (♦♣)!
    const pair7Low = makePlay([c('7', 'diamonds'), c('7', 'clubs')]);
    const pair7High = evaluateCapsaCombo([c('7', 'hearts'), c('7', 'spades')])!;
    const pair8 = evaluateCapsaCombo([c('8', 'diamonds'), c('8', 'clubs')])!;
    expect(canBeatCapsaPlay(pair7High, pair7Low).valid).toBe(false);
    expect(canBeatCapsaPlay(pair8, pair7Low).valid).toBe(true);

    // Single 2♠ TIDAK bisa menimpa Single 2♦!
    const single2Diamonds = makePlay([c('2', 'diamonds')]);
    const single2Spades = evaluateCapsaCombo([c('2', 'spades')])!;
    expect(canBeatCapsaPlay(single2Spades, single2Diamonds).valid).toBe(false);
  });

  it('mengenali Single, Pair, Triple, dan Bom 4-kartu kembar', () => {
    expect(evaluateCapsaCombo([c('3', 'diamonds')])?.kind).toBe('single');
    expect(evaluateCapsaCombo([c('7', 'diamonds'), c('7', 'spades')])?.kind).toBe('pair');
    expect(
      evaluateCapsaCombo([c('J', 'diamonds'), c('J', 'clubs'), c('J', 'hearts')])?.kind
    ).toBe('triple');
    expect(
      evaluateCapsaCombo([
        c('9', 'diamonds'),
        c('9', 'clubs'),
        c('9', 'hearts'),
        c('9', 'spades'),
      ])?.kind
    ).toBe('bomb');
    expect(
      evaluateCapsaCombo([
        c('9', 'diamonds'),
        c('9', 'clubs'),
        c('9', 'hearts'),
        c('10', 'spades'),
      ])
    ).toBeNull();
  });

  it('menolak Flush acak (mis. 4♥ 8♥ J♥ Q♥ K♥) dan Straight campur simbol; Seri wajib 5 angka urut 3–A tanpa 2 dengan simbol sama', () => {
    // Kasus persis dari laporan user: Flush acak Hati -> TIDAK SAH!
    expect(
      evaluateCapsaCombo([
        c('4', 'hearts'),
        c('8', 'hearts'),
        c('J', 'hearts'),
        c('Q', 'hearts'),
        c('K', 'hearts'),
      ])
    ).toBeNull();

    // Straight campur simbol -> TIDAK SAH!
    expect(
      evaluateCapsaCombo([
        c('4', 'diamonds'),
        c('5', 'clubs'),
        c('6', 'hearts'),
        c('7', 'spades'),
        c('8', 'diamonds'),
      ])
    ).toBeNull();

    // Seri Satu Simbol (4♥ 5♥ 6♥ 7♥ 8♥) -> SAH!
    const seri4to8Hearts = evaluateCapsaCombo([
      c('4', 'hearts'),
      c('5', 'hearts'),
      c('6', 'hearts'),
      c('7', 'hearts'),
      c('8', 'hearts'),
    ]);
    expect(seri4to8Hearts?.kind).toBe('straight_flush');

    // Seri 10–A satu simbol -> SAH!
    expect(
      evaluateCapsaCombo([
        c('10', 'spades'),
        c('J', 'spades'),
        c('Q', 'spades'),
        c('K', 'spades'),
        c('A', 'spades'),
      ])?.kind
    ).toBe('straight_flush');

    // Seri mengandung angka 2 tetap TIDAK SAH
    expect(
      evaluateCapsaCombo([
        c('A', 'hearts'),
        c('2', 'hearts'),
        c('3', 'hearts'),
        c('4', 'hearts'),
        c('5', 'hearts'),
      ])
    ).toBeNull();
    expect(
      evaluateCapsaCombo([
        c('2', 'hearts'),
        c('3', 'hearts'),
        c('4', 'hearts'),
        c('5', 'hearts'),
        c('6', 'hearts'),
      ])
    ).toBeNull();
  });

  it('mengurutkan tier 5-kartu: Full House < Four of a Kind + 1 < Seri Satu Simbol, dan sesama Seri wajib angka lebih tinggi', () => {
    const fullHouse = evaluateCapsaCombo([
      c('3', 'diamonds'),
      c('3', 'clubs'),
      c('3', 'hearts'),
      c('4', 'diamonds'),
      c('4', 'clubs'),
    ])!;
    const fourKind = evaluateCapsaCombo([
      c('5', 'diamonds'),
      c('5', 'clubs'),
      c('5', 'hearts'),
      c('5', 'spades'),
      c('3', 'spades'),
    ])!;
    const seri4to8Hearts = evaluateCapsaCombo([
      c('4', 'hearts'),
      c('5', 'hearts'),
      c('6', 'hearts'),
      c('7', 'hearts'),
      c('8', 'hearts'),
    ])!;
    const seri4to8Spades = evaluateCapsaCombo([
      c('4', 'spades'),
      c('5', 'spades'),
      c('6', 'spades'),
      c('7', 'spades'),
      c('8', 'spades'),
    ])!;
    const seri5to9Diamonds = evaluateCapsaCombo([
      c('5', 'diamonds'),
      c('6', 'diamonds'),
      c('7', 'diamonds'),
      c('8', 'diamonds'),
      c('9', 'diamonds'),
    ])!;

    expect(canBeatCapsaPlay(fourKind, makePlay(fullHouse.cards)).valid).toBe(true);
    expect(canBeatCapsaPlay(seri4to8Hearts, makePlay(fourKind.cards)).valid).toBe(true);
    expect(canBeatCapsaPlay(fourKind, makePlay(seri4to8Hearts.cards)).valid).toBe(false);

    // Sesama Seri: angka sama beda simbol TIDAK bisa menimpa, angka lebih tinggi BISA (simbol bebas)
    expect(canBeatCapsaPlay(seri4to8Spades, makePlay(seri4to8Hearts.cards)).valid).toBe(false);
    expect(canBeatCapsaPlay(seri5to9Diamonds, makePlay(seri4to8Hearts.cards)).valid).toBe(true);
  });

  it('aturan Bom: hanya Bom 4-kartu kembar yang bisa memotong Single 2 (bukan Single 2 lain & bukan Seri), dan dibalas Bom lebih tinggi', () => {
    const singleTwoDiamonds = makePlay([c('2', 'diamonds')]);
    const singleTwoSpades = makePlay([c('2', 'spades')]);
    const singleAceSpades = makePlay([c('A', 'spades')]);

    const bomb4 = evaluateCapsaCombo([
      c('4', 'diamonds'),
      c('4', 'clubs'),
      c('4', 'hearts'),
      c('4', 'spades'),
    ])!;
    const bomb9 = evaluateCapsaCombo([
      c('9', 'diamonds'),
      c('9', 'clubs'),
      c('9', 'hearts'),
      c('9', 'spades'),
    ])!;
    const straightFlush = evaluateCapsaCombo([
      c('10', 'spades'),
      c('J', 'spades'),
      c('Q', 'spades'),
      c('K', 'spades'),
      c('A', 'spades'),
    ])!;

    // Bom 4-kartu memotong Single 2 simbol apa saja
    expect(canBeatCapsaPlay(bomb4, singleTwoDiamonds).valid).toBe(true);
    expect(canBeatCapsaPlay(bomb4, singleTwoSpades).valid).toBe(true);

    // Bom 4-kartu TIDAK bisa memotong kartu non-2 atau buka meja kosong
    expect(canBeatCapsaPlay(bomb4, singleAceSpades).valid).toBe(false);
    expect(canBeatCapsaPlay(bomb4, null).valid).toBe(false);

    // Seri Satu Simbol (Straight Flush) TIDAK bisa memotong Single 2
    expect(canBeatCapsaPlay(straightFlush, singleTwoSpades).valid).toBe(false);

    // Bom hanya bisa dibalas Bom angka lebih tinggi
    expect(canBeatCapsaPlay(bomb9, makePlay(bomb4.cards)).valid).toBe(true);
    expect(canBeatCapsaPlay(bomb4, makePlay(bomb9.cards)).valid).toBe(false);
    expect(canBeatCapsaPlay(straightFlush, makePlay(bomb4.cards)).valid).toBe(false);
  });
});

describe('Capsa Banting — Alur Engine, Dragon, Pass, & Peringkat 1–4', () => {
  it('hanya menerima tepat 4 pemain, membagi 13 kartu/orang, langsung playing dari pemegang 3♦ tanpa Hompimpa', () => {
    expect(() => startCapsaGame(makeCapsaLobby(3))).toThrow(GameRuleError);
    expect(() => startCapsaGame(makeCapsaLobby(5))).toThrow(GameRuleError);

    const started = startCapsaGame(makeCapsaLobby(4), { rng: () => 0.37 });
    expect(started.phase).toBe('playing');
    expect(started.hompimpa).toBeNull();
    expect(started.players.map((p) => p.hand.length)).toEqual([13, 13, 13, 13]);

    const allCards = started.players.flatMap((p) => p.hand);
    expect(allCards).toHaveLength(TOTAL_CARDS);

    const opener = started.players.find((p) => p.id === started.currentTurnPlayerId)!;
    expect(
      opener.hand.some(
        (card) =>
          card.rank === CAPSA_STARTING_CARD.rank && card.suit === CAPSA_STARTING_CARD.suit
      )
    ).toBe(true);
    expect(started.capsa?.mustIncludeCard).toEqual(CAPSA_STARTING_CARD);
  });

  it('wajib menyertakan 3♦ pada giliran pembuka dan menolak Pass saat meja kosong', () => {
    const state = makeCustomPlayingState(
      [
        [c('3', 'diamonds'), c('5', 'clubs')],
        [c('6', 'hearts')],
        [c('7', 'spades')],
        [c('8', 'diamonds')],
      ],
      { mustIncludeCard: CAPSA_STARTING_CARD }
    );

    expect(() => applyCapsaPass(state, 'p0')).toThrow(GameRuleError);
    expect(() => applyCapsaPlay(state, 'p0', [c('5', 'clubs')])).toThrow(GameRuleError);

    const afterOpen = applyCapsaPlay(state, 'p0', [c('3', 'diamonds')]).state;
    expect(afterOpen.capsa?.mustIncludeCard).toBeNull();
    expect(afterOpen.currentTurnPlayerId).toBe('p1');
  });

  it('mendeteksi Dragon saat pembagian (langsung Juara #1) dan pemegang kartu terkecil berikutnya membuka giliran', () => {
    const deck: Card[] = [];
    for (let i = 0; i < 13; i++) {
      const rank = CAPSA_RANKS[i];
      for (let s = 0; s < 4; s++) {
        deck.push({ rank, suit: CAPSA_SUITS[s] });
      }
    }
    [deck[10 * 4 + 1], deck[11 * 4 + 2]] = [deck[11 * 4 + 2], deck[10 * 4 + 1]];
    [deck[9 * 4 + 3], deck[8 * 4 + 1]] = [deck[8 * 4 + 1], deck[9 * 4 + 3]];

    const started = startCapsaGame(makeCapsaLobby(4), { deck });
    expect(isDragonHand(CAPSA_RANKS.map((r) => c(r, 'diamonds')))).toBe(true);
    expect(started.phase).toBe('playing');
    expect(started.capsa?.dragonPlayerIds).toEqual(['p0']);
    expect(started.capsa?.finishOrder).toEqual([
      { playerId: 'p0', place: 1, reason: 'dragon' },
    ]);
    expect(started.players[0].hand).toHaveLength(0);
    expect(started.currentTurnPlayerId).toBe('p1');
    expect(started.capsa?.mustIncludeCard).toEqual(c('3', 'clubs'));
  });

  it('sekali Pass dilewati sampai putaran reset, lalu pemenang putaran buka bebas; lanjut main sampai sisa 1 pemain (#1–#4)', () => {
    let state = makeCustomPlayingState([
      [c('2', 'spades')],
      [c('4', 'diamonds'), c('K', 'spades')],
      [c('5', 'clubs'), c('A', 'hearts')],
      [c('6', 'hearts'), c('9', 'clubs')],
    ]);

    state = applyCapsaPlay(state, 'p0', [c('2', 'spades')]).state;
    expect(state.phase).toBe('playing');
    expect(state.capsa?.finishOrder).toEqual([
      { playerId: 'p0', place: 1, reason: 'empty_hand' },
    ]);
    expect(state.currentTurnPlayerId).toBe('p1');

    state = applyCapsaPass(state, 'p1').state;
    state = applyCapsaPass(state, 'p2').state;
    const resetRes = applyCapsaPass(state, 'p3');
    expect(resetRes.trickReset).toBe(true);
    state = resetRes.state;
    expect(state.capsa?.tablePlay).toBeNull();
    expect(state.capsa?.passedPlayerIds).toEqual([]);
    expect(state.currentTurnPlayerId).toBe('p1');

    state = applyCapsaPlay(state, 'p1', [c('4', 'diamonds')]).state;
    state = applyCapsaPlay(state, 'p2', [c('5', 'clubs')]).state;
    state = applyCapsaPass(state, 'p3').state;
    expect(state.currentTurnPlayerId).toBe('p1');
    state = applyCapsaPlay(state, 'p1', [c('K', 'spades')]).state;
    expect(state.phase).toBe('playing');
    expect(state.capsa?.finishOrder.map((f) => [f.playerId, f.place])).toEqual([
      ['p0', 1],
      ['p1', 2],
    ]);
    expect(state.currentTurnPlayerId).toBe('p2');

    state = applyCapsaPlay(state, 'p2', [c('A', 'hearts')]).state;
    expect(state.phase).toBe('finished');
    expect(state.currentTurnPlayerId).toBeNull();
    expect(state.winnerIds).toEqual(['p0']);
    expect(state.capsa?.finishOrder).toEqual([
      { playerId: 'p0', place: 1, reason: 'empty_hand' },
      { playerId: 'p1', place: 2, reason: 'empty_hand' },
      { playerId: 'p2', place: 3, reason: 'empty_hand' },
      {
        playerId: 'p3',
        place: 4,
        reason: 'last_standing',
        remainingCards: [c('6', 'hearts'), c('9', 'clubs')],
      },
    ]);
  });
});
