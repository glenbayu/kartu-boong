import { useState, type ReactNode } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  Flame,
  Layers,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  Trash2,
  User,
  Wifi,
} from 'lucide-react';
import {
  BOT_DIFFICULTIES,
  BOT_DIFFICULTY_META,
  GAME_MODE_META,
  GAME_MODES,
  getBotDifficultyDescription,
} from '@shared/constants';
import type { BotDifficulty, ClientGameState, GameModeId } from '@shared/types';
import { ChatPanel } from './ChatPanel';
import {
  formatOfflineKickCountdown,
  offlineKickSecondsRemaining,
  useOfflineKickClock,
} from '../hooks/useOfflineKickClock';

interface LobbyScreenProps {
  state: ClientGameState;
  compactLandscape?: boolean;
  mobileControls?: ReactNode;
  onAddBot: (difficulty?: BotDifficulty) => Promise<boolean>;
  onRemoveBot: (botId: string) => Promise<boolean>;
  onKickOfflinePlayer: (playerId: string) => Promise<boolean>;
  onSetBotDifficulty: (difficulty: BotDifficulty, botId?: string) => Promise<boolean>;
  onSetGameMode: (mode: GameModeId) => Promise<boolean>;
  onStartGame: () => Promise<boolean>;
  onLeaveRoom: () => Promise<void>;
  onSendChat: (text: string) => Promise<boolean>;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy copy
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function LobbyScreen({
  state,
  compactLandscape = false,
  mobileControls,
  onAddBot,
  onRemoveBot,
  onKickOfflinePlayer,
  onSetBotDifficulty,
  onSetGameMode,
  onStartGame,
  onLeaveRoom,
  onSendChat,
}: LobbyScreenProps) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const me = state.players.find((p) => p.id === state.meId);
  const isHost = Boolean(me?.isHost);
  const modeMeta = GAME_MODE_META[state.mode];
  const clockNow = useOfflineKickClock(state.players);
  const canStart =
    state.players.length >= modeMeta.minPlayers &&
    state.players.length <= modeMeta.maxPlayers;
  const canAddBot = state.players.length < modeMeta.maxPlayers;
  const shareUrl = state.serverUrls.lan[0] ?? state.serverUrls.local;

  const handleCopy = async (text: string) => {
    const ok = await copyTextSafe(text);
    if (ok) {
      setCopiedUrl(text);
      setTimeout(() => setCopiedUrl(null), 2000);
    }
  };

  const handleFillToMin = async () => {
    setBusy(true);
    const needed = Math.max(0, modeMeta.minPlayers - state.players.length);
    for (let i = 0; i < needed; i++) {
      await onAddBot();
    }
    setBusy(false);
  };

  const handleSwitchMode = async (mode: GameModeId) => {
    if (mode === state.mode) return;
    setBusy(true);
    await onSetGameMode(mode);
    setBusy(false);
  };

  const handleStart = async () => {
    setBusy(true);
    await onStartGame();
    setBusy(false);
  };

