import {
  formatCardLabel,
  MYSTERY_EVENT_CHANCE,
  MYSTERY_EVENT_COOLDOWN_TURNS,
  MYSTERY_EVENT_MIN_CARDS_REMAINING,
  MYSTERY_EVENT_MIN_TURNS,
  MYSTERY_EVENT_TIMEOUT_MS,
  TOTAL_SETS,
} from '../../../shared/constants.js';
import type {
  ActionLogEntry,
  ServerGameState,
  ServerMysteryEvent,
  ServerPlayer,
  Suit,
} from '../../../shared/types.js';
import { extractCompletedQuartets, sortHand } from './deck.js';
import { computeWinnerIds, GameRuleError, pruneGuessLog } from './gameEngine.js';

export interface MysteryEventOptions {
  rng?: () => number;
  now?: () => number;
}

let eventCounter = 0;

function nextEventId(prefix: string, timestamp: number): string {
  eventCounter = (eventCounter + 1) % 1_000_000;
  return `${prefix}_${timestamp.toString(36)}_${eventCounter.toString(36)}`;
}

function pickRandom<T>(items: readonly T[], rng: () => number): T {
  const index = Math.min(items.length - 1, Math.max(0, Math.floor(rng() * items.length)));
  return items[index];
}

function clonePlayers(players: readonly ServerPlayer[]): ServerPlayer[] {
  return players.map((player) => ({
    ...player,
    hand: player.hand.map((card) => ({ ...card })),
    completedRanks: [...player.completedRanks],
  }));
}

function totalCards(players: readonly ServerPlayer[]): number {
  return players.reduce((sum, player) => sum + player.hand.length, 0);
}

/**
 * Mengundi "Kartu Misterius" di awal giliran baru.
 *
 * Kartu diambil dari tangan lawan acak; angka-nya dibuka, simbolnya
 * disembunyikan. Mengembalikan state yang sama bila tidak ada event.
 */
export function maybeCreateMysteryEvent(
  state: ServerGameState,
  options: MysteryEventOptions = {}
): ServerGameState {
  if (state.phase !== 'playing' || state.activeEvent) return state;

  const now = options.now ?? Date.now;
  const rng = options.rng ?? Math.random;

  if (state.turnNumber < MYSTERY_EVENT_MIN_TURNS) return state;
  if (state.turnNumber - state.lastEventTurn < MYSTERY_EVENT_COOLDOWN_TURNS) {
    return state;
  }

  const playersWithCards = state.players.filter((player) => player.hand.length > 0);
  // Event harus memberi kesempatan nyata untuk pemain yang sedang online;
  // bot tidak dipilih sebagai penjawab karena mereka akan auto-menjawab.
  const eligibleEventPlayers = playersWithCards.filter(
    (player) => !player.isBot && player.isConnected
  );
  if (eligibleEventPlayers.length === 0 || playersWithCards.length < 2) return state;
  if (totalCards(playersWithCards) < MYSTERY_EVENT_MIN_CARDS_REMAINING) return state;

  if (rng() >= MYSTERY_EVENT_CHANCE) return state;

  const eventPlayer = pickRandom(eligibleEventPlayers, rng);
  const donors = playersWithCards.filter((player) => player.id !== eventPlayer.id);
  if (donors.length === 0) return state;

  const donor = pickRandom(donors, rng);
  const card = pickRandom(donor.hand, rng);
  const timestamp = now();
  const seconds = Math.round(MYSTERY_EVENT_TIMEOUT_MS / 1000);

  const event: ServerMysteryEvent = {
    id: nextEventId('event', timestamp),
    eventPlayerId: eventPlayer.id,
    donorId: donor.id,
    rank: card.rank,
    suit: card.suit,
    expiresAt: timestamp + MYSTERY_EVENT_TIMEOUT_MS,
    timeoutMs: MYSTERY_EVENT_TIMEOUT_MS,
  };

  const actionLog: ActionLogEntry[] = [
    ...state.actionLog,
    {
      id: nextEventId('log', timestamp),
      type: 'event_start',
      actorId: eventPlayer.id,
      // targetId sengaja tidak diisi: identitas donor baru dibuka setelah dijawab.
      rank: card.rank,
      message: `Kartu Misterius menghampiri ${eventPlayer.name}: angka ${card.rank}! Tebak simbolnya dalam ${seconds} detik.`,
      timestamp,
    },
  ];

  return { ...state, activeEvent: event, actionLog };
}

/**
 * Menyelesaikan event: benar = kartu pindah, salah/timeout = kartu tetap.
 * `suit === null` dipakai untuk timeout atau pemain yang terputus.
 */
