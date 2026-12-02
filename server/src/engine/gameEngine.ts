import {
  formatCardLabel,
  MAX_GUESS_LOG_ENTRIES,
  TOTAL_SETS,
} from '../../../shared/constants.js';
import type {
  ActionLogEntry,
  Card,
  CompletedSet,
  GameModeId,
  GuessAction,
  GuessResult,
  HompimpaOrSuitChoice,
  HompimpaRoundRecord,
  Rank,
  ServerGameState,
  ServerPlayer,
} from '../../../shared/types.js';
import { extractCompletedQuartets, shuffleDeck, sortHand } from './deck.js';
import {
  createHompimpaState,
  isValidHompimpaChoice,
  resolveHompimpaRound,
} from './hompimpa.js';
import { getRuleset, type GuessValidationResult } from './rules.js';

export class GameRuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GameRuleError';
  }
}

let logSequence = 0;

function nextId(prefix: string, timestamp: number): string {
  logSequence = (logSequence + 1) % 1_000_000;
  return `${prefix}_${timestamp}_${logSequence}`;
}

function clonePlayers(players: readonly ServerPlayer[]): ServerPlayer[] {
  return players.map((p) => ({
    ...p,
    hand: p.hand.map((c) => ({ ...c })),
    completedRanks: [...p.completedRanks],
  }));
}

/**
 * Keeps only the newest MAX_GUESS_LOG_ENTRIES guess/event entries (hit/miss).
 * Non-guess entries (game start, hompimpa, quartet, skipped turns, finish)
 * are preserved so the table notes stay readable.
 */
export function pruneGuessLog(entries: readonly ActionLogEntry[]): ActionLogEntry[] {
  let guessCount = 0;
  const keep = new Array<boolean>(entries.length).fill(true);

  for (let i = entries.length - 1; i >= 0; i--) {
    const { type } = entries[i];
    if (
      type !== 'guess_hit' &&
      type !== 'guess_miss' &&
      type !== 'event_hit' &&
      type !== 'event_miss'
    ) {
      continue;
    }
    guessCount++;
    if (guessCount > MAX_GUESS_LOG_ENTRIES) {
      keep[i] = false;
    }
  }

  if (guessCount <= MAX_GUESS_LOG_ENTRIES) {
    return [...entries];
  }

  return entries.filter((_, index) => keep[index]);
}

export function createInitialLobbyState(
  roomId: string,
  roomCode: string,
  mode: GameModeId = 'classic'
): ServerGameState {
  return {
    roomId,
    roomCode,
    mode,
    phase: 'lobby',
    players: [],
    completedSets: [],
    hompimpa: null,
    currentTurnPlayerId: null,
    streakCount: 0,
    lastGuessResult: null,
    winnerIds: [],
    actionLog: [],
    turnNumber: 0,
    activeEvent: null,
    lastEventTurn: 0,
    capsa: null,
  };
}

export function computeWinnerIds(players: readonly ServerPlayer[]): string[] {
  if (players.length === 0) return [];
  const maxScore = Math.max(...players.map((p) => p.score));
  return players.filter((p) => p.score === maxScore).map((p) => p.id);
}

export function getNextActivePlayerId(
  players: readonly ServerPlayer[],
  fromPlayerId: string
): { nextPlayerId: string | null; skippedPlayerIds: string[] } {
  if (players.length === 0) {
    return { nextPlayerId: null, skippedPlayerIds: [] };
  }

  const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const startIdx = ordered.findIndex((p) => p.id === fromPlayerId);
  if (startIdx === -1) {
    const firstActive = ordered.find((p) => p.hand.length > 0);
    return { nextPlayerId: firstActive?.id ?? null, skippedPlayerIds: [] };
  }

  const skippedPlayerIds: string[] = [];
  for (let offset = 1; offset <= ordered.length; offset++) {
    const candidate = ordered[(startIdx + offset) % ordered.length];
    if (candidate.hand.length > 0) {
      return { nextPlayerId: candidate.id, skippedPlayerIds };
    }
    if (candidate.id !== fromPlayerId) {
      skippedPlayerIds.push(candidate.id);
    }
  }

  return { nextPlayerId: null, skippedPlayerIds };
}

export interface StartGameOptions {
  rng?: () => number;
  deck?: Card[];
  now?: () => number;
}

