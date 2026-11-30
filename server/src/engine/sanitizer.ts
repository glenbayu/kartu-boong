import { DEFAULT_BOT_DIFFICULTY } from '../../../shared/constants.js';
import type {
  BotActivity,
  BotDifficulty,
  ChatMessage,
  ClientGameState,
  ClientHompimpaState,
  PublicPlayer,
  ServerGameState,
  ServerUrlsInfo,
} from '../../../shared/types.js';
import { sortHand } from './deck.js';

const DEFAULT_SERVER_URLS: ServerUrlsInfo = {
  local: 'http://localhost:3000',
  lan: [],
};

export function sanitizeGameStateForPlayer(
  state: ServerGameState,
  viewerPlayerId: string | null,
  serverUrls: ServerUrlsInfo = DEFAULT_SERVER_URLS,
  botActivity: BotActivity | null = null,
  chatMessages: readonly ChatMessage[] = [],
  defaultBotDifficulty: BotDifficulty = DEFAULT_BOT_DIFFICULTY,
  idleTurnDeadlineAt: number | null = null
): ClientGameState {
  const viewer = viewerPlayerId
    ? state.players.find((p) => p.id === viewerPlayerId) ?? null
    : null;

  const players: PublicPlayer[] = state.players
    .slice()
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((player) => ({
      id: player.id,
      name: player.name,
      isBot: player.isBot,
      ...(player.isBot
        ? { botDifficulty: player.botDifficulty ?? defaultBotDifficulty }
        : {}),
      isHost: player.isHost,
      isConnected: player.isConnected,
      disconnectedAt: player.disconnectedAt,
      seatIndex: player.seatIndex,
      cardCount: player.hand.length,
      score: player.score,
      completedRanks: [...player.completedRanks],
    }));

  let hompimpa: ClientHompimpaState | null = null;
  if (state.hompimpa) {
    const myChoice =
      viewer && state.hompimpa.pendingChoices[viewer.id]
        ? state.hompimpa.pendingChoices[viewer.id]
        : null;

    hompimpa = {
      roundNumber: state.hompimpa.roundNumber,
      mode: state.hompimpa.mode,
      contenders: [...state.hompimpa.contenders],
      eliminatedIds: [...state.hompimpa.eliminatedIds],
      submittedPlayerIds: Object.keys(state.hompimpa.pendingChoices),
      myChoice,
      lastRound: state.hompimpa.lastRound
        ? {
            ...state.hompimpa.lastRound,
            contenders: [...state.hompimpa.lastRound.contenders],
            choices: { ...state.hompimpa.lastRound.choices },
            eliminatedIds: [...state.hompimpa.lastRound.eliminatedIds],
            survivingIds: [...state.hompimpa.lastRound.survivingIds],
          }
        : null,
      history: state.hompimpa.history.map((record) => ({
        ...record,
        contenders: [...record.contenders],
        choices: { ...record.choices },
        eliminatedIds: [...record.eliminatedIds],
        survivingIds: [...record.survivingIds],
      })),
      winnerId: state.hompimpa.winnerId,
    };
  }

  return {
    roomId: state.roomId,
    roomCode: state.roomCode,
    mode: state.mode,
    phase: state.phase,
    meId: viewer?.id ?? null,
    myHand: viewer ? sortHand(viewer.hand) : [],
    players,
    completedSets: state.completedSets.map((set) => ({ ...set })),
    hompimpa,
    currentTurnPlayerId: state.currentTurnPlayerId,
    streakCount: state.streakCount,
    lastGuessResult: state.lastGuessResult ? { ...state.lastGuessResult } : null,
    botActivity: botActivity ? { ...botActivity } : null,
    defaultBotDifficulty,
    chatMessages: chatMessages.map((msg) => ({ ...msg })),
    winnerIds: [...state.winnerIds],
    actionLog: state.actionLog.map((entry) => ({ ...entry })),
    turnNumber: state.turnNumber,
    activeEvent: state.activeEvent
      ? {
          id: state.activeEvent.id,
          eventPlayerId: state.activeEvent.eventPlayerId,
          rank: state.activeEvent.rank,
          expiresAt: state.activeEvent.expiresAt,
          timeoutMs: state.activeEvent.timeoutMs,
        }
      : null,
    serverNow: Date.now(),
    idleTurnDeadlineAt,
    serverUrls: {
      local: serverUrls.local,
      lan: [...serverUrls.lan],
    },
  };
}
