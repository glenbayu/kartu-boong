import { describe, expect, it } from 'vitest';
import {
  MYSTERY_EVENT_CHANCE,
  MYSTERY_EVENT_TIMEOUT_MS,
} from '../shared/constants.js';
import type { Card, ServerGameState } from '../shared/types.js';
import {
  createInitialLobbyState,
  GameRuleError,
  pruneGuessLog,
} from '../server/src/engine/gameEngine.js';
import {
  maybeCreateMysteryEvent,
  resolveMysteryEvent,
} from '../server/src/engine/mysteryEvent.js';
import { sanitizeGameStateForPlayer } from '../server/src/engine/sanitizer.js';

function card(rank: Card['rank'], suit: Card['suit']): Card {
  return { rank, suit };
}

function makeState(hands: Card[][], turnNumber = 3): ServerGameState {
  const state = createInitialLobbyState('room_test', 'TEST');
  state.players = hands.map((hand, idx) => ({
    id: `p${idx}`,
    name: `Pemain ${idx + 1}`,
    isBot: false,
    isHost: idx === 0,
    isConnected: true,
    disconnectedAt: null,
    seatIndex: idx,
    hand: hand.map((c) => ({ ...c })),
    score: 0,
    completedRanks: [],
  }));
  state.phase = 'playing';
  state.currentTurnPlayerId = 'p0';
  state.turnNumber = turnNumber;
  return state;
}

const FULL_HANDS: Card[][] = [
  [card('A', 'spades'), card('2', 'spades')],
  [card('7', 'hearts'), card('8', 'hearts')],
  [card('3', 'clubs'), card('4', 'clubs')],
  [card('5', 'diamonds'), card('6', 'diamonds')],
];

/** Hanya relevan untuk memastikan undian lolos, lalu pilih item pertama. */
const ALWAYS_FIRST_RNG = () => 0;

describe('Kartu Misterius — Pemicu', () => {
  it('membuat event saat undian lolos: donor acak, angka dibuka, simbol disembunyikan dari log', () => {
    const state = makeState(FULL_HANDS, 3);
    const next = maybeCreateMysteryEvent(state, {
      rng: ALWAYS_FIRST_RNG,
      now: () => 1000,
    });

    expect(next.activeEvent).toMatchObject({
      eventPlayerId: 'p0',
      donorId: 'p1',
      rank: '7',
      suit: 'hearts',
      expiresAt: 1000 + MYSTERY_EVENT_TIMEOUT_MS,
      timeoutMs: MYSTERY_EVENT_TIMEOUT_MS,
    });

    const lastLog = next.actionLog[next.actionLog.length - 1];
    expect(lastLog).toMatchObject({ type: 'event_start', actorId: 'p0', rank: '7' });
    // Identitas donor tidak boleh bocor lewat log sebelum event dijawab.
    expect(lastLog.targetId).toBeUndefined();
  });

  it('tidak membuat event saat undian gagal', () => {
    const state = makeState(FULL_HANDS, 3);
    const next = maybeCreateMysteryEvent(state, {
      rng: () => MYSTERY_EVENT_CHANCE + 0.01,
      now: () => 1000,
    });

    expect(next).toBe(state);
    expect(next.activeEvent).toBeNull();
  });

  it('tidak muncul di 2 giliran pertama', () => {
    const state = makeState(FULL_HANDS, 2);
    expect(maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG })).toBe(state);
  });

  it('menghormati jeda 3 giliran sejak event terakhir', () => {
    const cooling = makeState(FULL_HANDS, 5);
    cooling.lastEventTurn = 3;
    expect(maybeCreateMysteryEvent(cooling, { rng: ALWAYS_FIRST_RNG })).toBe(cooling);

    const ready = makeState(FULL_HANDS, 6);
    ready.lastEventTurn = 3;
    expect(maybeCreateMysteryEvent(ready, { rng: ALWAYS_FIRST_RNG }).activeEvent).not.toBeNull();
  });

  it('tidak menumpuk event saat satu event masih aktif', () => {
    const state = makeState(FULL_HANDS, 3);
    const withEvent = maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG });
    const second = maybeCreateMysteryEvent(withEvent, { rng: ALWAYS_FIRST_RNG });
    expect(second).toBe(withEvent);
  });

  it('tidak muncul saat sisa kartu di meja kurang dari 8', () => {
    const state = makeState(
      [
        [card('A', 'spades')],
        [card('7', 'hearts')],
        [card('3', 'clubs')],
        [card('5', 'diamonds')],
      ],
      3
    );
    expect(maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG })).toBe(state);
  });

  it('tidak memilih pemain yang kartunya sudah habis', () => {
    const hands: Card[][] = [
      [],
      [card('A', 'spades'), card('2', 'spades'), card('9', 'spades')],
      [card('3', 'clubs'), card('4', 'clubs'), card('10', 'clubs')],
      [card('5', 'diamonds'), card('6', 'diamonds'), card('J', 'diamonds')],
    ];
    const state = makeState(hands, 3);
    const next = maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG });
    expect(next.activeEvent?.eventPlayerId).toBe('p1');
  });

  it('hanya memilih pemain manusia yang sedang online sebagai penjawab', () => {
    const state = makeState(FULL_HANDS, 3);
    state.players[0].isBot = true;
    state.players[1].isConnected = false;

    const next = maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG });
    expect(next.activeEvent?.eventPlayerId).toBe('p2');
  });
});