export function resolveMysteryEvent(
  state: ServerGameState,
  playerId: string,
  suit: Suit | null,
  options: MysteryEventOptions = {}
): { state: ServerGameState; hit: boolean; timedOut: boolean } {
  const event = state.activeEvent;
  if (!event) {
    throw new GameRuleError('Tidak ada Kartu Misterius yang aktif.');
  }
  if (event.eventPlayerId !== playerId) {
    throw new GameRuleError('Kartu Misterius ini bukan untukmu.');
  }
  if (state.phase !== 'playing') {
    throw new GameRuleError('Permainan tidak sedang berlangsung.');
  }

  const now = options.now ?? Date.now;
  const timestamp = now();
  const timedOut = suit === null || timestamp >= event.expiresAt;
  const submittedSuit = timedOut ? null : suit;
  const hit = submittedSuit !== null && submittedSuit === event.suit;

  const players = clonePlayers(state.players);
  const actor = players.find((player) => player.id === event.eventPlayerId);
  const donor = players.find((player) => player.id === event.donorId);
  const completedSets = state.completedSets.map((set) => ({ ...set }));
  const actionLog: ActionLogEntry[] = [...state.actionLog];

  const actorName = actor?.name ?? 'Pemain';
  const donorName = donor?.name ?? 'Lawan';

  let phase: ServerGameState['phase'] = state.phase;
  let currentTurnPlayerId = state.currentTurnPlayerId;
  let winnerIds = [...state.winnerIds];

  if (hit && actor && donor) {
    const cardIndex = donor.hand.findIndex(
      (card) => card.rank === event.rank && card.suit === event.suit
    );
    if (cardIndex !== -1) {
      const [takenCard] = donor.hand.splice(cardIndex, 1);
      actor.hand = sortHand([...actor.hand, takenCard]);
    }

    actionLog.push({
      id: nextEventId('log', timestamp),
      type: 'event_hit',
      actorId: actor.id,
      targetId: donor.id,
      rank: event.rank,
      suit: event.suit,
      hit: true,
      message: `${actorName} menebak ${formatCardLabel(
        event.rank,
        event.suit
      )} → BENAR! Kartu diambil dari ${donorName}.`,
      timestamp,
    });

    const { remainingHand, completedRanks } = extractCompletedQuartets(actor.hand);
    actor.hand = remainingHand;

    for (const rank of completedRanks) {
      actor.score += 1;
      actor.completedRanks.push(rank);
      completedSets.push({ rank, ownerId: actor.id, completedAt: timestamp });
      actionLog.push({
        id: nextEventId('log', timestamp),
        type: 'quartet_completed',
        actorId: actor.id,
        rank,
        message: `${actorName} melengkapi kwartet angka ${rank}! (+1 poin)`,
        timestamp,
      });
    }

    if (completedSets.length >= TOTAL_SETS || totalCards(players) === 0) {
      phase = 'finished';
      currentTurnPlayerId = null;
      winnerIds = computeWinnerIds(players);
      const winnerNames = players
        .filter((player) => winnerIds.includes(player.id))
        .map((player) => player.name)
        .join(', ');
      const topScore = players.find((player) => player.id === winnerIds[0])?.score ?? 0;

      actionLog.push({
        id: nextEventId('log', timestamp),
        type: 'game_finished',
        message:
          winnerIds.length > 1
            ? `Permainan selesai! Seri dengan ${topScore} poin: ${winnerNames}.`
            : `Permainan selesai! ${winnerNames} menang dengan ${topScore} poin!`,
        timestamp,
      });
    }
  } else {
    const guessLabel = submittedSuit
      ? formatCardLabel(event.rank, submittedSuit)
      : null;

    actionLog.push({
      id: nextEventId('log', timestamp),
      type: 'event_miss',
      actorId: actor?.id ?? event.eventPlayerId,
      targetId: event.donorId,
      rank: event.rank,
      ...(submittedSuit ? { suit: submittedSuit } : {}),
      hit: false,
      message:
        timedOut || !guessLabel
          ? `Waktu habis! ${actorName} tidak menjawab. Kartu angka ${event.rank} tetap di ${donorName}.`
          : `${actorName} menebak ${guessLabel} → salah. Kartu tetap di ${donorName}.`,
      timestamp,
    });
  }

  return {
    hit,
    timedOut,
    state: {
      ...state,
      phase,
      players,
      completedSets,
      currentTurnPlayerId,
      winnerIds,
      actionLog: pruneGuessLog(actionLog),
      activeEvent: null,
      lastEventTurn: state.turnNumber,
    },
  };
}
