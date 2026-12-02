import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  BOT_DIFFICULTIES,
  BOT_NAME_POOL,
  DEFAULT_BOT_DIFFICULTY,
  GAME_MODE_META,
  GAME_MODES,
  IDLE_TURN_TAKEOVER_MS,
  RANKS,
  SUITS,
} from '../../../shared/constants.js';
import {
  isOfflineKickEligible,
  offlineKickRemainingMs,
} from '../../../shared/playerPresence.js';
import type {
  BotActivity,
  BotDifficulty,
  Card,
  ChatMessage,
  ClientToServerEvents,
  GameModeId,
  GuessAction,
  HompimpaOrSuitChoice,
  RoomSummary,
  ServerGameState,
  ServerMysteryEvent,
  ServerPlayer,
  ServerToClientEvents,
  ServerUrlsInfo,
  SessionCredentials,
  Suit,
} from '../../../shared/types.js';
import { validatePlayerName } from '../../../shared/playerName.js';
import {
  chooseBotHompimpa,
  pickBotThoughtMessage,
  planBotGuess,
} from '../ai/botPlayer.js';
import {
  pickCapsaBotThoughtMessage,
  planCapsaBotMove,
} from '../ai/capsaBot.js';
import {
  applyCapsaDiscardThrees,
  applyCapsaPass,
  applyCapsaPlay,
  startCapsaGame,
} from '../engine/capsaEngine.js';
import {
  applyGuess,
  createInitialLobbyState,
  GameRuleError,
  startGame,
  submitHompimpaChoice,
} from '../engine/gameEngine.js';
import { sanitizeGameStateForPlayer } from '../engine/sanitizer.js';
import {
  maybeCreateMysteryEvent,
  resolveMysteryEvent,
} from '../engine/mysteryEvent.js';

type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

interface SessionRecord {
  playerId: string;
  socketId: string | null;
}

interface RoomRecord {
  id: string;
  code: string;
  state: ServerGameState;
  sessions: Map<string, SessionRecord>; // sessionToken -> SessionRecord
  playerTokens: Map<string, string>; // playerId -> sessionToken
  botTimers: Set<NodeJS.Timeout>;
  idleTurnTimer: NodeJS.Timeout | null;
  idleTurnDeadlineAt: number | null;
  idleTakeoverPlayerId: string | null;
  eventTimer: NodeJS.Timeout | null;
  botActivity: BotActivity | null;
  defaultBotDifficulty: BotDifficulty;
  chatMessages: ChatMessage[];
  lastChatAt: Map<string, number>;
  createdAt: number;
  lastActivityAt: number;
}

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_CHAT_HISTORY = 80;
const MAX_CHAT_LENGTH = 200;
const CHAT_COOLDOWN_MS = 350;
const DEAL_ANIMATION_LEAD_MS = 2800;
const BOT_HOMPIMPA_MIN_MS = 1100;
const BOT_HOMPIMPA_MAX_MS = 2100;
const ROUND_REVEAL_DELAY_MS = 1800;
const POST_GUESS_READ_PAUSE_MIN_MS = 1000;
const POST_GUESS_READ_PAUSE_MAX_MS = 1450;