export function startGame(
  state: ServerGameState,
  options: StartGameOptions = {}
): ServerGameState {
  const ruleset = getRuleset(state.mode);
  const now = options.now ?? Date.now;

  if (state.phase !== 'lobby' && state.phase !== 'finished') {
    throw new GameRuleError('Permainan sedang berlangsung.');
  }

  if (state.players.length < ruleset.minPlayers) {
    throw new GameRuleError(
      `Minimal ${ruleset.minPlayers} pemain diperlukan untuk memulai permainan.`
    );
  }

  if (state.players.length > ruleset.maxPlayers) {
    throw new GameRuleError(
      `Maksimal ${ruleset.maxPlayers} pemain diperbolehkan dalam satu permainan.`
    );
  }

  const players = clonePlayers(state.players)
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((p, index) => ({
      ...p,
      seatIndex: index,
      hand: [] as Card[],
      score: 0,
      completedRanks: [] as Rank[],
    }));

  const deck = options.deck
    ? options.deck.map((c) => ({ ...c }))
    : shuffleDeck(ruleset.createDeck(), options.rng);

  for (let i = 0; i < deck.length; i++) {
    players[i % players.length].hand.push(deck[i]);
  }

  const timestamp = now();
  const actionLog: ActionLogEntry[] = [
    {
      id: nextId('log', timestamp),
      type: 'game_start',
      message: `Permainan dimulai! ${deck.length} kartu dibagikan kepada ${players.length} pemain.`,
      timestamp,
    },
  ];

  const completedSets: CompletedSet[] = [];

  for (const player of players) {
    const { remainingHand, completedRanks } = extractCompletedQuartets(player.hand);
    player.hand = remainingHand;

    for (const rank of completedRanks) {
      player.score += 1;
      player.completedRanks.push(rank);
      completedSets.push({
        rank,
        ownerId: player.id,
        completedAt: timestamp,
        duringDeal: true,
      });
      actionLog.push({
        id: nextId('log', timestamp),
        type: 'deal_quartet',
        actorId: player.id,
        rank,
        message: `${player.name} langsung mendapatkan kwartet angka ${rank} saat pembagian! (+1 poin)`,
        timestamp,
      });
    }
  }

  const totalRemainingCards = players.reduce((sum, p) => sum + p.hand.length, 0);
  if (completedSets.length >= TOTAL_SETS || totalRemainingCards === 0) {
    const winnerIds = computeWinnerIds(players);
    const winnerNames = players
      .filter((p) => winnerIds.includes(p.id))
      .map((p) => p.name)
      .join(', ');

    actionLog.push({
      id: nextId('log', timestamp),
      type: 'game_finished',
      message:
        winnerIds.length > 1
          ? `Permainan selesai! Hasil seri antara: ${winnerNames}.`
          : `Permainan selesai! Pemenang: ${winnerNames}.`,
      timestamp,
    });

    return {
      ...state,
      phase: 'finished',
      players,
      completedSets,
      hompimpa: null,
      currentTurnPlayerId: null,
      streakCount: 0,
      lastGuessResult: null,
      winnerIds,
      actionLog,
      turnNumber: 0,
      activeEvent: null,
      lastEventTurn: 0,
      capsa: null,
    };
  }

  const hompimpa = createHompimpaState(players.map((p) => p.id));

  return {
    ...state,
    phase: 'hompimpa',
    players,
    completedSets,
    hompimpa,
    currentTurnPlayerId: null,
    streakCount: 0,
    lastGuessResult: null,
    winnerIds: [],
    actionLog,
    turnNumber: 0,
    activeEvent: null,
    lastEventTurn: 0,
    capsa: null,
  };
}