  const handleKickOfflinePlayer = async (playerId: string, playerName: string) => {
    if (
      !window.confirm(
        `Kick ${playerName} dari room karena sudah offline lebih dari 1 menit?`
      )
    ) {
      return;
    }
    setBusy(true);
    await onKickOfflinePlayer(playerId);
    setBusy(false);
  };

  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-clip touch-pan-y">
      {/* Wooden Top Rail */}
      <header
        className={`wood-rail shrink-0 border-b-2 border-[#b89352]/70 shadow-md ${
          compactLandscape ? 'px-3 py-1.5' : 'px-3 py-2 sm:px-4 sm:py-3'
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="font-display text-base font-extrabold text-[#faf5ea] sm:text-xl">
              {modeMeta.name}
            </span>
            <span className="rounded border border-[#b89352]/60 bg-[#29170d] px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-[#f3d99d] sm:px-2.5 sm:text-xs">
              ROOM {state.roomCode}
            </span>
            <span
              className={`hidden rounded px-2 py-0.5 text-[10px] font-extrabold uppercase sm:inline-block ${
                state.mode === 'capsa_banting'
                  ? 'bg-[#b52b27] text-[#fffaf0]'
                  : 'bg-[#1f533b] text-[#faf5ea]'
              }`}
            >
              {modeMeta.tagline}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {mobileControls}
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2.5 py-1.5 text-xs font-bold text-[#f0e3cb] transition hover:border-[#b52b27] hover:bg-[#4a1816] sm:px-3"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div
        className={`mx-auto flex w-full flex-1 flex-col justify-center ${
          compactLandscape
            ? 'max-w-none px-3 py-3'
            : 'max-w-5xl px-3 py-5 sm:px-4 sm:py-8'
        }`}
      >
        <div
          className={`grid items-start ${
            compactLandscape
              ? 'grid-cols-12 gap-3'
              : 'gap-4 sm:gap-6 md:grid-cols-12'
          }`}
        >
          {/* Left: Players Ledger */}
          <div
            className={`paper-sheet relative min-w-0 rounded-2xl border border-[#c8b89a] ${
              compactLandscape
                ? 'col-span-7 p-3'
                : 'p-4 sm:p-6 md:col-span-7'
            }`}
          >
            <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#dfd3bc]" />

            <div className="relative">
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#dfd3bc] ${
                  compactLandscape ? 'mb-2 pb-1.5' : 'mb-4 pb-3'
                }`}
              >
                <div>
                  <h1
                    className={`font-display font-bold text-[#1f1a14] ${
                      compactLandscape ? 'text-lg' : 'text-2xl'
                    }`}
                  >
                    Kursi Pemain ({state.players.length}/{modeMeta.maxPlayers})
                  </h1>
                  <p className={`${compactLandscape ? 'text-[10px]' : 'text-xs'} text-[#6a5e4b]`}>
                    Urutan duduk di bawah ini adalah arah giliran searah jarum jam.
                  </p>
                </div>
                <span
                  className={`rounded-md border px-2.5 py-1 text-xs font-bold ${
                    canStart
                      ? 'border-[#1f533b]/30 bg-[#e2f2e9] text-[#174630]'
                      : 'border-[#b8862b]/40 bg-[#f8ecd1] text-[#7a5310]'
                  }`}
                >
                  {canStart
                    ? 'Meja siap dimulai'
                    : modeMeta.minPlayers === modeMeta.maxPlayers
                      ? `Butuh tepat ${modeMeta.minPlayers} pemain`
                      : `Butuh minimal ${modeMeta.minPlayers} pemain`}
                </span>
              </div>

