import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  AckResponse,
  BotDifficulty,
  CapsaCombo,
  Card,
  ClientGameState,
  ClientToServerEvents,
  GameModeId,
  GuessAction,
  GuessResult,
  HompimpaOrSuitChoice,
  RoomSummary,
  ServerToClientEvents,
  ServerUrlsInfo,
  SessionCredentials,
  Suit,
} from '@shared/types';

type TypedSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SESSION_STORAGE_KEY = 'kartu_boong_session_v1';
const NAME_STORAGE_KEY = 'kartu_boong_player_name_v1';

function readStoredSession(): SessionCredentials | null {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SessionCredentials>;
    if (parsed.sessionToken && parsed.playerId && parsed.roomId) {
      return parsed as SessionCredentials;
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredSession(session: SessionCredentials | null): void {
  try {
    if (!session) {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } else {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      localStorage.setItem(NAME_STORAGE_KEY, session.playerName);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function readStoredPlayerName(): string {
  try {
    return localStorage.getItem(NAME_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveStoredPlayerName(name: string): void {
  try {
    localStorage.setItem(NAME_STORAGE_KEY, name);
  } catch {
    // Ignore storage errors
  }
}

export interface UseGameSocketReturn {
  connected: boolean;
  reconnecting: boolean;
  gameState: ClientGameState | null;
  rooms: RoomSummary[];
  serverUrls: ServerUrlsInfo;
  error: string | null;
  clearError: () => void;
  refreshRooms: () => void;
  createRoom: (
    playerName: string,
    initialBots?: number,
    mode?: GameModeId
  ) => Promise<boolean>;
  joinRoom: (roomCode: string, playerName: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  kickOfflinePlayer: (playerId: string) => Promise<boolean>;
  addBot: (difficulty?: BotDifficulty) => Promise<boolean>;
  removeBot: (botId: string) => Promise<boolean>;
  setBotDifficulty: (difficulty: BotDifficulty, botId?: string) => Promise<boolean>;
  setGameMode: (mode: GameModeId) => Promise<boolean>;
  startGame: () => Promise<boolean>;
  submitHompimpaChoice: (choice: HompimpaOrSuitChoice) => Promise<boolean>;
  submitGuess: (action: GuessAction) => Promise<GuessResult | null>;
  submitEventAnswer: (suit: Suit) => Promise<boolean>;
  discardCapsaThrees: () => Promise<boolean>;
  playCapsaCards: (cards: Card[]) => Promise<CapsaCombo | null>;
  passCapsaTurn: () => Promise<boolean>;
  playAgain: () => Promise<boolean>;
  returnToLobby: () => Promise<boolean>;
  sendChat: (text: string) => Promise<boolean>;
}

export function useGameSocket(): UseGameSocketReturn {
  const socketRef = useRef<TypedSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(() => Boolean(readStoredSession()));
  const [gameState, setGameState] = useState<ClientGameState | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [serverUrls, setServerUrls] = useState<ServerUrlsInfo>({
    local: window.location.origin,
    lan: [],
  });
  const [error, setError] = useState<string | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const fetchRooms = useCallback((socket: TypedSocket) => {
    socket.emit('rooms:list', (res) => {
      if (res.ok) {
        setRooms(res.rooms);
        setServerUrls(res.serverUrls);
      }
    });
  }, []);

  useEffect(() => {
    const socket: TypedSocket = io(window.location.origin, {
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
    });
    socketRef.current = socket;

    const handleConnect = () => {
      setConnected(true);
      fetchRooms(socket);

      const saved = readStoredSession();
      if (saved?.sessionToken) {
        setReconnecting(true);
        socket.emit('session:reconnect', { sessionToken: saved.sessionToken }, (res) => {
          setReconnecting(false);
          if (res.ok) {
            saveStoredSession(res.session);
            setGameState(res.state);
            setServerUrls(res.state.serverUrls);
          } else {
            saveStoredSession(null);
            setGameState(null);
            setError(res.error);
          }
        });
      } else {
        setReconnecting(false);
      }
    };

    const handleDisconnect = () => {
      setConnected(false);
    };

    const handleGameState = (state: ClientGameState) => {
      setGameState(state);
      setServerUrls(state.serverUrls);
    };

    const handleRoomsUpdated = (updatedRooms: RoomSummary[]) => {
      setRooms(updatedRooms);
    };

    const handleKicked = (payload: { reason: string }) => {
      saveStoredSession(null);
      setGameState(null);
      setError(payload.reason);
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('game:state', handleGameState);
    socket.on('rooms:updated', handleRoomsUpdated);
    socket.on('room:kicked', handleKicked);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('game:state', handleGameState);
      socket.off('rooms:updated', handleRoomsUpdated);
      socket.off('room:kicked', handleKicked);
      socket.disconnect();
      socketRef.current = null;
    };
  }, [fetchRooms]);

  const refreshRooms = useCallback(() => {
    if (socketRef.current?.connected) {
      fetchRooms(socketRef.current);
    }
  }, [fetchRooms]);

  const emitSimpleAck = useCallback(
    (
      emitter: (socket: TypedSocket, cb: (res: AckResponse) => void) => void
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          setError('Koneksi ke server terputus. Mencoba menyambung kembali...');
          resolve(false);
          return;
        }
        emitter(socket, (res) => {
          if (res.ok) {
            setError(null);
            resolve(true);
          } else {
            setError(res.error);
            resolve(false);
          }
        });
      });
    },
    []
  );

  const createRoom = useCallback(
    (
      playerName: string,
      initialBots = 0,
      mode: GameModeId = 'classic'
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          setError('Belum terhubung ke server.');
          resolve(false);
          return;
        }
        saveStoredPlayerName(playerName.trim());
        socket.emit('room:create', { playerName, initialBots, mode }, (res) => {
          if (res.ok) {
            saveStoredSession(res.session);
            setGameState(res.state);
            setServerUrls(res.state.serverUrls);
            setError(null);
            resolve(true);
          } else {
            setError(res.error);
            resolve(false);
          }
        });
      });
    },
    []
  );

  const joinRoom = useCallback(
    (roomCode: string, playerName: string): Promise<boolean> => {
      return new Promise((resolve) => {
        const socket = socketRef.current;
        if (!socket?.connected) {
          setError('Belum terhubung ke server.');
          resolve(false);
          return;
        }
        saveStoredPlayerName(playerName.trim());
        socket.emit('room:join', { roomCode, playerName }, (res) => {
          if (res.ok) {
            saveStoredSession(res.session);
            setGameState(res.state);
            setServerUrls(res.state.serverUrls);
            setError(null);
            resolve(true);
          } else {
            setError(res.error);
            resolve(false);
          }
        });
      });
    },
    []
  );

  const leaveRoom = useCallback(async () => {
    const socket = socketRef.current;
    saveStoredSession(null);
    setGameState(null);
    setError(null);
    if (socket?.connected) {
      await new Promise<void>((resolve) => {
        socket.emit('room:leave', () => resolve());
      });
      fetchRooms(socket);
    }
  }, [fetchRooms]);

  const kickOfflinePlayer = useCallback(
    (playerId: string) =>
      emitSimpleAck((s, cb) => s.emit('room:kick_offline', { playerId }, cb)),
    [emitSimpleAck]
  );

  const addBot = useCallback(
    (difficulty?: BotDifficulty) =>
      emitSimpleAck((s, cb) =>
        difficulty
          ? s.emit('lobby:add_bot', { difficulty }, cb)
          : s.emit('lobby:add_bot', cb)
      ),
    [emitSimpleAck]
  );

  const removeBot = useCallback(
    (botId: string) =>
      emitSimpleAck((s, cb) => s.emit('lobby:remove_bot', { botId }, cb)),
    [emitSimpleAck]
  );

  const setBotDifficulty = useCallback(
    (difficulty: BotDifficulty, botId?: string) =>
      emitSimpleAck((s, cb) =>
        s.emit('lobby:set_bot_difficulty', { botId, difficulty }, cb)
      ),
    [emitSimpleAck]
  );

  const setGameMode = useCallback(
    (mode: GameModeId) =>
      emitSimpleAck((s, cb) => s.emit('lobby:set_mode', { mode }, cb)),
    [emitSimpleAck]
  );

  const startGame = useCallback(
    () => emitSimpleAck((s, cb) => s.emit('game:start', cb)),
    [emitSimpleAck]
  );

  const submitHompimpaChoice = useCallback(
    (choice: HompimpaOrSuitChoice) =>
      emitSimpleAck((s, cb) => s.emit('game:hompimpa_choice', { choice }, cb)),
    [emitSimpleAck]
  );

  const submitGuess = useCallback((action: GuessAction): Promise<GuessResult | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        setError('Koneksi ke server terputus.');
        resolve(null);
        return;
      }
      socket.emit('game:guess', action, (res) => {
        if (res.ok) {
          setError(null);
          resolve(res.result);
        } else {
          setError(res.error);
          resolve(null);
        }
      });
    });
  }, []);

  const submitEventAnswer = useCallback(
    (suit: Suit) =>
      emitSimpleAck((s, cb) => s.emit('game:event_answer', { suit }, cb)),
    [emitSimpleAck]
  );

  const discardCapsaThrees = useCallback(
    () => emitSimpleAck((s, cb) => s.emit('game:capsa_discard_threes', cb)),
    [emitSimpleAck]
  );

  const playCapsaCards = useCallback((cards: Card[]): Promise<CapsaCombo | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        setError('Koneksi ke server terputus.');
        resolve(null);
        return;
      }
      socket.emit('game:capsa_play', { cards }, (res) => {
        if (res.ok) {
          setError(null);
          resolve(res.combo);
        } else {
          setError(res.error);
          resolve(null);
        }
      });
    });
  }, []);

  const passCapsaTurn = useCallback(
    () => emitSimpleAck((s, cb) => s.emit('game:capsa_pass', cb)),
    [emitSimpleAck]
  );

  const playAgain = useCallback(
    () => emitSimpleAck((s, cb) => s.emit('game:play_again', cb)),
    [emitSimpleAck]
  );

  const returnToLobby = useCallback(
    () => emitSimpleAck((s, cb) => s.emit('game:return_lobby', cb)),
    [emitSimpleAck]
  );

  const sendChat = useCallback(
    (text: string) =>
      emitSimpleAck((s, cb) => s.emit('chat:send', { text }, cb)),
    [emitSimpleAck]
  );

  return {
    connected,
    reconnecting,
    gameState,
    rooms,
    serverUrls,
    error,
    clearError,
    refreshRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    kickOfflinePlayer,
    addBot,
    removeBot,
    setBotDifficulty,
    setGameMode,
    startGame,
    submitHompimpaChoice,
    submitGuess,
    submitEventAnswer,
    discardCapsaThrees,
    playCapsaCards,
    passCapsaTurn,
    playAgain,
    returnToLobby,
    sendChat,
  };
}
