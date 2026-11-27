import { Bot, Crown, Flame, MessageCircle, Trophy, User, WifiOff } from 'lucide-react';
import type { ClientGameState } from '@shared/types';
import { CardBackStack } from './PlayingCard';

interface TableSeatsProps {
  state: ClientGameState;
  selectedTargetId: string | null;
  onSelectTarget: (playerId: string) => void;
}

export function TableSeats({
  state,
  selectedTargetId,
  onSelectTarget,
}: TableSeatsProps) {
  const isMyTurn =
    state.phase === 'playing' &&
    state.meId !== null &&
    state.currentTurnPlayerId === state.meId;

  return (
    <section className="rounded-2xl border border-[#2f664b] bg-[#133324]/65 p-4 shadow-inner">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-bold tracking-wide text-[#f4ecda]">
            Kursi Meja (Searah Jarum Jam)
          </h2>
          {isMyTurn && (
            <span className="rounded border border-[#d4af5e]/60 bg-[#3a2a0f]/80 px-2 py-0.5 text-[11px] font-bold text-[#f4d78e]">
              Pilih salah satu lawan sebagai target
            </span>
          )}
        </div>
        <span className="text-xs font-semibold text-[#c5d9cb]">
          Kwartet Selesai:{' '}
          <strong className="font-mono text-[#f7eed8]">
            {state.completedSets.length}/13
          </strong>
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {state.players.map((player) => {
          const isMe = player.id === state.meId;
          const isCurrentTurn =
            state.phase === 'playing' && state.currentTurnPlayerId === player.id;
          const isTargetable = isMyTurn && !isMe && player.cardCount > 0;
          const isSelected = isTargetable && selectedTargetId === player.id;
          const isEmpty = player.cardCount === 0;
          const activeBotThought =
            state.botActivity?.playerId === player.id ? state.botActivity : null;

          return (
            <button
              key={player.id}
              type="button"
              disabled={!isTargetable}
              onClick={() => isTargetable && onSelectTarget(player.id)}
              className={`relative flex flex-col justify-between rounded-xl border-2 p-3 text-left transition-all ${
                isSelected
                  ? '-translate-y-0.5 border-[#b52b27] bg-[#fff7eb] shadow-[0_4px_0_#8e1f1c,0_10px_18px_rgba(8,22,15,0.4)]'
                  : isCurrentTurn
                    ? 'border-[#c89635] bg-[#fcf6e6] shadow-[0_4px_0_#8f681d,0_8px_16px_rgba(8,22,15,0.35)]'
                    : isTargetable
                      ? 'cursor-pointer border-[#cbbba0] bg-[#f7f1e3] shadow-[0_3px_0_#10291e] hover:-translate-y-0.5 hover:border-[#c89635] hover:bg-[#fffcf4]'
                      : 'cursor-default border-[#c4b498]/85 bg-[#f2ead8] shadow-[0_2px_0_#10291e]'
              } ${isEmpty ? 'opacity-65' : ''}`}
            >
              {/* Header: Seat + Name */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[10px] font-extrabold ${
                        isCurrentTurn
                          ? 'bg-[#c89635] text-[#211608]'
                          : 'bg-[#e3d7be] text-[#534634]'
                      }`}
                    >
                      {player.seatIndex + 1}
                    </span>
                    {player.isBot ? (
                      <Bot className="h-3.5 w-3.5 shrink-0 text-[#6e5f48]" />
                    ) : (
                      <User className="h-3.5 w-3.5 shrink-0 text-[#1f533b]" />
                    )}
                    <span className="truncate text-sm font-extrabold text-[#1f1a14]">
                      {player.name}
                    </span>
                    {player.isHost && (
                      <Crown className="h-3.5 w-3.5 shrink-0 text-[#b47c18]" />
                    )}
                  </div>

                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#726450]">
                    {isMe && (
                      <span className="font-bold text-[#1f533b]">Kursimu</span>
                    )}
                    {!isMe && (
                      <span>{player.isBot ? 'AI Bot' : 'Pemain LAN'}</span>
                    )}
                    {!player.isBot && !player.isConnected && (
                      <span className="inline-flex items-center gap-0.5 font-semibold text-[#b52b27]">
                        • <WifiOff className="h-3 w-3" /> Offline
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Status Stamps */}
              <div className="mt-2 flex min-h-5 flex-wrap gap-1">
                {isCurrentTurn && (
                  <span className="inline-flex items-center gap-1 rounded border border-[#b47c18]/40 bg-[#f6e3b4] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#6b4608]">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b52b27]" />
                    Giliran
                  </span>
                )}
                {isCurrentTurn && state.streakCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-bold text-[#fffaf0]">
                    <Flame className="h-3 w-3" />
                    {state.streakCount}x
                  </span>
                )}
                {isSelected && (
                  <span className="rounded bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-[#fffaf0]">
                    Target Dipilih
                  </span>
                )}
                {isEmpty && (
                  <span className="rounded border border-[#cbbba0] bg-[#e9dfc9] px-1.5 py-0.5 text-[10px] font-semibold text-[#6f624d]">
                    Habis (Dilewati)
                  </span>
                )}
              </div>

              {/* Natural Bot Thinking Bubble */}
              {activeBotThought && (
                <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-[#d6c293] bg-[#fffaf0] px-2 py-1.5 text-[11px] leading-snug text-[#4e3f27]">
                  <MessageCircle className="mt-0.5 h-3 w-3 shrink-0 animate-pulse text-[#b47c18]" />
                  <span className="italic">{activeBotThought.message}</span>
                </div>
              )}

              {/* Card Stack + Score Footer */}
              <div className="mt-2.5 flex items-center justify-between border-t border-[#dfd3bc] pt-2">
                <div className="flex items-center gap-2">
                  <CardBackStack count={player.cardCount} />
                  <div className="leading-tight">
                    <span className="block font-display text-sm font-extrabold text-[#1f1a14]">
                      {player.cardCount}
                    </span>
                    <span className="text-[10px] text-[#726450]">kartu</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-[#dccda9] bg-[#f4e8ca] px-2 py-1 text-xs font-extrabold text-[#6b4709]">
                  <Trophy className="h-3.5 w-3.5 text-[#a67317]" />
                  <span>{player.score}</span>
                </div>
              </div>

              {/* Completed Ranks */}
              {player.completedRanks.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {player.completedRanks.map((rank) => (
                    <span
                      key={rank}
                      className="rounded border border-[#d2c09b] bg-[#fffdf7] px-1.5 py-0.5 font-display text-[10px] font-bold text-[#3f3527]"
                      title={`Kwartet angka ${rank}`}
                    >
                      {rank}
                    </span>
                  ))}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