export function submitHompimpaChoice(
  state: ServerGameState,
  playerId: string,
  choice: HompimpaOrSuitChoice,
  now: () => number = Date.now
): {
  state: ServerGameState;
  roundResolved: boolean;
  roundRecord: HompimpaRoundRecord | null;
} {
  if (state.phase !== 'hompimpa' || !state.hompimpa) {
    throw new GameRuleError('Permainan tidak sedang berada di fase Hompimpa.');
  }

  const hompimpa = state.hompimpa;
  if (!hompimpa.contenders.includes(playerId)) {
    throw new GameRuleError('Kamu bukan peserta aktif di ronde Hompimpa ini.');
  }

  if (hompimpa.pendingChoices[playerId]) {
    throw new GameRuleError('Kamu sudah menentukan pilihan untuk ronde ini.');
  }

  if (!isValidHompimpaChoice(hompimpa.mode, choice)) {
    throw new GameRuleError(
      hompimpa.mode === 'hompimpa'
        ? 'Pilihan Hompimpa harus Putih atau Hitam.'
        : 'Pilihan Suit harus Batu, Gunting, atau Kertas.'
    );
  }

  const updatedHompimpa = {
    ...hompimpa,
    pendingChoices: {
      ...hompimpa.pendingChoices,
      [playerId]: choice,
    },
  };

  const allSubmitted = updatedHompimpa.contenders.every(
    (id) => updatedHompimpa.pendingChoices[id] !== undefined
  );

  if (!allSubmitted) {
    return {
      state: {
        ...state,
        hompimpa: updatedHompimpa,
      },
      roundResolved: false,
      roundRecord: null,
    };
  }

  const playerNames = new Map(state.players.map((p) => [p.id, p.name]));
  const { state: resolvedHompimpa, roundRecord } = resolveHompimpaRound(
    updatedHompimpa,
    playerNames
  );
  const timestamp = now();

  const actionLog: ActionLogEntry[] = [
    ...state.actionLog,
    {
      id: nextId('log', timestamp),
      type: 'hompimpa_round',
      message: roundRecord.summary,
      timestamp,
    },
  ];

  if (!resolvedHompimpa.winnerId) {
    return {
      state: {
        ...state,
        hompimpa: resolvedHompimpa,
        actionLog,
      },
      roundResolved: true,
      roundRecord,
    };
  }

  const winner = state.players.find((p) => p.id === resolvedHompimpa.winnerId);
  let firstTurnPlayerId: string | null = resolvedHompimpa.winnerId;

  if (winner && winner.hand.length === 0) {
    const { nextPlayerId, skippedPlayerIds } = getNextActivePlayerId(
      state.players,
      winner.id
    );
    actionLog.push({
      id: nextId('log', timestamp),
      type: 'turn_skipped',
      actorId: winner.id,
      message: `${winner.name} menang Hompimpa, tetapi kartunya sudah habis sehingga gilirannya dilewati.`,
      timestamp,
    });
    for (const skippedId of skippedPlayerIds) {
      const skipped = state.players.find((p) => p.id === skippedId);
      if (skipped) {
        actionLog.push({
          id: nextId('log', timestamp),
          type: 'turn_skipped',
          actorId: skipped.id,
          message: `Giliran ${skipped.name} dilewati karena kartunya sudah habis.`,
          timestamp,
        });
      }
    }
    firstTurnPlayerId = nextPlayerId;
  }

  const firstPlayer = state.players.find((p) => p.id === firstTurnPlayerId);
  if (firstPlayer) {
    actionLog.push({
      id: nextId('log', timestamp),
      type: 'hompimpa_winner',
      actorId: firstPlayer.id,
      message: `${firstPlayer.name} memulai giliran menebak pertama!`,
      timestamp,
    });
  }

  return {
    state: {
      ...state,
      phase: 'playing',
      hompimpa: resolvedHompimpa,
      currentTurnPlayerId: firstTurnPlayerId,
      streakCount: 0,
      turnNumber: 1,
      actionLog,
    },
    roundResolved: true,
    roundRecord,
  };
}

export function validateGuess(
  state: ServerGameState,
  actorId: string,
  action: GuessAction
): GuessValidationResult {
  const ruleset = getRuleset(state.mode);
  return ruleset.validateGuess(state, actorId, action);
}