function randomDelayMs(min = BOT_HOMPIMPA_MIN_MS, max = BOT_HOMPIMPA_MAX_MS): number {
  return Math.floor(min + Math.random() * (max - min));
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function generateToken(): string {
  return crypto.randomBytes(24).toString('hex');
}



export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private roomsByCode = new Map<string, string>(); // CODE -> roomId
  private tokenToRoom = new Map<string, string>(); // sessionToken -> roomId
  private socketContext = new Map<string, { roomId: string; playerId: string }>();

  constructor(
    private readonly io: GameServer,
    private readonly serverUrls: ServerUrlsInfo
  ) {}

  registerSocket(socket: GameSocket): void {
    socket.on('rooms:list', (cb) => {
      cb({
        ok: true,
        rooms: this.getRoomSummaries(),
        serverUrls: this.serverUrls,
      });
    });

    socket.on('room:create', (payload, cb) => {
      try {
        const { name, error: nameError } = validatePlayerName(payload?.playerName ?? '');
        if (nameError) {
          cb({ ok: false, error: nameError });
          return;
        }

        this.detachSocketFromCurrentRoom(socket, false);

        const roomId = generateId('room');
        const roomCode = this.generateUniqueRoomCode();
        const mode: GameModeId =
          payload?.mode && (GAME_MODES as readonly string[]).includes(payload.mode)
            ? payload.mode
            : 'classic';
        const modeLimits = GAME_MODE_META[mode];
        const state = createInitialLobbyState(roomId, roomCode, mode);

        const playerId = generateId('player');
        const sessionToken = generateToken();
        const hostPlayer: ServerPlayer = {
          id: playerId,
          name,
          isBot: false,
          isHost: true,
          isConnected: true,
          disconnectedAt: null,
          seatIndex: 0,
          hand: [],
          score: 0,
          completedRanks: [],
        };
        state.players.push(hostPlayer);

        const room: RoomRecord = {
          id: roomId,
          code: roomCode,
          state,
          sessions: new Map([[sessionToken, { playerId, socketId: socket.id }]]),
          playerTokens: new Map([[playerId, sessionToken]]),
          botTimers: new Set(),
          idleTurnTimer: null,
          idleTurnDeadlineAt: null,
          idleTakeoverPlayerId: null,
          eventTimer: null,
          botActivity: null,
          defaultBotDifficulty: DEFAULT_BOT_DIFFICULTY,
          chatMessages: [],
          lastChatAt: new Map(),
          createdAt: Date.now(),
          lastActivityAt: Date.now(),
        };

        const initialBots = Math.max(
          0,
          Math.min(Math.floor(payload?.initialBots ?? 0), modeLimits.maxPlayers - 1)
        );
        for (let i = 0; i < initialBots; i++) {
          this.appendBotToRoom(room);
        }

        this.rooms.set(roomId, room);
        this.roomsByCode.set(roomCode, roomId);
        this.tokenToRoom.set(sessionToken, roomId);
        this.socketContext.set(socket.id, { roomId, playerId });
        socket.join(this.socketRoomName(roomId));

        const clientState = sanitizeGameStateForPlayer(
          room.state,
          playerId,
          this.serverUrls,
          room.botActivity,
          room.chatMessages,
          room.defaultBotDifficulty,
          room.idleTurnDeadlineAt
        );
        const session: SessionCredentials = {
          roomId,
          roomCode,
          playerId,
          sessionToken,
          playerName: hostPlayer.name,
        };

        this.broadcastRoomList();
        cb({ ok: true, session, state: clientState });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('room:join', (payload, cb) => {
      try {
        const { name, error: nameError } = validatePlayerName(payload?.playerName ?? '');
        const code = (payload?.roomCode ?? '').trim().toUpperCase();

        if (nameError) {
          cb({ ok: false, error: nameError });
          return;
        }
        if (!code) {
          cb({ ok: false, error: 'Kode room wajib diisi.' });
          return;
        }

        const roomId = this.roomsByCode.get(code);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        if (!room) {
          cb({ ok: false, error: `Room dengan kode "${code}" tidak ditemukan.` });
          return;
        }

        if (room.state.phase !== 'lobby') {
          cb({
            ok: false,
            error: 'Permainan di room ini sudah dimulai. Tunggu ronde berikutnya.',
          });
          return;
        }

        const maxPlayers = GAME_MODE_META[room.state.mode].maxPlayers;
        if (room.state.players.length >= maxPlayers) {
          cb({ ok: false, error: `Room sudah penuh (maksimal ${maxPlayers} pemain).` });
          return;
        }

        this.detachSocketFromCurrentRoom(socket, false);

        const uniqueName = this.ensureUniquePlayerName(room, name);
        const playerId = generateId('player');
        const sessionToken = generateToken();
        const player: ServerPlayer = {
          id: playerId,
          name: uniqueName,
          isBot: false,
          isHost: false,
          isConnected: true,
          disconnectedAt: null,
          seatIndex: room.state.players.length,
          hand: [],
          score: 0,
          completedRanks: [],
        };

        room.state.players.push(player);
        room.sessions.set(sessionToken, { playerId, socketId: socket.id });
        room.playerTokens.set(playerId, sessionToken);
        room.lastActivityAt = Date.now();
        this.tokenToRoom.set(sessionToken, room.id);
        this.socketContext.set(socket.id, { roomId: room.id, playerId });
        socket.join(this.socketRoomName(room.id));

        const clientState = sanitizeGameStateForPlayer(
          room.state,
          playerId,
          this.serverUrls,
          room.botActivity,
          room.chatMessages,
          room.defaultBotDifficulty
        );
        const session: SessionCredentials = {
          roomId: room.id,
          roomCode: room.code,
          playerId,
          sessionToken,
          playerName: player.name,
        };

        this.broadcastRoomState(room);
        this.broadcastRoomList();
        cb({ ok: true, session, state: clientState });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('session:reconnect', (payload, cb) => {
      try {
        const token = (payload?.sessionToken ?? '').trim();
        if (!token) {
          cb({ ok: false, error: 'Token sesi tidak valid.' });
          return;
        }

        const roomId = this.tokenToRoom.get(token);
        const room = roomId ? this.rooms.get(roomId) : undefined;
        if (!room) {
          cb({ ok: false, error: 'Sesi sudah kedaluwarsa atau room sudah ditutup.' });
          return;
        }

        const sessionRecord = room.sessions.get(token);
        if (!sessionRecord) {
          cb({ ok: false, error: 'Sesi pemain tidak ditemukan.' });
          return;
        }

        const player = room.state.players.find((p) => p.id === sessionRecord.playerId);
        if (!player || player.isBot) {
          cb({ ok: false, error: 'Kursi pemain tidak lagi tersedia.' });
          return;
        }

        if (sessionRecord.socketId && sessionRecord.socketId !== socket.id) {
          const prevSocket = this.io.sockets.sockets.get(sessionRecord.socketId);
          if (prevSocket) {
            prevSocket.leave(this.socketRoomName(room.id));
            this.socketContext.delete(sessionRecord.socketId);
          }
        }

        sessionRecord.socketId = socket.id;
        player.isConnected = true;
        player.disconnectedAt = null;
        if (
          !room.state.players.some(
            (candidate) => candidate.isHost && !candidate.isBot && candidate.isConnected
          )
        ) {
          player.isHost = true;
        }
        room.lastActivityAt = Date.now();
        this.socketContext.set(socket.id, { roomId: room.id, playerId: player.id });
        socket.join(this.socketRoomName(room.id));

        const clientState = sanitizeGameStateForPlayer(
          room.state,
          player.id,
          this.serverUrls,
          room.botActivity,
          room.chatMessages,
          room.defaultBotDifficulty,
          room.idleTurnDeadlineAt
        );
        const session: SessionCredentials = {
          roomId: room.id,
          roomCode: room.code,
          playerId: player.id,
          sessionToken: token,
          playerName: player.name,
        };

        this.broadcastRoomState(room);
        cb({ ok: true, session, state: clientState });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('room:leave', (cb) => {
      try {
        this.detachSocketFromCurrentRoom(socket, true);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('room:kick_offline', (payload, cb) => {
      try {
        const { room, player: host } = this.requireRoomAndPlayer(socket);
        this.requireHost(host);

        const target = room.state.players.find((p) => p.id === payload?.playerId);
        if (!target || target.isBot) {
          cb({ ok: false, error: 'Pemain yang ingin di-kick tidak ditemukan.' });
          return;
        }
        if (target.id === host.id) {
          cb({ ok: false, error: 'Host tidak bisa meng-kick dirinya sendiri.' });
          return;
        }
        if (target.isConnected) {
          cb({ ok: false, error: 'Pemain tersebut sedang online.' });
          return;
        }

        const now = Date.now();
        if (!isOfflineKickEligible(target.isConnected, target.disconnectedAt, now)) {
          const remainingSeconds = Math.ceil(
            offlineKickRemainingMs(target.disconnectedAt, now) / 1000
          );
          cb({
            ok: false,
            error: `Pemain baru offline. Host bisa meng-kick setelah ${remainingSeconds} detik lagi.`,
          });
          return;
        }

        this.kickOfflinePlayer(room, target);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('lobby:add_bot', (payloadOrCb, maybeCb) => {
      const cb =
        typeof payloadOrCb === 'function' ? payloadOrCb : maybeCb ?? (() => {});
      const requestedDiff =
        typeof payloadOrCb === 'object' && payloadOrCb?.difficulty
          ? payloadOrCb.difficulty
          : undefined;
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Bot hanya bisa ditambahkan saat di lobby.' });
          return;
        }
        const maxPlayers = GAME_MODE_META[room.state.mode].maxPlayers;
        if (room.state.players.length >= maxPlayers) {
          cb({ ok: false, error: `Maksimal ${maxPlayers} pemain dalam satu room.` });
          return;
        }

        const difficulty =
          requestedDiff && (BOT_DIFFICULTIES as readonly string[]).includes(requestedDiff)
            ? requestedDiff
            : room.defaultBotDifficulty;

        this.appendBotToRoom(room, difficulty);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('lobby:set_bot_difficulty', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Level bot hanya bisa diubah saat di lobby.' });
          return;
        }
        const difficulty = payload?.difficulty;
        if (
          !difficulty ||
          !(BOT_DIFFICULTIES as readonly string[]).includes(difficulty)
        ) {
          cb({ ok: false, error: 'Level kesulitan bot tidak valid.' });
          return;
        }

        if (payload?.botId) {
          const targetBot = room.state.players.find(
            (p) => p.id === payload.botId && p.isBot
          );
          if (!targetBot) {
            cb({ ok: false, error: 'Bot tidak ditemukan.' });
            return;
          }
          targetBot.botDifficulty = difficulty;
        } else {
          room.defaultBotDifficulty = difficulty;
          for (const p of room.state.players) {
            if (p.isBot) {
              p.botDifficulty = difficulty;
            }
          }
        }

        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('lobby:remove_bot', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Bot hanya bisa dihapus saat di lobby.' });
          return;
        }

        const idx = room.state.players.findIndex(
          (p) => p.id === payload?.botId && p.isBot
        );
        if (idx === -1) {
          cb({ ok: false, error: 'Bot tidak ditemukan.' });
          return;
        }

        room.state.players.splice(idx, 1);
        this.reindexSeats(room);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('lobby:set_mode', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Mode permainan hanya bisa diubah saat di lobby.' });
          return;
        }
        const mode = payload?.mode;
        if (!mode || !(GAME_MODES as readonly string[]).includes(mode)) {
          cb({ ok: false, error: 'Mode permainan tidak valid.' });
          return;
        }

        const limits = GAME_MODE_META[mode];
        if (room.state.players.length > limits.maxPlayers) {
          cb({
            ok: false,
            error: `Mode ${limits.name} maksimal ${limits.maxPlayers} pemain. Hapus bot/pemain berlebih terlebih dahulu.`,
          });
          return;
        }

        room.state.mode = mode;
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:start', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Permainan sudah dimulai.' });
          return;
        }

        this.clearBotTimers(room);
        this.clearEventTimer(room);
        room.state = this.startRoomMatch(room.state);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        this.scheduleBotActions(
          room,
          room.state.mode === 'capsa_banting' ? 0 : DEAL_ANIMATION_LEAD_MS
        );
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:hompimpa_choice', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        const choice = payload?.choice as HompimpaOrSuitChoice;
        const { state, roundResolved } = submitHompimpaChoice(
          room.state,
          player.id,
          choice
        );
        room.state = state;
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);

        if (roundResolved) {
          this.clearBotTimers(room);
          this.broadcastRoomList();
          this.scheduleBotActions(room, ROUND_REVEAL_DELAY_MS);
        }

        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:guess', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        if (room.state.activeEvent) {
          cb({
            ok: false,
            error: 'Selesaikan Kartu Misterius dulu sebelum menebak.',
          });
          return;
        }
        if (room.idleTakeoverPlayerId === player.id) {
          cb({ ok: false, error: 'Bot sedang mengambil alih giliranmu karena tidak aktif.' });
          return;
        }
        const action: GuessAction = {
          targetPlayerId: payload?.targetPlayerId,
          rank: payload?.rank,
          suit: payload?.suit,
        };
        const previousTurnPlayerId = room.state.currentTurnPlayerId;
        const { state, result } = applyGuess(room.state, player.id, action);
        room.state = state;
        room.state = this.tryCreateMysteryEvent(room, previousTurnPlayerId);
        room.lastActivityAt = Date.now();
        this.clearBotTimers(room);
        this.broadcastRoomState(room);
        if (room.state.phase === 'finished') {
          this.broadcastRoomList();
        } else if (room.state.activeEvent) {
          this.armMysteryEvent(room);
        } else {
          this.scheduleBotActions(
            room,
            randomDelayMs(POST_GUESS_READ_PAUSE_MIN_MS, POST_GUESS_READ_PAUSE_MAX_MS)
          );
        }
        cb({ ok: true, result });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:event_answer', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        const event = room.state.activeEvent;
        if (!event) {
          cb({ ok: false, error: 'Tidak ada Kartu Misterius yang aktif.' });
          return;
        }
        if (event.eventPlayerId !== player.id) {
          cb({ ok: false, error: 'Kartu Misterius ini bukan untukmu.' });
          return;
        }
        const suit = payload?.suit;
        if (!suit || !SUITS.includes(suit)) {
          cb({ ok: false, error: 'Simbol yang dipilih tidak valid.' });
          return;
        }

        this.resolveEvent(room, player.id, suit);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:capsa_discard_threes', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        if (room.state.mode !== 'capsa_banting') {
          cb({ ok: false, error: 'Aksi ini hanya tersedia pada mode Capsa Banting.' });
          return;
        }

        const { state, allCompleted } = applyCapsaDiscardThrees(room.state, player.id);
        room.state = state;
        room.lastActivityAt = Date.now();

        if (allCompleted) {
          this.clearBotTimers(room);
          this.broadcastRoomState(room);
          this.scheduleBotActions(room, randomDelayMs(550, 850));
        } else {
          const remainingPendingHumans =
            room.state.capsa?.openingThrees?.pendingPlayerIds.some((id) => {
              const candidate = room.state.players.find((p) => p.id === id);
              return Boolean(candidate && !candidate.isBot);
            }) ?? false;
          if (!remainingPendingHumans) {
            this.clearIdleTurnTimer(room);
          }
          this.broadcastRoomState(room);
        }
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:capsa_play', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        if (room.state.mode !== 'capsa_banting') {
          cb({ ok: false, error: 'Aksi ini hanya tersedia pada mode Capsa Banting.' });
          return;
        }
        if (room.idleTakeoverPlayerId === player.id) {
          cb({
            ok: false,
            error: 'Bot sedang mengambil alih giliranmu karena tidak aktif.',
          });
          return;
        }
        const rawCards = payload?.cards;
        if (
          !Array.isArray(rawCards) ||
          !rawCards.every(
            (c): c is Card =>
              Boolean(c) &&
              typeof c === 'object' &&
              (RANKS as readonly string[]).includes(c.rank) &&
              (SUITS as readonly string[]).includes(c.suit)
          )
        ) {
          cb({ ok: false, error: 'Format kartu yang dibanting tidak valid.' });
          return;
        }

        const { state, combo } = applyCapsaPlay(room.state, player.id, rawCards);
        room.state = state;
        room.lastActivityAt = Date.now();
        this.clearBotTimers(room);
        this.broadcastRoomState(room);
        if (room.state.phase === 'finished') {
          this.broadcastRoomList();
        } else {
          this.scheduleBotActions(room, randomDelayMs(650, 950));
        }
        cb({ ok: true, combo });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:capsa_pass', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        if (room.state.mode !== 'capsa_banting') {
          cb({ ok: false, error: 'Aksi ini hanya tersedia pada mode Capsa Banting.' });
          return;
        }
        if (room.idleTakeoverPlayerId === player.id) {
          cb({
            ok: false,
            error: 'Bot sedang mengambil alih giliranmu karena tidak aktif.',
          });
          return;
        }

        const { state } = applyCapsaPass(room.state, player.id);
        room.state = state;
        room.lastActivityAt = Date.now();
        this.clearBotTimers(room);
        this.broadcastRoomState(room);
        this.scheduleBotActions(room, randomDelayMs(550, 850));
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:play_again', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'finished') {
          cb({ ok: false, error: 'Permainan belum selesai.' });
          return;
        }

        this.clearBotTimers(room);
        this.clearEventTimer(room);
        room.state = this.startRoomMatch(room.state);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        this.scheduleBotActions(
          room,
          room.state.mode === 'capsa_banting' ? 0 : DEAL_ANIMATION_LEAD_MS
        );
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('game:return_lobby', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'finished') {
          cb({ ok: false, error: 'Hanya bisa kembali ke lobby setelah permainan selesai.' });
          return;
        }

        this.clearBotTimers(room);
        this.clearEventTimer(room);
        room.state = {
          ...room.state,
          phase: 'lobby',
          players: room.state.players.map((p, idx) => ({
            ...p,
            seatIndex: idx,
            hand: [],
            score: 0,
            completedRanks: [],
          })),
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
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('chat:send', (payload, cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        const text = (payload?.text ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_CHAT_LENGTH);
        if (!text) {
          cb({ ok: false, error: 'Pesan chat tidak boleh kosong.' });
          return;
        }

        const now = Date.now();
        const prev = room.lastChatAt.get(player.id) ?? 0;
        if (now - prev < CHAT_COOLDOWN_MS) {
          cb({ ok: false, error: 'Tunggu sebentar sebelum mengirim pesan lagi.' });
          return;
        }
        room.lastChatAt.set(player.id, now);

        this.appendChatMessage(room, player, text);
        cb({ ok: true });
      } catch (err) {
        cb({ ok: false, error: this.errorMessage(err) });
      }
    });

    socket.on('disconnect', () => {
      this.handleSocketDisconnect(socket);
    });
  }

  getRoomSummaries(): RoomSummary[] {
    const summaries: RoomSummary[] = [];
    for (const room of this.rooms.values()) {
      const host = room.state.players.find((p) => p.isHost) ?? room.state.players[0];
      const humanCount = room.state.players.filter((p) => !p.isBot).length;
      const botCount = room.state.players.filter((p) => p.isBot).length;
      summaries.push({
        roomId: room.id,
        roomCode: room.code,
        mode: room.state.mode,
        hostName: host?.name ?? 'Host',
        playerCount: room.state.players.length,
        humanCount,
        botCount,
        maxPlayers: GAME_MODE_META[room.state.mode].maxPlayers,
        phase: room.state.phase,
      });
    }
    return summaries.sort((a, b) => {
      if (a.phase === 'lobby' && b.phase !== 'lobby') return -1;
      if (a.phase !== 'lobby' && b.phase === 'lobby') return 1;
      return b.playerCount - a.playerCount;
    });
  }

  private scheduleTimer(room: RoomRecord, delayMs: number, fn: () => void): void {
    const timer = setTimeout(() => {
      room.botTimers.delete(timer);
      fn();
    }, delayMs);
    room.botTimers.add(timer);
  }

  private scheduleBotActions(
    room: RoomRecord,
    extraDelayMs = 0,
    idleTakeoverPlayerId: string | null = null
  ): void {
    this.clearIdleTurnTimer(room);
    // Saat Kartu Misterius aktif, meja ditahan sampai event selesai.
    if (room.state.activeEvent) return;
    this.clearBotTimers(room);

    if (room.state.phase === 'hompimpa' && room.state.hompimpa) {
      const targetRound = room.state.hompimpa.roundNumber;
      const pendingBots = room.state.hompimpa.contenders
        .map((id) => room.state.players.find((p) => p.id === id))
        .filter(
          (p): p is ServerPlayer =>
            Boolean(p && p.isBot && !room.state.hompimpa!.pendingChoices[p.id])
        );

      pendingBots.forEach((bot, index) => {
        const delay =
          extraDelayMs +
          randomDelayMs(BOT_HOMPIMPA_MIN_MS, BOT_HOMPIMPA_MAX_MS) +
          index * randomDelayMs(240, 480);

        this.scheduleTimer(room, delay, () => {
          if (!this.rooms.has(room.id)) return;
          if (room.state.phase !== 'hompimpa' || !room.state.hompimpa) return;
          if (room.state.hompimpa.roundNumber !== targetRound) return;
          if (room.state.hompimpa.pendingChoices[bot.id]) return;

          try {
            const sanitized = sanitizeGameStateForPlayer(
              room.state,
              bot.id,
              this.serverUrls
            );
            const choice = chooseBotHompimpa(sanitized);
            const { state, roundResolved } = submitHompimpaChoice(
              room.state,
              bot.id,
              choice
            );
            room.state = state;
            room.lastActivityAt = Date.now();
            this.broadcastRoomState(room);

            if (roundResolved) {
              this.clearBotTimers(room);
              this.broadcastRoomList();
              this.scheduleBotActions(room, ROUND_REVEAL_DELAY_MS);
            }
          } catch (err) {
            console.error('[Bot Hompimpa Error]', err);
          }
        });
      });
      this.broadcastRoomState(room);
      return;
    }

    if (
      room.state.mode === 'capsa_banting' &&
      room.state.phase === 'playing' &&
      room.state.capsa?.openingThrees
    ) {
      const openingThrees = room.state.capsa.openingThrees;
      const pendingBots = openingThrees.pendingPlayerIds
        .map((id) => room.state.players.find((p) => p.id === id))
        .filter((p): p is ServerPlayer => Boolean(p && p.isBot));

      pendingBots.forEach((bot, index) => {
        const delay =
          extraDelayMs +
          randomDelayMs(450, 900) +
          index * randomDelayMs(200, 380);

        this.scheduleTimer(room, delay, () => {
          if (!this.rooms.has(room.id)) return;
          if (room.state.phase !== 'playing' || !room.state.capsa?.openingThrees) return;
          if (!room.state.capsa.openingThrees.pendingPlayerIds.includes(bot.id)) return;

          try {
            const { state, allCompleted } = applyCapsaDiscardThrees(room.state, bot.id);
            room.state = state;
            room.lastActivityAt = Date.now();
            if (allCompleted) {
              this.clearBotTimers(room);
              this.broadcastRoomState(room);
              this.scheduleBotActions(room, randomDelayMs(550, 850));
            } else {
              this.broadcastRoomState(room);
            }
          } catch (err) {
            console.error('[Capsa Discard Threes Bot Error]', err);
          }
        });
      });

      const hasPendingHuman = openingThrees.pendingPlayerIds.some((id) => {
        const p = room.state.players.find((pl) => pl.id === id);
        return Boolean(p && !p.isBot);
      });

      if (hasPendingHuman) {
        room.idleTurnDeadlineAt = Date.now() + IDLE_TURN_TAKEOVER_MS;
        room.idleTurnTimer = setTimeout(() => {
          room.idleTurnTimer = null;
          room.idleTurnDeadlineAt = null;
          if (
            !this.rooms.has(room.id) ||
            room.state.phase !== 'playing' ||
            !room.state.capsa?.openingThrees
          ) {
            return;
          }

          const remainingIds = [...room.state.capsa.openingThrees.pendingPlayerIds];
          for (const pid of remainingIds) {
            const p = room.state.players.find((pl) => pl.id === pid);
            if (!p || p.isBot) continue;
            try {
              const { state } = applyCapsaDiscardThrees(room.state, pid);
              room.state = state;
            } catch (err) {
              console.error('[Capsa Opening Threes Idle Takeover Error]', err);
            }
          }

          room.state.actionLog.push({
            id: generateId('log'),
            type: 'system',
            message: 'Kartu angka 3 pemain yang tidak aktif otomatis diturunkan.',
            timestamp: Date.now(),
          });
          room.lastActivityAt = Date.now();
          this.clearBotTimers(room);
          this.broadcastRoomState(room);
          this.scheduleBotActions(room, randomDelayMs(550, 850));
        }, IDLE_TURN_TAKEOVER_MS);
      }

      this.broadcastRoomState(room);
      return;
    }

    if (room.state.phase === 'playing' && room.state.currentTurnPlayerId) {
      const current = room.state.players.find(
        (p) => p.id === room.state.currentTurnPlayerId
      );
      if (!current) return;
      const isIdleTakeover =
        !current.isBot && idleTakeoverPlayerId === current.id;
      if (!current.isBot && !isIdleTakeover) {
        this.armIdleTurnTakeover(room, current);
        this.broadcastRoomState(room);
        return;
      }

      const expectedTurn = room.state.turnNumber;
      const isTurnStillValid = () =>
        this.rooms.has(room.id) &&
        room.state.phase === 'playing' &&
        room.state.currentTurnPlayerId === current.id &&
        room.state.turnNumber === expectedTurn;

      // Plan fairly right from sanitized bot view using this bot's difficulty level
      const botDifficulty = current.botDifficulty ?? room.defaultBotDifficulty;
      const initialSanitized = sanitizeGameStateForPlayer(
        room.state,
        current.id,
        this.serverUrls
      );

      if (room.state.mode === 'capsa_banting') {
        const isLeading = room.state.capsa?.tablePlay === null;
        let capsaPlan: ReturnType<typeof planCapsaBotMove>;
        try {
          capsaPlan = planCapsaBotMove(initialSanitized, Math.random, botDifficulty);
        } catch (err) {
          console.error('[Capsa Bot Plan Error]', err);
          return;
        }

        const startDelay = Math.max(300, extraDelayMs);
        const readingDuration = randomDelayMs(450, 720);
        const thinkingDuration =
          capsaPlan.type === 'pass'
            ? randomDelayMs(450, 750)
            : capsaPlan.confidence === 'high'
              ? randomDelayMs(550, 880)
              : randomDelayMs(800, 1250);
        const decidingDuration = randomDelayMs(360, 560);

        this.scheduleTimer(room, startDelay, () => {
          if (!isTurnStillValid()) return;
          room.botActivity = {
            playerId: current.id,
            stage: 'reading',
            message: pickCapsaBotThoughtMessage(
              'reading',
              capsaPlan,
              isLeading,
              Math.random,
              botDifficulty
            ),
          };
          this.broadcastRoomState(room);

          this.scheduleTimer(room, readingDuration, () => {
            if (!isTurnStillValid()) return;
            room.botActivity = {
              playerId: current.id,
              stage: 'thinking',
              message: pickCapsaBotThoughtMessage(
                'thinking',
                capsaPlan,
                isLeading,
                Math.random,
                botDifficulty
              ),
            };
            this.broadcastRoomState(room);

            this.scheduleTimer(room, thinkingDuration, () => {
              if (!isTurnStillValid()) return;
              room.botActivity = {
                playerId: current.id,
                stage: 'deciding',
                message: pickCapsaBotThoughtMessage(
                  'deciding',
                  capsaPlan,
                  isLeading,
                  Math.random,
                  botDifficulty
                ),
              };
              this.broadcastRoomState(room);

              this.scheduleTimer(room, decidingDuration, () => {
                if (!isTurnStillValid()) return;
                try {
                  room.botActivity = null;
                  if (capsaPlan.type === 'play') {
                    room.state = applyCapsaPlay(
                      room.state,
                      current.id,
                      capsaPlan.cards
                    ).state;
                  } else {
                    room.state = applyCapsaPass(room.state, current.id).state;
                  }
                  if (isIdleTakeover) {
                    room.idleTakeoverPlayerId = null;
                  }
                  room.lastActivityAt = Date.now();
                  this.broadcastRoomState(room);

                  if (room.state.phase === 'finished') {
                    this.broadcastRoomList();
                  } else {
                    this.scheduleBotActions(room, randomDelayMs(650, 950));
                  }
                } catch (err) {
                  console.error('[Capsa Bot Move Error]', err);
                }
              });
            });
          });
        });
        this.broadcastRoomState(room);
        return;
      }

      let planned: ReturnType<typeof planBotGuess>;
      try {
        planned = planBotGuess(initialSanitized, Math.random, botDifficulty);
      } catch (err) {
        console.error('[Bot Plan Error]', err);
        return;
      }

      const startDelay = Math.max(350, extraDelayMs);
      const readingDuration = randomDelayMs(850, 1250);
      const thinkingDuration =
        planned.confidence === 'high'
          ? randomDelayMs(800, 1200)
          : planned.confidence === 'medium'
            ? randomDelayMs(1150, 1650)
            : randomDelayMs(1500, 2200);
      const decidingDuration = randomDelayMs(550, 850);

      // Stage 1: Bot notices its turn & scans hand
      this.scheduleTimer(room, startDelay, () => {
        if (!isTurnStillValid()) return;
        room.botActivity = {
          playerId: current.id,
          stage: 'reading',
          message: pickBotThoughtMessage(
            'reading',
            planned.confidence,
            room.state.streakCount,
            Math.random,
            botDifficulty
          ),
        };
        this.broadcastRoomState(room);

        // Stage 2: Bot deliberates based on public clues
        this.scheduleTimer(room, readingDuration, () => {
          if (!isTurnStillValid()) return;
          room.botActivity = {
            playerId: current.id,
            stage: 'thinking',
            message: pickBotThoughtMessage(
              'thinking',
              planned.confidence,
              room.state.streakCount,
              Math.random,
              botDifficulty
            ),
          };
          this.broadcastRoomState(room);

          // Stage 3: Final lock-in beat before speaking guess
          this.scheduleTimer(room, thinkingDuration, () => {
            if (!isTurnStillValid()) return;
            room.botActivity = {
              playerId: current.id,
              stage: 'deciding',
              message: pickBotThoughtMessage(
                'deciding',
                planned.confidence,
                room.state.streakCount,
                Math.random,
                botDifficulty
              ),
            };
            this.broadcastRoomState(room);

            this.scheduleTimer(room, decidingDuration, () => {
              if (!isTurnStillValid()) return;
              try {
                room.botActivity = null;
                const previousTurnPlayerId = room.state.currentTurnPlayerId;
                const { state } = applyGuess(room.state, current.id, planned.action);
                room.state = state;
                room.state = this.tryCreateMysteryEvent(room, previousTurnPlayerId);
                const continueIdleTakeover =
                  isIdleTakeover &&
                  room.state.phase === 'playing' &&
                  !room.state.activeEvent &&
                  room.state.currentTurnPlayerId === current.id;
                if (isIdleTakeover && !continueIdleTakeover) {
                  room.idleTakeoverPlayerId = null;
                }
                room.lastActivityAt = Date.now();
                this.broadcastRoomState(room);

                if (room.state.phase === 'finished') {
                  this.broadcastRoomList();
                } else if (room.state.activeEvent) {
                  this.armMysteryEvent(room);
                } else {
                  this.scheduleBotActions(
                    room,
                    randomDelayMs(
                      POST_GUESS_READ_PAUSE_MIN_MS,
                      POST_GUESS_READ_PAUSE_MAX_MS
                    ),
                    continueIdleTakeover ? current.id : null
                  );
                }
              } catch (err) {
                console.error('[Bot Guess Error]', err);
              }
            });
          });
        });
      });
      this.broadcastRoomState(room);
    }
  }

  private startRoomMatch(state: ServerGameState): ServerGameState {
    if (state.mode === 'capsa_banting') {
      return startCapsaGame(state);
    }
    return startGame(state);
  }

  private tryCreateMysteryEvent(
    room: RoomRecord,
    previousTurnPlayerId: string | null
  ): ServerGameState {
    if (room.state.mode !== 'classic') {
      return room.state;
    }
    if (room.state.phase !== 'playing' || room.state.activeEvent) {
      return room.state;
    }
    // Event hanya diundi saat giliran benar-benar berpindah pemain.
    if (room.state.currentTurnPlayerId === previousTurnPlayerId) {
      return room.state;
    }
    return maybeCreateMysteryEvent(room.state);
  }

  private armMysteryEvent(room: RoomRecord): void {
    this.clearEventTimer(room);
    const event = room.state.activeEvent;
    if (!event) return;

    const eventPlayer = room.state.players.find((p) => p.id === event.eventPlayerId);
    if (!eventPlayer) {
      this.resolveEvent(room, event.eventPlayerId, null);
      return;
    }

    const remainingMs = Math.max(0, event.expiresAt - Date.now());
    room.eventTimer = setTimeout(() => {
      room.eventTimer = null;
      if (!this.rooms.has(room.id)) return;
      if (room.state.activeEvent?.id !== event.id) return;
      this.resolveEvent(room, event.eventPlayerId, null);
    }, remainingMs);

    if (eventPlayer.isBot) {
      this.scheduleTimer(room, randomDelayMs(1200, 2500), () => {
        if (!this.rooms.has(room.id)) return;
        if (room.state.activeEvent?.id !== event.id) return;
        const suit = this.planBotEventSuit(room, eventPlayer, event);
        this.resolveEvent(room, eventPlayer.id, suit);
      });
    } else if (!eventPlayer.isConnected) {
      // Jangan tahan meja sampai 30 detik hanya karena pemain sedang offline.
      this.resolveEvent(room, eventPlayer.id, null);
    }
  }

  private resolveEvent(room: RoomRecord, playerId: string, suit: Suit | null): void {
    try {
      const { state } = resolveMysteryEvent(room.state, playerId, suit);
      room.state = state;
      room.lastActivityAt = Date.now();
      this.clearEventTimer(room);
      this.clearBotTimers(room);
      this.broadcastRoomState(room);

      if (room.state.phase === 'finished') {
        this.broadcastRoomList();
      } else {
        this.scheduleBotActions(
          room,
          randomDelayMs(POST_GUESS_READ_PAUSE_MIN_MS, POST_GUESS_READ_PAUSE_MAX_MS)
        );
      }
    } catch (err) {
      console.error('[Mystery Event Error]', err);
    }
  }

  private planBotEventSuit(
    room: RoomRecord,
    bot: ServerPlayer,
    event: ServerMysteryEvent
  ): Suit {
    const difficulty = bot.botDifficulty ?? room.defaultBotDifficulty;
    const owned = new Set(
      bot.hand.filter((card) => card.rank === event.rank).map((card) => card.suit)
    );
    const candidates = SUITS.filter((suit) => !owned.has(suit));
    const randomSuit = SUITS[Math.floor(Math.random() * SUITS.length)];

    if (difficulty === 'dongo' || difficulty === 'bego') return randomSuit;
    if (candidates.length === 0) return randomSuit;
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  private clearEventTimer(room: RoomRecord): void {
    if (room.eventTimer) {
      clearTimeout(room.eventTimer);
      room.eventTimer = null;
    }
  }

  private clearBotTimers(room: RoomRecord): void {
    for (const timer of room.botTimers) {
      clearTimeout(timer);
    }
    room.botTimers.clear();
    room.botActivity = null;
    this.clearIdleTurnTimer(room);
  }

  private clearIdleTurnTimer(room: RoomRecord): void {
    if (room.idleTurnTimer) {
      clearTimeout(room.idleTurnTimer);
      room.idleTurnTimer = null;
    }
    room.idleTurnDeadlineAt = null;
  }

  private armIdleTurnTakeover(room: RoomRecord, player: ServerPlayer): void {
    this.clearIdleTurnTimer(room);
    const expectedTurn = room.state.turnNumber;
    room.idleTurnDeadlineAt = Date.now() + IDLE_TURN_TAKEOVER_MS;
    room.idleTurnTimer = setTimeout(() => {
      room.idleTurnTimer = null;
      room.idleTurnDeadlineAt = null;
      if (
        !this.rooms.has(room.id) ||
        room.state.phase !== 'playing' ||
        room.state.activeEvent ||
        room.state.currentTurnPlayerId !== player.id ||
        room.state.turnNumber !== expectedTurn ||
        player.isBot
      ) {
        return;
      }

      room.idleTakeoverPlayerId = player.id;
      room.state.actionLog.push({
        id: generateId('log'),
        type: 'system',
        actorId: player.id,
        message: `Bot mengambil alih giliran ${player.name} karena tidak ada aksi selama 2 menit.`,
        timestamp: Date.now(),
      });
      room.lastActivityAt = Date.now();
      this.broadcastRoomState(room);
      this.scheduleBotActions(room, 0, player.id);
    }, IDLE_TURN_TAKEOVER_MS);
  }

  private handleSocketDisconnect(socket: GameSocket): void {
    const ctx = this.socketContext.get(socket.id);
    if (!ctx) return;
    this.socketContext.delete(socket.id);

    const room = this.rooms.get(ctx.roomId);
    if (!room) return;

    const token = room.playerTokens.get(ctx.playerId);
    if (token) {
      const session = room.sessions.get(token);
      if (session && session.socketId === socket.id) {
        session.socketId = null;
      }
    }

    const player = room.state.players.find((p) => p.id === ctx.playerId);
    if (player && !player.isBot) {
      player.isConnected = false;
      player.disconnectedAt ??= Date.now();
      this.transferHostAfterDisconnect(room, player);
      if (room.state.activeEvent?.eventPlayerId === player.id) {
        // Pemain event terputus: anggap salah supaya meja tidak menggantung.
        this.resolveEvent(room, player.id, null);
        return;
      }
      this.broadcastRoomState(room);
    }
  }

  private transferHostAfterDisconnect(
    room: RoomRecord,
    disconnectedPlayer: ServerPlayer
  ): void {
    if (!disconnectedPlayer.isHost) return;
    disconnectedPlayer.isHost = false;
    const nextHost = room.state.players.find(
      (candidate) => !candidate.isBot && candidate.isConnected
    );
    if (nextHost) nextHost.isHost = true;
  }

  private kickOfflinePlayer(room: RoomRecord, target: ServerPlayer): void {
    const previousPhase = room.state.phase;
    const wasActiveGame = previousPhase === 'hompimpa' || previousPhase === 'playing';

    // A disconnected event player forfeits immediately; don't leave the room
    // waiting for the event timer while the host is removing them.
    if (room.state.activeEvent?.eventPlayerId === target.id) {
      room.state = resolveMysteryEvent(room.state, target.id, null).state;
      this.clearEventTimer(room);
      this.clearBotTimers(room);
    }

    const token = room.playerTokens.get(target.id);
    const session = token ? room.sessions.get(token) : undefined;
    if (session?.socketId) {
      const targetSocket = this.io.sockets.sockets.get(session.socketId);
      if (targetSocket) {
        targetSocket.emit('room:kicked', {
          reason: 'Host mengeluarkanmu karena terlalu lama offline.',
        });
        targetSocket.leave(this.socketRoomName(room.id));
        targetSocket.disconnect(true);
      }
      this.socketContext.delete(session.socketId);
    }
    if (token) {
      room.sessions.delete(token);
      this.tokenToRoom.delete(token);
    }
    room.playerTokens.delete(target.id);

    if (room.state.phase === 'lobby' || room.state.phase === 'finished') {
      const playerIndex = room.state.players.findIndex((player) => player.id === target.id);
      if (playerIndex !== -1) {
        room.state.players.splice(playerIndex, 1);
        this.reindexSeats(room);
      }
    } else {
      // During a match preserve the seat and its cards: the bot takes over.
      target.isBot = true;
      target.botDifficulty = room.defaultBotDifficulty;
      target.isHost = false;
      target.isConnected = true;
      target.disconnectedAt = null;
      if (!target.name.endsWith(' (Bot)')) {
        target.name = `${target.name} (Bot)`;
      }
    }

    const actionTimestamp = Date.now();
    room.state.actionLog.push({
      id: generateId('log'),
      type: 'system',
      actorId: target.id,
      message:
        wasActiveGame && room.state.phase !== 'finished'
          ? `Host meng-kick ${target.name} karena terlalu lama offline. Kursinya diambil alih bot.`
          : `Host meng-kick ${target.name} karena terlalu lama offline.`,
      timestamp: actionTimestamp,
    });

    room.lastActivityAt = actionTimestamp;
    this.broadcastRoomState(room);
    this.broadcastRoomList();

    if (room.state.phase === 'hompimpa' || room.state.phase === 'playing') {
      if (!room.state.activeEvent) {
        this.scheduleBotActions(room);
      }
    }
  }

  private detachSocketFromCurrentRoom(socket: GameSocket, explicitLeave: boolean): void {
    const ctx = this.socketContext.get(socket.id);
    if (!ctx) return;

    this.socketContext.delete(socket.id);
    const room = this.rooms.get(ctx.roomId);
    if (!room) return;

    socket.leave(this.socketRoomName(room.id));
    const token = room.playerTokens.get(ctx.playerId);

    if (!explicitLeave) {
      if (token) {
        const session = room.sessions.get(token);
        if (session && session.socketId === socket.id) {
          session.socketId = null;
        }
      }
      const p = room.state.players.find((pl) => pl.id === ctx.playerId);
      if (p) {
        p.isConnected = false;
        p.disconnectedAt ??= Date.now();
        this.transferHostAfterDisconnect(room, p);
      }
      this.broadcastRoomState(room);
      return;
    }

    // Explicit leave
    if (token) {
      room.sessions.delete(token);
      room.playerTokens.delete(ctx.playerId);
      this.tokenToRoom.delete(token);
    }

    const playerIndex = room.state.players.findIndex((p) => p.id === ctx.playerId);
    if (playerIndex === -1) return;
    const leavingPlayer = room.state.players[playerIndex];

    if (room.state.phase === 'lobby' || room.state.phase === 'finished') {
      room.state.players.splice(playerIndex, 1);
      this.reindexSeats(room);
    } else {
      // Convert departed human to bot so the active match can still finish smoothly
      leavingPlayer.isBot = true;
      leavingPlayer.isHost = false;
      leavingPlayer.isConnected = true;
      leavingPlayer.disconnectedAt = null;
      if (!leavingPlayer.name.endsWith(' (Bot)')) {
        leavingPlayer.name = `${leavingPlayer.name} (Bot)`;
      }
      room.state.actionLog.push({
        id: generateId('log'),
        type: 'system',
        message: `${leavingPlayer.name} mengambil alih kursi pemain yang keluar.`,
        timestamp: Date.now(),
      });
    }

    const remainingHumans = room.state.players.filter((p) => !p.isBot);
    if (remainingHumans.length === 0) {
      this.destroyRoom(room);
      this.broadcastRoomList();
      return;
    }

    if (leavingPlayer.isHost || !room.state.players.some((p) => p.isHost && !p.isBot)) {
      room.state.players.forEach((p) => {
        p.isHost = false;
      });
      const nextHost =
        remainingHumans.find((p) => p.isConnected) ?? remainingHumans[0];
      if (nextHost) {
        nextHost.isHost = true;
      }
    }

    this.broadcastRoomState(room);
    this.broadcastRoomList();

    if (room.state.phase === 'hompimpa' || room.state.phase === 'playing') {
      if (room.state.activeEvent) {
        this.armMysteryEvent(room);
      } else {
        this.scheduleBotActions(room);
      }
    }
  }

  private destroyRoom(room: RoomRecord): void {
    this.clearBotTimers(room);
    this.clearEventTimer(room);
    for (const token of room.sessions.keys()) {
      this.tokenToRoom.delete(token);
    }
    this.roomsByCode.delete(room.code);
    this.rooms.delete(room.id);
  }

  private appendBotToRoom(
    room: RoomRecord,
    difficulty: BotDifficulty = room.defaultBotDifficulty
  ): ServerPlayer {
    const usedNames = new Set(room.state.players.map((p) => p.name.toLowerCase()));
    let botName = BOT_NAME_POOL.find((n) => !usedNames.has(n.toLowerCase()));
    if (!botName) {
      let n = 1;
      while (usedNames.has(`bot ${n}`)) n++;
      botName = `Bot ${n}` as (typeof BOT_NAME_POOL)[number];
    }

    const bot: ServerPlayer = {
      id: generateId('bot'),
      name: botName,
      isBot: true,
      botDifficulty: difficulty,
      isHost: false,
      isConnected: true,
      disconnectedAt: null,
      seatIndex: room.state.players.length,
      hand: [],
      score: 0,
      completedRanks: [],
    };
    room.state.players.push(bot);
    return bot;
  }

  private reindexSeats(room: RoomRecord): void {
    room.state.players.forEach((p, idx) => {
      p.seatIndex = idx;
    });
  }

  private ensureUniquePlayerName(room: RoomRecord, desired: string): string {
    const existing = new Set(room.state.players.map((p) => p.name.toLowerCase()));
    if (!existing.has(desired.toLowerCase())) return desired;
    let suffix = 2;
    while (existing.has(`${desired} (${suffix})`.toLowerCase())) {
      suffix++;
    }
    return `${desired} (${suffix})`;
  }

  private generateUniqueRoomCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += ROOM_CODE_ALPHABET[crypto.randomInt(ROOM_CODE_ALPHABET.length)];
      }
      if (!this.roomsByCode.has(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private requireRoomAndPlayer(socket: GameSocket): {
    room: RoomRecord;
    player: ServerPlayer;
  } {
    const ctx = this.socketContext.get(socket.id);
    if (!ctx) {
      throw new GameRuleError('Kamu belum bergabung ke room mana pun.');
    }
    const room = this.rooms.get(ctx.roomId);
    if (!room) {
      throw new GameRuleError('Room tidak ditemukan.');
    }
    const player = room.state.players.find((p) => p.id === ctx.playerId);
    if (!player) {
      throw new GameRuleError('Pemain tidak ditemukan di room ini.');
    }
    return { room, player };
  }

  private requireHost(player: ServerPlayer): void {
    if (!player.isHost) {
      throw new GameRuleError('Hanya host yang dapat melakukan aksi ini.');
    }
  }

  private appendChatMessage(
    room: RoomRecord,
    sender: ServerPlayer,
    text: string
  ): void {
    const msg: ChatMessage = {
      id: generateId('chat'),
      senderId: sender.id,
      senderName: sender.name,
      isBot: sender.isBot,
      text,
      timestamp: Date.now(),
    };
    room.chatMessages.push(msg);
    if (room.chatMessages.length > MAX_CHAT_HISTORY) {
      room.chatMessages.splice(0, room.chatMessages.length - MAX_CHAT_HISTORY);
    }
    room.lastActivityAt = Date.now();
    this.broadcastRoomState(room);
  }

  private broadcastRoomState(room: RoomRecord): void {
    for (const session of room.sessions.values()) {
      if (!session.socketId) continue;
      const clientSocket = this.io.sockets.sockets.get(session.socketId);
      if (!clientSocket) continue;
      const sanitized = sanitizeGameStateForPlayer(
        room.state,
        session.playerId,
        this.serverUrls,
        room.botActivity,
        room.chatMessages,
        room.defaultBotDifficulty,
        room.idleTurnDeadlineAt
      );
      clientSocket.emit('game:state', sanitized);
    }
  }

  private broadcastRoomList(): void {
    this.io.emit('rooms:updated', this.getRoomSummaries());
  }

  private socketRoomName(roomId: string): string {
    return `room:${roomId}`;
  }

  private errorMessage(err: unknown): string {
    if (err instanceof Error) return err.message;
    return 'Terjadi kesalahan pada server.';
  }
}
