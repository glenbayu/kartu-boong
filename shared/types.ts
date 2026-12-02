import type { RANKS, SUITS } from './constants.js';

export type Rank = (typeof RANKS)[number];
export type Suit = (typeof SUITS)[number];

export interface Card {
  rank: Rank;
  suit: Suit;
}

export type GameModeId = 'classic' | 'capsa_banting';
export type GamePhase = 'lobby' | 'hompimpa' | 'playing' | 'finished';

export type CapsaComboKind =
  | 'single'
  | 'pair'
  | 'triple'
  | 'bomb'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush';

export interface CapsaCombo {
  kind: CapsaComboKind;
  cards: Card[];
  label: string;
  primaryRank: Rank;
  primarySuit: Suit;
}

export interface CapsaTablePlay {
  id: string;
  playerId: string;
  combo: CapsaCombo;
  timestamp: number;
}

export interface CapsaFinishRecord {
  playerId: string;
  place: 1 | 2 | 3 | 4;
  reason: 'empty_hand' | 'dragon' | 'last_standing';
  remainingCards?: Card[];
}

export interface CapsaOpeningThreesDrop {
  playerId: string;
  cards: Card[];
  timestamp: number;
}

export interface CapsaOpeningThreesState {
  pendingPlayerIds: string[];
  drops: CapsaOpeningThreesDrop[];
}

export interface CapsaState {
  tablePlay: CapsaTablePlay | null;
  lastPlayPlayerId: string | null;
  passedPlayerIds: string[];
  mustIncludeCard: Card | null;
  trickNumber: number;
  finishOrder: CapsaFinishRecord[];
  dragonPlayerIds: string[];
  openingThrees: CapsaOpeningThreesState | null;
}

export type HompimpaChoice = 'putih' | 'hitam';
export type SuitChoice = 'batu' | 'gunting' | 'kertas';
export type HompimpaOrSuitChoice = HompimpaChoice | SuitChoice;
export type HompimpaMode = 'hompimpa' | 'suit';

export interface HompimpaRoundRecord {
  roundNumber: number;
  mode: HompimpaMode;
  contenders: string[];
  choices: Record<string, HompimpaOrSuitChoice>;
  outcome: 'eliminated' | 'tie' | 'winner';
  eliminatedIds: string[];
  survivingIds: string[];
  winnerId?: string;
  summary: string;
}

export interface ServerHompimpaState {
  roundNumber: number;
  mode: HompimpaMode;
  contenders: string[];
  eliminatedIds: string[];
  pendingChoices: Record<string, HompimpaOrSuitChoice>;
  lastRound: HompimpaRoundRecord | null;
  history: HompimpaRoundRecord[];
  winnerId: string | null;
}

export interface ClientHompimpaState {
  roundNumber: number;
  mode: HompimpaMode;
  contenders: string[];
  eliminatedIds: string[];
  submittedPlayerIds: string[];
  myChoice: HompimpaOrSuitChoice | null;
  lastRound: HompimpaRoundRecord | null;
  history: HompimpaRoundRecord[];
  winnerId: string | null;
}

export interface CompletedSet {
  rank: Rank;
  ownerId: string;
  completedAt: number;
  duringDeal?: boolean;
}

export interface GuessAction {
  targetPlayerId: string;
  rank: Rank;
  suit: Suit;
}

export interface GuessResult {
  id: string;
  actorId: string;
  targetPlayerId: string;
  rank: Rank;
  suit: Suit;
  hit: boolean;
  completedSetRank: Rank | null;
  nextTurnPlayerId: string | null;
  gameFinished: boolean;
  timestamp: number;
}

export type ActionLogType =
  | 'game_start'
  | 'deal_quartet'
  | 'hompimpa_round'
  | 'hompimpa_winner'
  | 'guess_hit'
  | 'guess_miss'
  | 'quartet_completed'
  | 'turn_skipped'
  | 'game_finished'
  | 'event_start'
  | 'event_hit'
  | 'event_miss'
  | 'capsa_play'
  | 'capsa_pass'
  | 'capsa_bomb'
  | 'capsa_trick_reset'
  | 'capsa_finish'
  | 'capsa_dragon'
  | 'capsa_discard_threes'
  | 'system';

export interface ActionLogEntry {
  id: string;
  type: ActionLogType;
  message: string;
  timestamp: number;
  actorId?: string;
  targetId?: string;
  rank?: Rank;
  suit?: Suit;
  hit?: boolean;
  cards?: Card[];
  comboLabel?: string;
}

export type BotDifficulty =
  | 'dongo'
  | 'bego'
  | 'agak_bego'
  | 'agak_pinter'
  | 'pinter_banget';

export interface ServerPlayer {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  isHost: boolean;
  isConnected: boolean;
  disconnectedAt: number | null;
  seatIndex: number;
  hand: Card[];
  score: number;
  completedRanks: Rank[];
}

export interface PublicPlayer {
  id: string;
  name: string;
  isBot: boolean;
  botDifficulty?: BotDifficulty;
  isHost: boolean;
  isConnected: boolean;
  disconnectedAt: number | null;
  seatIndex: number;
  cardCount: number;
  score: number;
  completedRanks: Rank[];
}

export interface ServerGameState {
  roomId: string;
  roomCode: string;
  mode: GameModeId;
  phase: GamePhase;
  players: ServerPlayer[];
  completedSets: CompletedSet[];
  hompimpa: ServerHompimpaState | null;
  currentTurnPlayerId: string | null;
  streakCount: number;
  lastGuessResult: GuessResult | null;
  winnerIds: string[];
  actionLog: ActionLogEntry[];
  turnNumber: number;
  activeEvent: ServerMysteryEvent | null;
  lastEventTurn: number;
  capsa: CapsaState | null;
}