              <div
                className={
                  compactLandscape
                    ? 'grid grid-cols-2 gap-1'
                    : 'flex flex-col gap-2'
                }
              >
                {state.players.map((player, index) => (
                  <div
                    key={player.id}
                    className={`flex items-center justify-between rounded-xl border ${
                      compactLandscape ? 'px-2 py-1' : 'px-3.5 py-2.5'
                    } ${
                      player.id === state.meId
                        ? 'border-[#1f533b]/55 bg-[#eef7f1]'
                        : 'border-[#ddd0b8] bg-[#fffdf7]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div
                        className={`flex shrink-0 items-center justify-center rounded-lg border border-[#d6c8ad] bg-[#f4ecda] font-display font-extrabold text-[#4a3e2d] ${
                          compactLandscape ? 'h-7 w-7 text-xs' : 'h-9 w-9 text-sm'
                        }`}
                      >
                        #{index + 1}
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {player.isBot ? (
                            <Bot className="h-4 w-4 shrink-0 text-[#5c4e3a]" />
                          ) : (
                            <User className="h-4 w-4 shrink-0 text-[#1f533b]" />
                          )}
                          <span
                            className={`truncate font-extrabold text-[#1f1a14] ${
                              compactLandscape ? 'text-xs' : 'text-sm'
                            }`}
                          >
                            {player.name}
                          </span>
                          {player.id === state.meId && (
                            <span className="rounded bg-[#1f533b] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#faf5ea]">
                              Kamu
                            </span>
                          )}
                          {player.isHost && (
                            <span className="inline-flex items-center gap-0.5 rounded border border-[#c89635]/50 bg-[#f7e7c2] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#6e4a0c]">
                              <Crown className="h-3 w-3" />
                              Host
                            </span>
                          )}
                          {player.isBot && (
                            <span className="rounded border border-[#c8b89a] bg-[#efe5cf] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#5c4f3d]">
                              AI Bot
                            </span>
                          )}
                          {player.isBot && !isHost && player.botDifficulty && (
                            <span className="rounded border border-[#c89635]/50 bg-[#f7e7c2] px-1.5 py-0.5 text-[10px] font-bold text-[#6e4a0c]">
                              {BOT_DIFFICULTY_META[player.botDifficulty].label}
                            </span>
                          )}
                        </div>
                        <p className={`mt-0.5 ${compactLandscape ? 'text-[10px]' : 'text-xs'} text-[#726450]`}>
                          {player.isBot
                            ? getBotDifficultyDescription(
                                player.botDifficulty ?? state.defaultBotDifficulty,
                                state.mode
                              )
                            : player.isConnected
                              ? 'Terhubung'
                              : `Offline · kick tersedia ${
                                  player.disconnectedAt === null
                                    ? 'setelah 1:00'
                                    : formatOfflineKickCountdown(
                                        offlineKickSecondsRemaining(
                                          player.disconnectedAt,
                                          clockNow
                                        )
                                      )
                                }`}
                        </p>
                      </div>
                    </div>

                    {isHost && player.isBot && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        <select
                          aria-label={`Level ${player.name}`}
                          disabled={busy}
                          value={player.botDifficulty ?? state.defaultBotDifficulty}
                          onChange={(e) =>
                            void onSetBotDifficulty(
                              e.target.value as BotDifficulty,
                              player.id
                            )
                          }
                          className="cursor-pointer rounded-lg border border-[#c8b89a] bg-[#f7f1e3] px-2 py-1 text-[11px] font-bold text-[#3f3527] outline-none transition hover:border-[#1f533b] focus:border-[#1f533b]"
                        >
                          {BOT_DIFFICULTIES.map((diff) => (
                            <option key={diff} value={diff}>
                              {BOT_DIFFICULTY_META[diff].label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onRemoveBot(player.id)}
                          className="rounded-lg p-1.5 text-[#85755e] transition hover:bg-[#fbe8e6] hover:text-[#b52b27]"
                          title={`Hapus ${player.name}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    )}
                    {isHost && !player.isBot && !player.isConnected && (
                      <button
                        type="button"
                        disabled={
                          busy ||
                          offlineKickSecondsRemaining(
                            player.disconnectedAt,
                            clockNow
                          ) > 0
                        }
                        onClick={() =>
                          void handleKickOfflinePlayer(player.id, player.name)
                        }
                        className="ml-2 shrink-0 rounded-lg border border-[#b52b27]/40 px-2 py-1 text-[10px] font-extrabold text-[#9b221e] transition hover:bg-[#faecea] disabled:cursor-wait disabled:opacity-45"
                        title={`Kick tersedia setelah offline selama 1 menit`}
                      >
                        {offlineKickSecondsRemaining(
                          player.disconnectedAt,
                          clockNow
                        ) > 0
                          ? formatOfflineKickCountdown(
                              offlineKickSecondsRemaining(
                                player.disconnectedAt,
                                clockNow
                              )
                            )
                          : 'Kick'}
                      </button>
                    )}
                  </div>
                ))}

                {Array.from({
                  length: Math.max(0, modeMeta.minPlayers - state.players.length),
                }).map((_, idx) => (
                  <div
                    key={`empty-${idx}`}
                    className="paper-inset flex items-center justify-center rounded-xl border border-dashed border-[#c7b799] py-3 text-xs font-medium text-[#7c6e58]"
                  >
                    Kursi kosong — undang teman di LAN atau tambahkan AI Bot
                  </div>
                ))}
              </div>

              {/* Lobby Chat */}
              <div
                className={`border-t border-[#dfd3bc] ${
                  compactLandscape ? 'mt-2 pt-1.5' : 'mt-4 pt-3.5'
                }`}
              >
                <div className="mb-1 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#5c503f]">
                  <MessageSquare className="h-3.5 w-3.5 text-[#a67317]" />
                  <span>Obrolan Lobby</span>
                </div>
                <ChatPanel
                  messages={state.chatMessages}
                  meId={state.meId}
                  onSendChat={onSendChat}
                  listClassName={compactLandscape ? 'h-16' : 'h-32'}
                  compact
                />
              </div>
            </div>
          </div>

          {/* Right: Invitation Slip + Host Controls */}
          <div
            className={
              compactLandscape
                ? 'col-span-5 flex min-w-0 flex-col gap-3'
                : 'flex min-w-0 flex-col gap-5 md:col-span-5'
            }
          >
            {/* LAN Invitation Slip */}
            <div
              className={`paper-sheet relative min-w-0 rounded-2xl border border-[#c8b89a] ${
                compactLandscape ? 'p-3' : 'p-5'
              }`}
            >
              <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#dfd3bc]" />
              <div className="relative">
                <div className="mb-3 flex items-center justify-between border-b border-[#dfd3bc] pb-2.5">
                  <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#1f533b]">
                    <Wifi className="h-4 w-4" />
                    Kartu Undangan LAN
                  </span>
                </div>

                {/* Letterpress Room Code */}
                <div className="mb-3 flex items-center justify-between rounded-xl border border-[#d4c4a6] bg-[#fffdf7] px-4 py-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#7a6c56]">
                      Kode Room
                    </p>
                    <p className="font-mono text-2xl font-extrabold tracking-[0.22em] text-[#1f1a14]">
                      {state.roomCode}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopy(state.roomCode)}
                    className="btn-paper inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold"
                  >
                    {copiedUrl === state.roomCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#1f533b]" />
                        <span>Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[#6a5e4b]">
                  Buka alamat ini dari HP atau laptop lain di jaringan Wi-Fi yang sama:
                </p>

                <div className="mt-2.5 flex flex-col gap-2">
                  {(state.serverUrls.lan.length > 0
                    ? state.serverUrls.lan
                    : [state.serverUrls.local]
                  ).map((url) => (
                    <div
                      key={url}
                      className="flex items-center justify-between gap-2 rounded-lg border border-[#d6c8ad] bg-[#fffdf7] px-3 py-2"
                    >
                      <code className="truncate font-mono text-xs font-semibold text-[#1f533b]">
                        {url}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(url)}
                        className="shrink-0 rounded-md border border-[#d1c2a5] bg-[#f4ecda] px-2 py-1 text-[11px] font-bold text-[#3f3527] hover:bg-[#ece1c9]"
                      >
                        {copiedUrl === url ? 'Disalin' : 'Salin'}
                      </button>
                    </div>
                  ))}
                </div>

                {shareUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(`${shareUrl} (Kode Room: ${state.roomCode})`)
                    }
                    className="btn-paper mt-3 w-full rounded-xl py-2 text-xs font-bold"
                  >
                    {copiedUrl?.includes('Kode Room')
                      ? 'Link & Kode Room Disalin!'
                      : 'Salin Link + Kode Room'}
                  </button>
                )}
              </div>
            </div>

            {/* Host Controls Card */}
            <div
              className={`paper-sheet relative min-w-0 rounded-2xl border border-[#c8b89a] ${
                compactLandscape ? 'p-3' : 'p-5'
              }`}
            >
              <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#dfd3bc]" />
              <div className="relative">
                {isHost ? (
                  <div className={`flex flex-col ${compactLandscape ? 'gap-1.5' : 'gap-3'}`}>
                    <h2 className={`font-display font-bold text-[#1f1a14] ${compactLandscape ? 'text-sm' : 'text-lg'}`}>
                      Pengaturan Meja
                    </h2>

                    {/* Mode Switcher (Host only) */}
                    <div className={`paper-inset rounded-xl border border-[#d6c8ad] ${compactLandscape ? 'p-1.5' : 'p-2.5'}`}>
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5b4f3d]">
                        Mode Permainan
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {GAME_MODES.map((modeId) => {
                          const m = GAME_MODE_META[modeId];
                          const active = state.mode === modeId;
                          const tooManyForMode = state.players.length > m.maxPlayers;
                          const isCapsa = modeId === 'capsa_banting';
                          return (
                            <button
                              key={modeId}
                              type="button"
                              disabled={busy || tooManyForMode}
                              onClick={() => void handleSwitchMode(modeId)}
                              className={`inline-flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-extrabold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                                active
                                  ? isCapsa
                                    ? 'border-[#8e1f1c] bg-[#b52b27] text-[#fffaf0] shadow-[0_1.5px_0_#741815]'
                                    : 'border-[#103121] bg-[#1f533b] text-[#faf5ea] shadow-[0_1.5px_0_#103121]'
                                  : 'border-[#cbbba0] bg-[#fffdf7] text-[#3f3527] hover:border-[#1f533b]'
                              }`}
                            >
                              {isCapsa ? (
                                <Flame className="h-3 w-3 shrink-0" />
                              ) : (
                                <Layers className="h-3 w-3 shrink-0" />
                              )}
                              <span>{m.name}</span>
                            </button>
                          );
                        })}
                      </div>
                      {state.mode === 'classic' && state.players.length > 4 && (
                        <p className="mt-1 text-[9px] font-semibold text-[#9b221e]">
                          Hapus {state.players.length - 4} kursi dulu untuk pindah ke Capsa Banting (khusus 4 pemain).
                        </p>
                      )}
                    </div>

                    {/* 5-Tier AI Bot Difficulty Selector (sets default + applies to all bots) */}
                    <div className={`paper-inset rounded-xl border border-[#d6c8ad] ${compactLandscape ? 'p-1.5' : 'p-3'}`}>
                      <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-[#5b4f3d]">
                        Level Kecerdasan AI Bot
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {BOT_DIFFICULTIES.map((diff) => {
                          const active = state.defaultBotDifficulty === diff;
                          return (
                            <button
                              key={diff}
                              type="button"
                              disabled={busy}
                              onClick={() => void onSetBotDifficulty(diff)}
                              className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                                active
                                  ? 'border-[#103121] bg-[#1f533b] text-[#faf5ea] shadow-[0_1.5px_0_#103121]'
                                  : 'border-[#cbbba0] bg-[#fffdf7] text-[#3f3527] hover:border-[#1f533b]'
                              }`}
                            >
                              {BOT_DIFFICULTY_META[diff].label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="mt-1 text-[9px] leading-tight text-[#6a5e4b]">
                        {getBotDifficultyDescription(state.defaultBotDifficulty, state.mode)}{' '}
                        <span className="text-[#8a7c65]">
                          (Bisa juga diubah satu per satu di daftar kursi.)
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={!canAddBot || busy}
                      onClick={() => void onAddBot()}
                      className={`btn-paper inline-flex items-center justify-center gap-2 rounded-xl font-bold disabled:cursor-not-allowed disabled:opacity-45 ${
                        compactLandscape ? 'px-2 py-1.5 text-xs' : 'px-4 py-2.5 text-sm'
                      }`}
                    >
                      <Plus className="h-4 w-4" />
                      <span>Tambah AI Bot</span>
                    </button>

                    {state.players.length < modeMeta.minPlayers && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleFillToMin}
                        className="btn-brass inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-extrabold disabled:opacity-50"
                      >
                        <Bot className="h-4 w-4" />
                        <span>
                          Isi Bot hingga {modeMeta.minPlayers} Pemain (+
                          {modeMeta.minPlayers - state.players.length} Bot)
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!canStart || busy}
                      onClick={handleStart}
                      className={`btn-crimson mt-1 inline-flex items-center justify-center gap-2 rounded-xl font-extrabold disabled:cursor-not-allowed disabled:opacity-45 ${
                        compactLandscape ? 'px-2 py-2 text-sm' : 'px-5 py-3.5 text-base'
                      }`}
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Bagi Kartu & Mulai</span>
                    </button>
                  </div>
                ) : (
                  <div className="py-2 text-center">
                    <p className="font-display text-base font-bold text-[#1f1a14]">
                      Menunggu Host Memulai ({modeMeta.name})
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#6a5e4b]">
                      {state.mode === 'capsa_banting'
                        ? 'Permainan Capsa Banting dimulai dengan fase buang angka 3, lalu pemegang 3♠ (Waru) bebas jalan duluan.'
                        : 'Permainan akan langsung masuk fase pembagian kartu & Hompimpa begitu host menekan tombol Mulai.'}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
