import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  BOT_DIFFICULTIES,
  BOT_NAME_POOL,
  DEFAULT_BOT_DIFFICULTY,
  MAX_PLAYERS,
} from '../../../shared/constants.js';
import type {
  BotActivity,
  BotDifficulty,
  ChatMessage,
  ClientToServerEvents,
  GuessAction,
  HompimpaOrSuitChoice,
  RoomSummary,
  ServerGameState,
  ServerPlayer,
  ServerToClientEvents,
  ServerUrlsInfo,
  SessionCredentials,
} from '../../../shared/types.js';
import {
  chooseBotHompimpa,
  pickBotThoughtMessage,
  planBotGuess,
} from '../ai/botPlayer.js';
import {
  applyGuess,
  createInitialLobbyState,
  GameRuleError,
  startGame,
  submitHompimpaChoice,
} from '../engine/gameEngine.js';
import { sanitizeGameStateForPlayer } from '../engine/sanitizer.js';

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

function sanitizePlayerName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, 24);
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
        const name = sanitizePlayerName(payload?.playerName ?? '');
        if (!name) {
          cb({ ok: false, error: 'Nama pemain wajib diisi.' });
          return;
        }

        this.detachSocketFromCurrentRoom(socket, false);

        const roomId = generateId('room');
        const roomCode = this.generateUniqueRoomCode();
        const state = createInitialLobbyState(roomId, roomCode, 'classic');

        const playerId = generateId('player');
        const sessionToken = generateToken();
        const hostPlayer: ServerPlayer = {
          id: playerId,
          name,
          isBot: false,
          isHost: true,
          isConnected: true,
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
          botActivity: null,
          defaultBotDifficulty: DEFAULT_BOT_DIFFICULTY,
          chatMessages: [],
          lastChatAt: new Map(),
          createdAt: Date.now(),
          lastActivityAt: Date.now(),
        };

        const initialBots = Math.max(
          0,
          Math.min(Math.floor(payload?.initialBots ?? 0), MAX_PLAYERS - 1)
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
          room.defaultBotDifficulty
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
        const name = sanitizePlayerName(payload?.playerName ?? '');
        const code = (payload?.roomCode ?? '').trim().toUpperCase();

        if (!name) {
          cb({ ok: false, error: 'Nama pemain wajib diisi.' });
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

        if (room.state.players.length >= MAX_PLAYERS) {
          cb({ ok: false, error: `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).` });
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
        room.lastActivityAt = Date.now();
        this.socketContext.set(socket.id, { roomId: room.id, playerId: player.id });
        socket.join(this.socketRoomName(room.id));

        const clientState = sanitizeGameStateForPlayer(
          room.state,
          player.id,
          this.serverUrls,
          room.botActivity,
          room.chatMessages,
          room.defaultBotDifficulty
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
        if (room.state.players.length >= MAX_PLAYERS) {
          cb({ ok: false, error: `Maksimal ${MAX_PLAYERS} pemain dalam satu room.` });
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

    socket.on('game:start', (cb) => {
      try {
        const { room, player } = this.requireRoomAndPlayer(socket);
        this.requireHost(player);
        if (room.state.phase !== 'lobby') {
          cb({ ok: false, error: 'Permainan sudah dimulai.' });
          return;
        }

        this.clearBotTimers(room);
        room.state = startGame(room.state);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        this.scheduleBotActions(room, DEAL_ANIMATION_LEAD_MS);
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
        const action: GuessAction = {
          targetPlayerId: payload?.targetPlayerId,
          rank: payload?.rank,
          suit: payload?.suit,
        };
        const { state, result } = applyGuess(room.state, player.id, action);
        room.state = state;
        room.lastActivityAt = Date.now();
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
        cb({ ok: true, result });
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
        room.state = startGame(room.state);
        room.lastActivityAt = Date.now();
        this.broadcastRoomState(room);
        this.broadcastRoomList();
        this.scheduleBotActions(room, DEAL_ANIMATION_LEAD_MS);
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
        hostName: host?.name ?? 'Host',
        playerCount: room.state.players.length,
        humanCount,
        botCount,
        maxPlayers: MAX_PLAYERS,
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

  private scheduleBotActions(room: RoomRecord, extraDelayMs = 0): void {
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
      return;
    }

    if (room.state.phase === 'playing' && room.state.currentTurnPlayerId) {
      const current = room.state.players.find(
        (p) => p.id === room.state.currentTurnPlayerId
      );
      if (!current || !current.isBot) return;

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
                const { state } = applyGuess(room.state, current.id, planned.action);
                room.state = state;
                room.lastActivityAt = Date.now();
                this.broadcastRoomState(room);

                if (room.state.phase === 'finished') {
                  this.broadcastRoomList();
                } else {
                  this.scheduleBotActions(
                    room,
                    randomDelayMs(
                      POST_GUESS_READ_PAUSE_MIN_MS,
                      POST_GUESS_READ_PAUSE_MAX_MS
                    )
                  );
                }
              } catch (err) {
                console.error('[Bot Guess Error]', err);
              }
            });
          });
        });
      });
    }
  }

  private clearBotTimers(room: RoomRecord): void {
    for (const timer of room.botTimers) {
      clearTimeout(timer);
    }
    room.botTimers.clear();
    room.botActivity = null;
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
      this.broadcastRoomState(room);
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
      if (p) p.isConnected = false;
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
      this.scheduleBotActions(room);
    }
  }

  private destroyRoom(room: RoomRecord): void {
    this.clearBotTimers(room);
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
        room.defaultBotDifficulty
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