/**
 * Server-side shape of a "Kartu Misterius" event. `suit` and `donorId`
 * must never be sent to clients before the player answers.
 */
export interface ServerMysteryEvent {
  id: string;
  eventPlayerId: string;
  donorId: string;
  rank: Rank;
  suit: Suit;
  expiresAt: number;
  timeoutMs: number;
}

/** Safe event payload: only the rank and timing are public. */
export interface ClientMysteryEvent {
  id: string;
  eventPlayerId: string;
  rank: Rank;
  expiresAt: number;
  timeoutMs: number;
}

export interface ServerUrlsInfo {
  local: string;
  lan: string[];
}

export type BotActivityStage = 'reading' | 'thinking' | 'deciding';

export interface BotActivity {
  playerId: string;
  stage: BotActivityStage;
  message: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  isBot: boolean;
  text: string;
  timestamp: number;
}

export interface ClientGameState {
  roomId: string;
  roomCode: string;
  mode: GameModeId;
  phase: GamePhase;
  meId: string | null;
  myHand: Card[];
  players: PublicPlayer[];
  completedSets: CompletedSet[];
  hompimpa: ClientHompimpaState | null;
  currentTurnPlayerId: string | null;
  streakCount: number;
  lastGuessResult: GuessResult | null;
  botActivity: BotActivity | null;
  defaultBotDifficulty: BotDifficulty;
  chatMessages: ChatMessage[];
  winnerIds: string[];
  actionLog: ActionLogEntry[];
  turnNumber: number;
  activeEvent: ClientMysteryEvent | null;
  /** Waktu server saat state ini dibuat — dipakai untuk hitung mundur event. */
  serverNow: number;
  /** Batas waktu sebelum bot mengambil alih giliran pemain yang tidak aktif. */
  idleTurnDeadlineAt: number | null;
  capsa: CapsaState | null;
  serverUrls: ServerUrlsInfo;
}

export interface RoomSummary {
  roomId: string;
  roomCode: string;
  mode: GameModeId;
  hostName: string;
  playerCount: number;
  humanCount: number;
  botCount: number;
  maxPlayers: number;
  phase: GamePhase;
}

export interface SessionCredentials {
  roomId: string;
  roomCode: string;
  playerId: string;
  sessionToken: string;
  playerName: string;
}

export type AckResponse<T = undefined> = T extends undefined
  ? { ok: true } | { ok: false; error: string }
  : ({ ok: true } & T) | { ok: false; error: string };

export interface ClientToServerEvents {
  'rooms:list': (cb: (res: AckResponse<{ rooms: RoomSummary[]; serverUrls: ServerUrlsInfo }>) => void) => void;
  'room:create': (
    payload: { playerName: string; initialBots?: number; mode?: GameModeId },
    cb: (res: AckResponse<{ session: SessionCredentials; state: ClientGameState }>) => void
  ) => void;
  'room:join': (
    payload: { roomCode: string; playerName: string },
    cb: (res: AckResponse<{ session: SessionCredentials; state: ClientGameState }>) => void
  ) => void;
  'session:reconnect': (
    payload: { sessionToken: string },
    cb: (res: AckResponse<{ session: SessionCredentials; state: ClientGameState }>) => void
  ) => void;
  'room:leave': (cb: (res: AckResponse) => void) => void;
  'room:kick_offline': (
    payload: { playerId: string },
    cb: (res: AckResponse) => void
  ) => void;
  'lobby:add_bot': (
    payloadOrCb:
      | { difficulty?: BotDifficulty }
      | ((res: AckResponse) => void),
    cb?: (res: AckResponse) => void
  ) => void;
  'lobby:remove_bot': (payload: { botId: string }, cb: (res: AckResponse) => void) => void;
  'lobby:set_bot_difficulty': (
    payload: { botId?: string; difficulty: BotDifficulty },
    cb: (res: AckResponse) => void
  ) => void;
  'lobby:set_mode': (
    payload: { mode: GameModeId },
    cb: (res: AckResponse) => void
  ) => void;
  'game:start': (cb: (res: AckResponse) => void) => void;
  'game:hompimpa_choice': (
    payload: { choice: HompimpaOrSuitChoice },
    cb: (res: AckResponse) => void
  ) => void;
  'game:guess': (
    payload: GuessAction,
    cb: (res: AckResponse<{ result: GuessResult }>) => void
  ) => void;
  'game:event_answer': (
    payload: { suit: Suit },
    cb: (res: AckResponse) => void
  ) => void;
  'game:capsa_discard_threes': (cb: (res: AckResponse) => void) => void;
  'game:capsa_play': (
    payload: { cards: Card[] },
    cb: (res: AckResponse<{ combo: CapsaCombo }>) => void
  ) => void;
  'game:capsa_pass': (cb: (res: AckResponse) => void) => void;
  'game:play_again': (cb: (res: AckResponse) => void) => void;
  'game:return_lobby': (cb: (res: AckResponse) => void) => void;
  'chat:send': (
    payload: { text: string },
    cb: (res: AckResponse) => void
  ) => void;
}

export interface ServerToClientEvents {
  'game:state': (state: ClientGameState) => void;
  'rooms:updated': (rooms: RoomSummary[]) => void;
  'room:kicked': (payload: { reason: string }) => void;
}
