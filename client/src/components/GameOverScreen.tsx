import { useState, type ReactNode } from 'react';
import { Bot, Crown, LogOut, RotateCcw, Sparkles, User, Users } from 'lucide-react';
import { GAME_MODE_META, SUIT_META } from '@shared/constants';
import type { ClientGameState } from '@shared/types';
import {
  formatOfflineKickCountdown,
  offlineKickSecondsRemaining,
  useOfflineKickClock,
} from '../hooks/useOfflineKickClock';

interface GameOverScreenProps {
  state: ClientGameState;
  compactLandscape?: boolean;
  mobileControls?: ReactNode;
  onPlayAgain: () => Promise<boolean>;
  onReturnToLobby: () => Promise<boolean>;
  onLeaveRoom: () => Promise<void>;
  onKickOfflinePlayer: (playerId: string) => Promise<boolean>;
}

export function GameOverScreen({
  state,
  compactLandscape = false,
  mobileControls,
  onPlayAgain,
  onReturnToLobby,
  onLeaveRoom,
  onKickOfflinePlayer,
}: GameOverScreenProps) {
  const [busy, setBusy] = useState(false);

  const me = state.players.find((p) => p.id === state.meId);
  const isHost = Boolean(me?.isHost);
  const isCapsa = state.mode === 'capsa_banting';
  const modeMeta = GAME_MODE_META[state.mode];
  const clockNow = useOfflineKickClock(state.players);
  const isTie = !isCapsa && state.winnerIds.length > 1;
  const winners = state.players.filter((p) => state.winnerIds.includes(p.id));
  const topScore = winners[0]?.score ?? 0;

  const capsaFinishMap = new Map(
    (state.capsa?.finishOrder ?? []).map((rec) => [rec.playerId, rec])
  );
  const capsaChampion = state.capsa?.finishOrder[0] ?? null;

  const standings = [...state.players].sort((a, b) => {
    if (isCapsa) {
      const pa = capsaFinishMap.get(a.id)?.place ?? 99;
      const pb = capsaFinishMap.get(b.id)?.place ?? 99;
      if (pa !== pb) return pa - pb;
      return a.seatIndex - b.seatIndex;
    }
    if (b.score !== a.score) return b.score - a.score;
    return a.seatIndex - b.seatIndex;
  });

  const handlePlayAgain = async () => {
    setBusy(true);
    await onPlayAgain();
    setBusy(false);
  };

  const handleReturnLobby = async () => {
    setBusy(true);
    await onReturnToLobby();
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
    <div className={`flex flex-col overflow-x-hidden ${compactLandscape ? 'min-h-full' : 'min-h-[100dvh]'}`}>
      {/* Top Wooden Rail */}
      <header className="wood-rail border-b-2 border-[#b89352]/70 px-3 py-2 shadow-md sm:px-4">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-display text-base font-extrabold text-[#faf5ea] sm:text-lg">
              {modeMeta.name}
            </span>
            <span className="rounded border border-[#b89352]/55 bg-[#29170d] px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[#f3d99d] sm:text-xs">
              ROOM {state.roomCode}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[#dfc382] sm:text-xs">
              {isCapsa ? 'Peringkat 1–4 Selesai' : '13/13 Kwartet Selesai'}
            </span>
            {mobileControls}
          </div>
        </div>
      </header>

      {/* Center Scorecard Certificate */}
      <div
        className={`mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center ${
          compactLandscape ? 'px-3 py-3' : 'px-3 py-5 sm:px-4 sm:py-8'
        }`}
      >
        <article
          className={`paper-sheet relative rounded-2xl border-2 border-[#b89352] ${
            compactLandscape ? 'p-4' : 'p-4 sm:p-8'
          }`}
        >
          {/* Classic Playing-Card Double Frame */}
          <div className="pointer-events-none absolute inset-2.5 rounded-xl border border-[#d6c5a3]" />

          {/* Four Corner Suit Pips */}
          <span className="pointer-events-none absolute top-4 left-4 text-sm text-[#1c1917]/35 select-none">
            ♠
          </span>
          <span className="pointer-events-none absolute top-4 right-4 text-sm text-[#b91c1c]/45 select-none">
            ♥
          </span>
          <span className="pointer-events-none absolute bottom-4 left-4 text-sm text-[#b91c1c]/45 select-none">
            ♦
          </span>
          <span className="pointer-events-none absolute right-4 bottom-4 text-sm text-[#1c1917]/35 select-none">
            ♣
          </span>

          <div className="relative">
            {/* Editorial Header */}
            <div className="border-b-2 border-double border-[#cbb894] pb-5 text-center">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#8a6219]">
                Hasil Akhir {modeMeta.name}
              </p>

              <h1 className="font-display mt-2 text-3xl font-extrabold tracking-tight text-[#1f1a14] sm:text-4xl">
                {isCapsa
                  ? `${winners[0]?.name ?? 'Pemenang'} Juara 1!`
                  : isTie
                    ? 'Pertandingan Seri!'
                    : `${winners[0]?.name ?? 'Pemenang'} Menang!`}
              </h1>

              <p className="mt-2 text-sm text-[#5c503f]">
                {isCapsa ? (
                  capsaChampion?.reason === 'dragon' ? (
                    <>
                      Menang instan lewat{' '}
                      <strong className="font-extrabold text-[#b52b27]">
                        DRAGON (13 kartu lengkap 3–2)
                      </strong>
                      !
                    </>
                  ) : (
                    <>
                      Menghabiskan 13 kartu paling cepat di antara seluruh 4 pemain.
                    </>
                  )
                ) : isTie ? (
                  <>
                    Juara bersama dengan{' '}
                    <strong className="font-extrabold text-[#b52b27]">
                      {topScore} poin
                    </strong>
                    :{' '}
                    <strong className="text-[#1f1a14]">
                      {winners.map((w) => w.name).join(' & ')}
                    </strong>
                  </>
                ) : (
                  <>
                    Meraih skor tertinggi{' '}
                    <strong className="font-extrabold text-[#b52b27]">
                      {topScore} kwartet
                    </strong>{' '}
                    dari seluruh 13 set kartu.
                  </>
                )}
              </p>
            </div>

            {/* Printed Scorecard Standings Table */}
            <div className="mt-5 overflow-hidden rounded-xl border border-[#d3c3a4] bg-[#fffdf7]">
              <div className="grid grid-cols-12 border-b border-[#dfd3bc] bg-[#f3ead6] px-4 py-2 text-[11px] font-extrabold uppercase tracking-wider text-[#6a5c47]">
                <div className="col-span-2">Pos</div>
                <div className="col-span-7">
                  {isCapsa ? 'Pemain & Keterangan' : 'Pemain & Kwartet'}
                </div>
                <div className="col-span-3 text-right">
                  {isCapsa ? 'Status' : 'Poin'}
                </div>
              </div>

              <div className="divide-y divide-[#e6dac3]">
                {standings.map((player, index) => {
                  const isWinner = state.winnerIds.includes(player.id);
                  const isMe = player.id === state.meId;
                  const capsaRec = isCapsa ? capsaFinishMap.get(player.id) : undefined;
                  const place = capsaRec?.place ?? index + 1;

                  return (
                    <div
                      key={player.id}
                      className={`grid grid-cols-12 items-center px-4 py-3.5 ${
                        isWinner
                          ? 'bg-[#fcf3dc]'
                          : isMe
                            ? 'bg-[#eff7f2]'
                            : ''
                      }`}
                    >
                      {/* Rank Column */}
                      <div className="col-span-2">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border font-display text-sm font-extrabold ${
                            isWinner
                              ? 'border-[#b8862b] bg-[#c89635] text-[#211608]'
                              : isCapsa && place === 4
                                ? 'border-[#d9aba8] bg-[#faecea] text-[#9b221e]'
                                : 'border-[#d6c8ad] bg-[#f4ecda] text-[#5c503f]'
                          }`}
                        >
                          #{place}
                        </span>
                      </div>

                      {/* Player Name & Details */}
                      <div className="col-span-7 pr-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {player.isBot ? (
                            <Bot className="h-4 w-4 shrink-0 text-[#6e5f48]" />
                          ) : (
                            <User className="h-4 w-4 shrink-0 text-[#1f533b]" />
                          )}
                          <span className="text-sm font-extrabold text-[#1f1a14]">
                            {player.name}
                          </span>
                          {isMe && (
                            <span className="rounded bg-[#1f533b] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#faf5ea]">
                              Kamu
                            </span>
                          )}
                          {isWinner && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#fffaf0]">
                              <Crown className="h-3 w-3" />
                              Juara 1
                            </span>
                          )}
                          {capsaRec?.reason === 'dragon' && (
                            <span className="inline-flex items-center gap-0.5 rounded bg-[#c89635] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#211608]">
                              <Sparkles className="h-3 w-3" />
                              Dragon
                            </span>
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
                              className="rounded border border-[#b52b27]/35 px-1.5 py-0.5 text-[9px] font-extrabold text-[#9b221e] hover:bg-[#faecea] disabled:cursor-wait disabled:opacity-40"
                              title="Kick pemain yang offline lebih dari 1 menit"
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

                        {isCapsa ? (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {capsaRec?.reason === 'last_standing' &&
                            capsaRec.remainingCards &&
                            capsaRec.remainingCards.length > 0 ? (
                              <>
                                <span className="text-[11px] font-semibold text-[#7a6c56]">
                                  Sisa {capsaRec.remainingCards.length} kartu:
                                </span>
                                {capsaRec.remainingCards.map((c) => {
                                  const sm = SUIT_META[c.suit];
                                  return (
                                    <span
                                      key={`${c.rank}-${c.suit}`}
                                      className={`rounded border border-[#d6c7aa] bg-[#f7f1e3] px-1 py-0.5 font-display text-[10px] font-extrabold leading-none ${
                                        sm.color === 'red'
                                          ? 'text-[#b91c1c]'
                                          : 'text-[#1c1917]'
                                      }`}
                                    >
                                      {c.rank}
                                      {sm.symbol}
                                    </span>
                                  );
                                })}
                              </>
                            ) : (
                              <span className="text-xs text-[#6a5e4b]">
                                {capsaRec?.reason === 'dragon'
                                  ? 'Menang langsung lewat 13 kartu lengkap 3–2'
                                  : 'Berhasil menghabiskan seluruh kartu'}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {player.completedRanks.length > 0 ? (
                              player.completedRanks.map((rank) => (
                                <span
                                  key={rank}
                                  className="rounded border border-[#d6c7aa] bg-[#f7f1e3] px-1.5 py-0.5 font-display text-[11px] font-bold text-[#3c3123]"
                                >
                                  {rank}
                                </span>
                              ))
                            ) : (
                              <span className="text-xs italic text-[#8e806b]">
                                Belum mencetak kwartet
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Score / Status Tally */}
                      <div className="col-span-3 text-right">
                        {isCapsa ? (
                          <span
                            className={`inline-block rounded-lg px-2 py-1 text-xs font-extrabold ${
                              place === 1
                                ? 'bg-[#b52b27] text-[#fffaf0]'
                                : place === 4
                                  ? 'border border-[#e3bdb9] bg-[#faecea] text-[#9b221e]'
                                  : 'border border-[#d6c7aa] bg-[#f4ecda] text-[#4a3e2d]'
                            }`}
                          >
                            {place === 4 ? 'Kalah' : `Juara ${place}`}
                          </span>
                        ) : (
                          <>
                            <span
                              className={`font-display text-2xl font-extrabold leading-none ${
                                isWinner ? 'text-[#b52b27]' : 'text-[#1f1a14]'
                              }`}
                            >
                              {player.score}
                            </span>
                            <span className="block text-[11px] font-semibold text-[#7a6c56]">
                              poin
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer Action Buttons */}
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {isHost ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePlayAgain}
                    className="btn-crimson inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-extrabold disabled:opacity-50"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Main Lagi</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReturnLobby}
                    className="btn-forest inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-extrabold disabled:opacity-50"
                  >
                    <Users className="h-4 w-4" />
                    <span>Kembali ke Lobby</span>
                  </button>
                </>
              ) : (
                <p className="w-full text-center text-xs font-semibold text-[#6a5e4b]">
                  Menunggu host menekan tombol <strong>Main Lagi</strong> atau kembali ke lobby...
                </p>
              )}

              <button
                type="button"
                onClick={onLeaveRoom}
                className="btn-paper inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"
              >
                <LogOut className="h-4 w-4" />
                <span>Keluar Room</span>
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
