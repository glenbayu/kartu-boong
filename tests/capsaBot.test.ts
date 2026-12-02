import { describe, expect, it } from 'vitest';
import { validateCapsaMove } from '../shared/capsa.js';
import { BOT_DIFFICULTIES } from '../shared/constants.js';
import type { Card, ServerGameState, ServerPlayer } from '../shared/types.js';
import {
  pickCapsaBotThoughtMessage,
  planCapsaBotMove,
} from '../server/src/ai/capsaBot.js';
import {
  applyCapsaDiscardThrees,
  applyCapsaPass,
  applyCapsaPlay,
  startCapsaGame,
} from '../server/src/engine/capsaEngine.js';
import { createInitialLobbyState } from '../server/src/engine/gameEngine.js';
import { sanitizeGameStateForPlayer } from '../server/src/engine/sanitizer.js';

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeBotCapsaLobby(difficulties = BOT_DIFFICULTIES.slice(0, 4)): ServerGameState {
  const lobby = createInitialLobbyState('room_capsa_bot', 'CBOT', 'capsa_banting');
  lobby.players = Array.from({ length: 4 }, (_, idx): ServerPlayer => ({
    id: `bot_${idx}`,
    name: `Bot ${idx + 1}`,
    isBot: true,
    botDifficulty: difficulties[idx % difficulties.length],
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

describe('Capsa Banting AI Bot — 5 Level Kesulitan', () => {
  it('seluruh 5 level kesulitan selalu memilih aksi legal pada giliran pembuka setelah buang 3, respon Single 2, dan patuh aturan larangan sisa 2', () => {
    const rng = createSeededRng(123456);
    let started = startCapsaGame(makeBotCapsaLobby(), { rng });
    for (const pid of [...(started.capsa?.openingThrees?.pendingPlayerIds ?? [])]) {
      started = applyCapsaDiscardThrees(started, pid).state;
    }
    const openerId = started.currentTurnPlayerId!;

    for (const diff of BOT_DIFFICULTIES) {
      const sanitized = sanitizeGameStateForPlayer(started, openerId);
      const plan = planCapsaBotMove(sanitized, createSeededRng(77), diff);
      expect(plan.type).toBe('play');
      if (plan.type === 'play') {
        const check = validateCapsaMove(sanitized.myHand, plan.cards, started.capsa!);
        expect(check.valid).toBe(true);
      }
      expect(pickCapsaBotThoughtMessage('thinking', plan, true, () => 0.4, diff)).toBeTruthy();
    }

    // Skenario respon terhadap Single 2♠ saat bot memegang Bom 4×7 + 1 kartu lain (hampir menang!)
    const bombState = createInitialLobbyState('room_bomb', 'BOMB', 'capsa_banting');
    bombState.phase = 'playing';
    bombState.turnNumber = 10;
    bombState.currentTurnPlayerId = 'bot_0';
    const makeBot = (id: string, seatIndex: number, hand: Card[]): ServerPlayer => ({
      id,
      name: id,
      isBot: true,
      isHost: seatIndex === 0,
      isConnected: true,
      disconnectedAt: null,
      seatIndex,
      hand,
      score: 0,
      completedRanks: [],
    });
    bombState.players = [
      makeBot('bot_0', 0, [
        { rank: '7', suit: 'diamonds' },
        { rank: '7', suit: 'clubs' },
        { rank: '7', suit: 'hearts' },
        { rank: '7', suit: 'spades' },
        { rank: 'A', suit: 'spades' },
      ]),
      makeBot('bot_1', 1, [{ rank: '9', suit: 'clubs' }]),
      makeBot('bot_2', 2, [{ rank: '10', suit: 'hearts' }]),
      makeBot('bot_3', 3, [{ rank: 'J', suit: 'diamonds' }]),
    ];
    bombState.capsa = {
      tablePlay: {
        id: 'tp_two',
        playerId: 'bot_3',
        combo: {
          kind: 'single',
          cards: [{ rank: '2', suit: 'spades' }],
          label: 'Single 2♠',
          primaryRank: '2',
          primarySuit: 'spades',
        },
        timestamp: 2000,
      },
      lastPlayPlayerId: 'bot_3',
      passedPlayerIds: [],
      mustIncludeCard: null,
      trickNumber: 4,
      finishOrder: [],
      dragonPlayerIds: [],
      openingThrees: null,
    };

    // Bot pinter_banget harus memilih mengebom 2♠ saat lawan tinggal 1 kartu!
    const sanitizedBomb = sanitizeGameStateForPlayer(bombState, 'bot_0');
    const smartPlan = planCapsaBotMove(sanitizedBomb, () => 0.5, 'pinter_banget');
    expect(smartPlan.type).toBe('play');
    if (smartPlan.type === 'play') {
      expect(smartPlan.combo.kind).toBe('bomb');
      expect(validateCapsaMove(sanitizedBomb.myHand, smartPlan.cards, bombState.capsa).valid).toBe(
        true
      );
    }

    // Skenario [7♠, 2♥] saat bot memegang kontrol -> wajib buang 2♥ lebih dulu!
    const twoLeadState = createInitialLobbyState('room_two_lead', 'TWOL', 'capsa_banting');
    twoLeadState.phase = 'playing';
    twoLeadState.turnNumber = 12;
    twoLeadState.currentTurnPlayerId = 'bot_0';
    twoLeadState.players = [
      makeBot('bot_0', 0, [
        { rank: '7', suit: 'spades' },
        { rank: '2', suit: 'hearts' },
      ]),
      makeBot('bot_1', 1, [{ rank: '9', suit: 'clubs' }]),
      makeBot('bot_2', 2, [{ rank: '10', suit: 'hearts' }]),
      makeBot('bot_3', 3, [{ rank: 'J', suit: 'diamonds' }]),
    ];
    twoLeadState.capsa = {
      tablePlay: null,
      lastPlayPlayerId: null,
      passedPlayerIds: [],
      mustIncludeCard: null,
      trickNumber: 5,
      finishOrder: [],
      dragonPlayerIds: [],
      openingThrees: null,
    };
    for (const diff of BOT_DIFFICULTIES) {
      const sanitizedTwo = sanitizeGameStateForPlayer(twoLeadState, 'bot_0');
      const plan = planCapsaBotMove(sanitizedTwo, () => 0.5, diff);
      expect(plan.type).toBe('play');
      if (plan.type === 'play') {
        expect(plan.cards).toEqual([{ rank: '2', suit: 'hearts' }]);
      }
    }
  });

  it('mampu memainkan simulasi penuh 4 bot lintas level kesulitan hingga selesai peringkat #1–#4 tanpa deadlock dan tanpa menyisakan kartu 2', () => {
    const seeds = [20261202, 999111, 424242];
    for (const seed of seeds) {
      const rng = createSeededRng(seed);
      let state = startCapsaGame(
        makeBotCapsaLobby(['dongo', 'agak_bego', 'agak_pinter', 'pinter_banget']),
        { rng }
      );

      for (const pid of [...(state.capsa?.openingThrees?.pendingPlayerIds ?? [])]) {
        state = applyCapsaDiscardThrees(state, pid).state;
      }

      let steps = 0;
      while (state.phase === 'playing' && steps < 600) {
        steps++;
        const actorId = state.currentTurnPlayerId!;
        const actor = state.players.find((p) => p.id === actorId)!;
        const sanitized = sanitizeGameStateForPlayer(state, actorId);
        const plan = planCapsaBotMove(sanitized, rng, actor.botDifficulty ?? 'agak_bego');

        if (plan.type === 'play') {
          state = applyCapsaPlay(state, actorId, plan.cards).state;
        } else {
          state = applyCapsaPass(state, actorId).state;
        }

        for (const p of state.players) {
          if (p.hand.length > 0 && state.phase === 'playing') {
            expect(p.hand.every((c) => c.rank === '2')).toBe(false);
          }
        }
      }

      expect(state.phase).toBe('finished');
      expect(state.capsa?.finishOrder).toHaveLength(4);
      expect(state.capsa?.finishOrder.map((r) => r.place)).toEqual([1, 2, 3, 4]);
      expect(state.winnerIds).toEqual([state.capsa?.finishOrder[0].playerId]);
    }
  });
});
