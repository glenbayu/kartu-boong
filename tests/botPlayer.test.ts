import { describe, expect, it } from 'vitest';
import { BOT_DIFFICULTIES, TOTAL_SETS } from '../shared/constants.js';
import type { Card, ServerPlayer } from '../shared/types.js';
import {
  buildBotPublicMemory,
  chooseBotGuess,
  chooseBotHompimpa,
  pickBotThoughtMessage,
  planBotGuess,
} from '../server/src/ai/botPlayer.js';
import {
  applyGuess,
  createInitialLobbyState,
  startGame,
  submitHompimpaChoice,
  validateGuess,
} from '../server/src/engine/gameEngine.js';
import { sanitizeGameStateForPlayer } from '../server/src/engine/sanitizer.js';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeBotLobby(count: number) {
  const lobby = createInitialLobbyState('room_bot', 'BOTS');
  lobby.players = Array.from({ length: count }, (_, idx): ServerPlayer => ({
    id: `bot_${idx}`,
    name: `Bot ${idx + 1}`,
    isBot: true,
    isHost: idx === 0,
    isConnected: true,
    disconnectedAt: null,
    seatIndex: idx,
    hand: [],
    score: 0,
    completedRanks: [],
  }));
  return lobby;
}

describe('Fair AI Bot', () => {
  it('memanfaatkan informasi publik dari perpindahan kartu untuk menebak target yang tepat', () => {
    const state = makeBotLobby(4);
    state.phase = 'playing';
    state.currentTurnPlayerId = 'bot_0';
    state.players[0].hand = [{ rank: '7', suit: 'spades' }];
    state.players[1].hand = [
      { rank: '7', suit: 'hearts' },
      { rank: '2', suit: 'clubs' },
    ];
    state.players[2].hand = [{ rank: '7', suit: 'clubs' }];
    state.players[3].hand = [{ rank: '7', suit: 'diamonds' }];

    // Log publik mencatat bot_1 baru saja mengambil 7 Hati dari bot_3
    state.actionLog = [
      {
        id: 'log_1',
        type: 'guess_hit',
        actorId: 'bot_1',
        targetId: 'bot_3',
        rank: '7',
        suit: 'hearts',
        hit: true,
        message: 'Bot 2 menebak 7 Hati milik Bot 4 -> BENAR!',
        timestamp: 1000,
      },
    ];

    const sanitizedForBot0 = sanitizeGameStateForPlayer(state, 'bot_0');
    const guess = chooseBotGuess(sanitizedForBot0, () => 0.1);

    expect(guess).toEqual({
      targetPlayerId: 'bot_1',
      rank: '7',
      suit: 'hearts',
    });
    expect(validateGuess(state, 'bot_0', guess).valid).toBe(true);
  });

  it('menghindari target yang sudah terbukti publik tidak memegang kartu tersebut', () => {
    const state = makeBotLobby(4);
    state.phase = 'playing';
    state.currentTurnPlayerId = 'bot_0';
    const sevenSpades: Card = { rank: '7', suit: 'spades' };
    state.players[0].hand = [
      sevenSpades,
      { rank: '7', suit: 'clubs' },
      { rank: '7', suit: 'diamonds' },
    ];
    state.players[1].hand = [{ rank: '2', suit: 'spades' }];
    state.players[2].hand = [{ rank: '7', suit: 'hearts' }];
    state.players[3].hand = [{ rank: '2', suit: 'clubs' }];

    // Log publik mencatat bot_1 dan bot_3 tidak memegang 7 Hati
    state.actionLog = [
      {
        id: 'm1',
        type: 'guess_miss',
        actorId: 'bot_2',
        targetId: 'bot_1',
        rank: '7',
        suit: 'hearts',
        hit: false,
        message: 'miss',
        timestamp: 1000,
      },
      {
        id: 'm2',
        type: 'guess_miss',
        actorId: 'bot_2',
        targetId: 'bot_3',
        rank: '7',
        suit: 'hearts',
        hit: false,
        message: 'miss',
        timestamp: 1001,
      },
    ];

    const sanitized = sanitizeGameStateForPlayer(state, 'bot_0');
    const plan = planBotGuess(sanitized, () => 0.5);
    expect(plan.action.targetPlayerId).toBe('bot_2');
    expect(plan.action.rank).toBe('7');
    expect(plan.action.suit).toBe('hearts');
    expect(plan.confidence).toBe('high');
    expect(plan.reasonHint).toBe('eliminated_others');
    expect(pickBotThoughtMessage('thinking', plan.confidence, 0)).toBeTruthy();
  });

  it('mampu memainkan simulasi penuh 4 bot hingga selesai 13 kwartet dengan semua aksi valid', () => {
    const rng = createSeededRng(20261124);
    let state = startGame(makeBotLobby(4), { rng });

    // Fase Hompimpa & Suit
    let hompimpaSteps = 0;
    while (state.phase === 'hompimpa' && hompimpaSteps < 100) {
      hompimpaSteps++;
      const contenders = [...(state.hompimpa?.contenders ?? [])];
      for (const botId of contenders) {
        if (state.phase !== 'hompimpa') break;
        const sanitized = sanitizeGameStateForPlayer(state, botId);
        const choice = chooseBotHompimpa(sanitized, rng);
        state = submitHompimpaChoice(state, botId, choice).state;
      }
    }
    expect(state.phase).toBe('playing');
    expect(state.currentTurnPlayerId).not.toBeNull();

    // Fase Menebak hingga selesai
    let guessSteps = 0;
    while (state.phase === 'playing' && guessSteps < 2000) {
      guessSteps++;
      const actorId = state.currentTurnPlayerId!;
      const sanitized = sanitizeGameStateForPlayer(state, actorId);
      const guess = chooseBotGuess(sanitized, rng);
      expect(validateGuess(state, actorId, guess).valid).toBe(true);
      state = applyGuess(state, actorId, guess).state;
    }

    expect(state.phase).toBe('finished');
    expect(state.completedSets).toHaveLength(TOTAL_SETS);
    const totalScore = state.players.reduce((sum, p) => sum + p.score, 0);
    expect(totalScore).toBe(TOTAL_SETS);
    expect(state.players.every((p) => p.hand.length === 0)).toBe(true);
    expect(state.winnerIds.length).toBeGreaterThanOrEqual(1);
  });

  it('mendukung seluruh 5 level kesulitan bot (dongo s/d pinter_banget) dengan aksi sah dan batas memori sesuai level', () => {
    const state = makeBotLobby(4);
    state.phase = 'playing';
    state.currentTurnPlayerId = 'bot_0';
    state.players[0].hand = [
      { rank: '7', suit: 'spades' },
      { rank: 'A', suit: 'clubs' },
    ];
    state.players[1].hand = [{ rank: '7', suit: 'hearts' }];
    state.players[2].hand = [{ rank: 'A', suit: 'spades' }];
    state.players[3].hand = [{ rank: '7', suit: 'diamonds' }];

    // Log lama (12 aksi yang lalu) mencatat bot_1 mengambil 7 Hati
    state.actionLog = [
      {
        id: 'old_hit',
        type: 'guess_hit',
        actorId: 'bot_1',
        targetId: 'bot_3',
        rank: '7',
        suit: 'hearts',
        hit: true,
        message: 'old hit',
        timestamp: 1000,
      },
      ...Array.from({ length: 12 }, (_, idx) => ({
        id: `filler_${idx}`,
        type: 'guess_miss' as const,
        actorId: 'bot_2',
        targetId: 'bot_3',
        rank: '2' as const,
        suit: 'clubs' as const,
        hit: false,
        message: 'filler',
        timestamp: 1100 + idx,
      })),
    ];

    const sanitized = sanitizeGameStateForPlayer(state, 'bot_0');

    // Dongo punya memoryWindow = 0 (tidak mengingat apa pun dari log)
    expect(buildBotPublicMemory(sanitized, 0).knownCardOwners.size).toBe(0);
    // Agak bego punya memoryWindow = 8 (lupa aksi 12 giliran lalu)
    expect(buildBotPublicMemory(sanitized, 8).knownCardOwners.size).toBe(0);
    // Pinter banget punya memoryWindow = Infinity (masih ingat 100%)
    expect(buildBotPublicMemory(sanitized, Infinity).knownCardOwners.get('7:hearts')).toBe(
      'bot_1'
    );

    // Semua 5 level harus selalu menghasilkan tebakan yang 100% sah secara aturan
    for (const difficulty of BOT_DIFFICULTIES) {
      const plan = planBotGuess(sanitized, createSeededRng(42), difficulty);
      expect(validateGuess(state, 'bot_0', plan.action).valid).toBe(true);
      expect(
        pickBotThoughtMessage('thinking', plan.confidence, 0, () => 0.3, difficulty)
      ).toBeTruthy();
    }
  });
});