export function applyGuess(
  state: ServerGameState,
  actorId: string,
  action: GuessAction,
  now: () => number = Date.now
): { state: ServerGameState; result: GuessResult } {
  const ruleset = getRuleset(state.mode);
  const validation = ruleset.validateGuess(state, actorId, action);
  if (!validation.valid) {
    throw new GameRuleError(validation.error ?? 'Tebakan tidak valid.');
  }

  const players = clonePlayers(state.players);
  const actor = players.find((p) => p.id === actorId)!;
  const target = players.find((p) => p.id === action.targetPlayerId)!;
  const timestamp = now();
  const cardLabel = formatCardLabel(action.rank, action.suit);
  const actionLog: ActionLogEntry[] = [...state.actionLog];
  const completedSets: CompletedSet[] = state.completedSets.map((s) => ({ ...s }));

  const resolution = ruleset.resolveGuess(state, actorId, action);
  let completedSetRank: GuessResult['completedSetRank'] = null;
  let nextTurnPlayerId: string | null = null;
  let streakCount = state.streakCount;
  let phase = state.phase;
  let winnerIds = [...state.winnerIds];

  if (resolution.hit && resolution.transferCard) {
    const cardIdx = target.hand.findIndex(
      (c) => c.rank === action.rank && c.suit === action.suit
    );
    if (cardIdx !== -1) {
      const [takenCard] = target.hand.splice(cardIdx, 1);
      actor.hand = sortHand([...actor.hand, takenCard]);
    }

    actionLog.push({
      id: nextId('log', timestamp),
      type: 'guess_hit',
      actorId: actor.id,
      targetId: target.id,
      rank: action.rank,
      suit: action.suit,
      hit: true,
      message: `${actor.name} menebak ${cardLabel} milik ${target.name} → BENAR! Kartu berpindah.`,
      timestamp,
    });

    const { remainingHand, completedRanks } = extractCompletedQuartets(actor.hand);
    actor.hand = remainingHand;

    for (const rank of completedRanks) {
      completedSetRank = rank;
      actor.score += 1;
      actor.completedRanks.push(rank);
      completedSets.push({
        rank,
        ownerId: actor.id,
        completedAt: timestamp,
      });
      actionLog.push({
        id: nextId('log', timestamp),
        type: 'quartet_completed',
        actorId: actor.id,
        rank,
        message: `${actor.name} melengkapi kwartet angka ${rank}! (+1 poin)`,
        timestamp,
      });
    }

    const totalRemainingCards = players.reduce((sum, p) => sum + p.hand.length, 0);
    if (completedSets.length >= TOTAL_SETS || totalRemainingCards === 0) {
      phase = 'finished';
      nextTurnPlayerId = null;
      streakCount = 0;
      winnerIds = computeWinnerIds(players);

      const winnerNames = players
        .filter((p) => winnerIds.includes(p.id))
        .map((p) => p.name)
        .join(', ');
      const topScore = players.find((p) => p.id === winnerIds[0])?.score ?? 0;

      actionLog.push({
        id: nextId('log', timestamp),
        type: 'game_finished',
        message:
          winnerIds.length > 1
            ? `Permainan selesai! Seri dengan ${topScore} poin: ${winnerNames}.`
            : `Permainan selesai! ${winnerNames} menang dengan ${topScore} poin!`,
        timestamp,
      });
    } else if (resolution.keepTurnOnHit && actor.hand.length > 0) {
      nextTurnPlayerId = actor.id;
      streakCount = state.streakCount + 1;
    } else {
      const { nextPlayerId, skippedPlayerIds } = getNextActivePlayerId(
        players,
        actor.id
      );
      actionLog.push({
        id: nextId('log', timestamp),
        type: 'turn_skipped',
        actorId: actor.id,
        message: `Kartu ${actor.name} sudah habis! Giliran berpindah ke ${
          players.find((p) => p.id === nextPlayerId)?.name ?? '-'
        }.`,
        timestamp,
      });
      for (const skippedId of skippedPlayerIds) {
        const skipped = players.find((p) => p.id === skippedId);
        if (skipped) {
          actionLog.push({
            id: nextId('log', timestamp),
            type: 'turn_skipped',
            actorId: skipped.id,
            message: `Giliran ${skipped.name} dilewati karena kartunya sudah habis.`,
            timestamp,
          });
        }
      }
      nextTurnPlayerId = nextPlayerId;
      streakCount = 0;
    }
  } else {
    const { nextPlayerId, skippedPlayerIds } = getNextActivePlayerId(
      players,
      actor.id
    );
    const nextPlayer = players.find((p) => p.id === nextPlayerId);

    actionLog.push({
      id: nextId('log', timestamp),
      type: 'guess_miss',
      actorId: actor.id,
      targetId: target.id,
      rank: action.rank,
      suit: action.suit,
      hit: false,
      message: `${actor.name} menebak ${cardLabel} milik ${target.name} → SALAH! Giliran berpindah ke ${
        nextPlayer?.name ?? '-'
      }.`,
      timestamp,
    });

    for (const skippedId of skippedPlayerIds) {
      const skipped = players.find((p) => p.id === skippedId);
      if (skipped) {
        actionLog.push({
          id: nextId('log', timestamp),
          type: 'turn_skipped',
          actorId: skipped.id,
          message: `Giliran ${skipped.name} dilewati karena kartunya sudah habis.`,
          timestamp,
        });
      }
    }

    nextTurnPlayerId = nextPlayerId;
    streakCount = 0;
  }

  const result: GuessResult = {
    id: nextId('guess', timestamp),
    actorId: actor.id,
    targetPlayerId: target.id,
    rank: action.rank,
    suit: action.suit,
    hit: resolution.hit,
    completedSetRank,
    nextTurnPlayerId,
    gameFinished: phase === 'finished',
    timestamp,
  };

  return {
    result,
    state: {
      ...state,
      phase,
      players,
      completedSets,
      currentTurnPlayerId: nextTurnPlayerId,
      streakCount,
      lastGuessResult: result,
      winnerIds,
      actionLog: pruneGuessLog(actionLog),
      turnNumber: state.turnNumber + 1,
    },
  };
}