describe('Kartu Misterius — Jawaban', () => {
  function withEvent(
    hands: Card[][],
    overrides?: Partial<NonNullable<ServerGameState['activeEvent']>>
  ): ServerGameState {
    const state = makeState(hands, 6);
    state.activeEvent = {
      id: 'event_test',
      eventPlayerId: 'p0',
      donorId: 'p1',
      rank: '7',
      suit: 'hearts',
      expiresAt: 1000 + MYSTERY_EVENT_TIMEOUT_MS,
      timeoutMs: MYSTERY_EVENT_TIMEOUT_MS,
      ...overrides,
    };
    return state;
  }

  it('jawaban benar memindahkan kartu dan menutup event', () => {
    const state = withEvent(FULL_HANDS);
    const { state: next, hit } = resolveMysteryEvent(state, 'p0', 'hearts', {
      now: () => 2000,
    });

    expect(hit).toBe(true);
    expect(next.activeEvent).toBeNull();
    expect(next.lastEventTurn).toBe(state.turnNumber);
    expect(next.players[0].hand).toContainEqual(card('7', 'hearts'));
    expect(next.players[1].hand).not.toContainEqual(card('7', 'hearts'));
    expect(next.actionLog.at(-1)).toMatchObject({
      type: 'event_hit',
      actorId: 'p0',
      targetId: 'p1',
      rank: '7',
      suit: 'hearts',
    });
  });

  it('jawaban benar yang melengkapi kwartet langsung memberi +1 poin', () => {
    const state = withEvent([
      [card('7', 'spades'), card('7', 'clubs'), card('7', 'diamonds'), card('A', 'spades')],
      [card('7', 'hearts'), card('2', 'hearts')],
      [card('3', 'clubs')],
      [card('4', 'diamonds')],
    ]);

    const { state: next, hit } = resolveMysteryEvent(state, 'p0', 'hearts', {
      now: () => 2000,
    });

    expect(hit).toBe(true);
    expect(next.players[0].score).toBe(1);
    expect(next.players[0].completedRanks).toEqual(['7']);
    expect(next.players[0].hand).toEqual([card('A', 'spades')]);
    expect(next.completedSets).toContainEqual(
      expect.objectContaining({ rank: '7', ownerId: 'p0' })
    );
    expect(next.actionLog.some((entry) => entry.type === 'quartet_completed')).toBe(true);
  });

  it('jawaban salah tidak memindahkan kartu', () => {
    const state = withEvent(FULL_HANDS);
    const { hit, state: next } = resolveMysteryEvent(state, 'p0', 'clubs', {
      now: () => 2000,
    });

    expect(hit).toBe(false);
    expect(next.activeEvent).toBeNull();
    expect(next.players[1].hand).toContainEqual(card('7', 'hearts'));
    expect(next.players[0].hand).not.toContainEqual(card('7', 'hearts'));
    expect(next.actionLog.at(-1)).toMatchObject({
      type: 'event_miss',
      actorId: 'p0',
      suit: 'clubs',
      hit: false,
    });
  });

  it('waktu habis dihitung salah dan menyebut kartu tetap di donor', () => {
    const state = withEvent(FULL_HANDS);
    const { hit, timedOut, state: next } = resolveMysteryEvent(state, 'p0', null, {
      now: () => 2000,
    });

    expect(timedOut).toBe(true);
    expect(hit).toBe(false);
    expect(next.players[1].hand).toContainEqual(card('7', 'hearts'));
    const lastLog = next.actionLog.at(-1);
    expect(lastLog).toMatchObject({ type: 'event_miss', hit: false });
    expect(lastLog?.message).toContain('Waktu habis');
  });

  it('menolak jawaban yang diterima setelah batas waktu server', () => {
    const state = withEvent(FULL_HANDS);
    const { hit, timedOut, state: next } = resolveMysteryEvent(
      state,
      'p0',
      'hearts',
      { now: () => state.activeEvent!.expiresAt }
    );

    expect(timedOut).toBe(true);
    expect(hit).toBe(false);
    expect(next.players[1].hand).toContainEqual(card('7', 'hearts'));
    expect(next.actionLog.at(-1)?.type).toBe('event_miss');
    expect(next.actionLog.at(-1)?.suit).toBeUndefined();
  });

  it('menolak jawaban dari pemain yang bukan target event', () => {
    const state = withEvent(FULL_HANDS);
    expect(() => resolveMysteryEvent(state, 'p2', 'hearts')).toThrow(GameRuleError);
  });
});

describe('Kartu Misterius — Anti-Cheat', () => {
  it('membatasi gabungan tebakan biasa dan event menjadi 5 entri terbaru', () => {
    const entries = Array.from({ length: 7 }, (_, index) => ({
      id: `log_${index}`,
      type: index % 2 === 0 ? ('guess_hit' as const) : ('event_miss' as const),
      message: `aksi ${index}`,
      timestamp: index,
    }));

    expect(pruneGuessLog(entries).map((entry) => entry.id)).toEqual([
      'log_2',
      'log_3',
      'log_4',
      'log_5',
      'log_6',
    ]);
  });

  it('state untuk pemain tidak pernah memuat simbol atau identitas donor', () => {
    const state = makeState(FULL_HANDS, 3);
    const withEvent = maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG });
    const client = sanitizeGameStateForPlayer(withEvent, 'p0');

    expect(client.activeEvent).not.toBeNull();
    expect(client.activeEvent?.rank).toBe('7');
    expect(client.activeEvent).not.toHaveProperty('suit');
    expect(client.activeEvent).not.toHaveProperty('donorId');
    expect(client.serverNow).toBeTypeOf('number');
  });

  it('event yang sudah selesai tidak lagi dikirim ke client', () => {
    const state = makeState(FULL_HANDS, 3);
    const withEvent = maybeCreateMysteryEvent(state, { rng: ALWAYS_FIRST_RNG });
    const { state: resolved } = resolveMysteryEvent(withEvent, 'p0', 'hearts');
    const client = sanitizeGameStateForPlayer(resolved, 'p0');
    expect(client.activeEvent).toBeNull();
  });
});
