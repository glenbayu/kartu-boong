import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, Flame, Loader2, Send, Sparkles, Target, X } from 'lucide-react';
import {
  formatCardLabel,
  RANK_META,
  RANKS,
  SUIT_META,
  SUITS,
} from '@shared/constants';
import type { ClientGameState, GuessAction, Rank, Suit } from '@shared/types';

interface GuessBarProps {
  state: ClientGameState;
  selectedTargetId: string | null;
  selectedRank: Rank | null;
  selectedSuit: Suit | null;
  submitting: boolean;
  compactLandscape?: boolean;
  onSelectTarget: (targetId: string) => void;
  onSelectRank: (rank: Rank) => void;
  onSelectSuit: (suit: Suit) => void;
  onSubmitGuess: (action: GuessAction) => Promise<void>;
}

export function GuessBar({
  state,
  selectedTargetId,
  selectedRank,
  selectedSuit,
  submitting,
  compactLandscape = false,
  onSelectTarget,
  onSelectRank,
  onSelectSuit,
  onSubmitGuess,
}: GuessBarProps) {
  const isMyTurn =
    state.phase === 'playing' &&
    state.meId !== null &&
    state.currentTurnPlayerId === state.meId;

  const currentPlayer = state.players.find(
    (p) => p.id === state.currentTurnPlayerId
  );
  const validTargets = state.players.filter(
    (p) => p.id !== state.meId && p.cardCount > 0
  );

  const ownedRanks = RANKS.filter((rank) =>
    state.myHand.some((card) => card.rank === rank)
  );
  const missingSuitsForSelectedRank = selectedRank
    ? SUITS.filter(
        (suit) =>
          !state.myHand.some(
            (card) => card.rank === selectedRank && card.suit === suit
          )
      )
    : [];

  const targetPlayer = validTargets.find((p) => p.id === selectedTargetId);
  const canSubmit = Boolean(
    isMyTurn &&
      !submitting &&
      targetPlayer &&
      selectedRank &&
      selectedSuit &&
      missingSuitsForSelectedRank.includes(selectedSuit)
  );

  const lastResult = state.lastGuessResult;
  const [clockNow, setClockNow] = useState(Date.now());
  const serverOffsetRef = useRef(state.serverNow - Date.now());

  useEffect(() => {
    serverOffsetRef.current = state.serverNow - Date.now();
  }, [state.serverNow]);

  useEffect(() => {
    if (state.idleTurnDeadlineAt === null) return;
    const interval = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, [state.idleTurnDeadlineAt]);

  const idleSecondsLeft =
    state.idleTurnDeadlineAt === null
      ? null
      : Math.max(
          0,
          Math.ceil(
            (state.idleTurnDeadlineAt - (clockNow + serverOffsetRef.current)) /
              1000
          )
        );
  const idleCountdown =
    idleSecondsLeft === null
      ? null
      : `${Math.floor(idleSecondsLeft / 60)
          .toString()
          .padStart(2, '0')}:${(idleSecondsLeft % 60)
          .toString()
          .padStart(2, '0')}`;
  const nameOf = (id: string) =>
    state.players.find((p) => p.id === id)?.name ?? id;

  // Compact landscape mobile uses a streamlined full-width horizontal layout fitting cleanly inside ~110px height!
  if (compactLandscape) {
    if (!isMyTurn) {
      return (
        <div className="flex min-w-0 items-center justify-center gap-2.5">
          {lastResult && (
            <div
              key={lastResult.id}
              className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-sm ${
                lastResult.hit
                  ? 'border-[#3d8b65]/60 bg-[#143c29]/90 text-[#f4ecda]'
                  : 'border-[#c45550]/55 bg-[#2e1717]/85 text-[#f7e7e5]'
              }`}
            >
              <div className="flex flex-col items-end text-[10px] leading-tight">
                <span className="max-w-[78px] truncate font-extrabold text-[#faf5ea]">
                  {nameOf(lastResult.actorId)}
                </span>
                <span className="flex items-center gap-0.5 text-[#d7e5dc]">
                  <ArrowRight className="h-2.5 w-2.5" />
                  <span className="max-w-[72px] truncate font-semibold">
                    {nameOf(lastResult.targetPlayerId)}
                  </span>
                </span>
              </div>

              <div
                className={`relative shrink-0 ${
                  lastResult.hit ? 'animate-guess-card-hit' : 'animate-guess-card-miss'
                }`}
              >
                <div
                  className={`relative flex h-[54px] w-[38px] flex-col justify-between rounded-lg border-2 bg-[#fffdf7] p-1 shadow-md select-none ${
                    SUIT_META[lastResult.suit].color === 'red'
                      ? 'text-[#b91c1c]'
                      : 'text-[#1c1917]'
                  } ${lastResult.hit ? 'border-[#c89635]' : 'border-[#b52b27]/80'}`}
                >
                  <span className="font-display text-[10px] font-extrabold leading-none">
                    {lastResult.rank}
                  </span>
                  <span className="-my-1 text-center text-lg leading-none">
                    {SUIT_META[lastResult.suit].symbol}
                  </span>
                  <span className="font-display rotate-180 self-end text-[10px] font-extrabold leading-none">
                    {lastResult.rank}
                  </span>
                </div>
                <span
                  className={`absolute -top-1.5 -right-1.5 flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 border-[#fffdf7] text-white shadow ${
                    lastResult.hit ? 'bg-[#1f6b47]' : 'bg-[#b52b27]'
                  }`}
                >
                  {lastResult.hit ? (
                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                  ) : (
                    <X className="h-2.5 w-2.5 stroke-[3]" />
                  )}
                </span>
              </div>

              {lastResult.completedSetRank && (
                <span className="rounded bg-[#f6e3b4] px-1.5 py-0.5 text-[10px] font-extrabold text-[#5c3a06]">
                  +{lastResult.completedSetRank}
                </span>
              )}
            </div>
          )}

          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#3a6b51] bg-[#133324]/85 px-3 py-2 text-[#f4ecda]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#ebd08a]" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#faf5ea]">
                Giliran {currentPlayer?.name ?? 'Pemain Lain'}
              </p>
              <p className="truncate text-[10px] text-[#c7ddce]">
                {currentPlayer?.isBot &&
                state.botActivity?.playerId === currentPlayer.id ? (
                  <span className="italic text-[#f2e4c2]">
                    "{state.botActivity.message}"
                  </span>
                ) : idleCountdown ? (
                  `Bot mengambil alih dalam ${idleCountdown}`
                ) : (
                  'Menunggu aksi berikutnya...'
                )}
              </p>
            </div>
          </div>
        </div>
      );
    }

    // Compact Landscape — YOUR TURN: ultra-clean 2-line wide action strip (total ~92px tall, 0 overlap!)
    return (
      <section className="paper-sheet flex min-w-0 flex-col gap-1 rounded-xl border-2 border-[#c89635] px-2 py-1.5">
        <div className="flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wide text-[#7a5310]">
          <Target className="h-3 w-3" />
          <span>Giliran kamu</span>
          {state.streakCount > 0 && (
            <span className="ml-auto inline-flex items-center gap-1 text-[#b52b27]">
              <Flame className="h-3 w-3" /> {state.streakCount}× lanjut
            </span>
          )}
          {idleCountdown && (
            <span className="ml-auto rounded-md border border-[#b52b27]/30 bg-[#faecea] px-2 py-1 text-[10px] font-extrabold text-[#8f1d1d]">
              Bot ambil alih {idleCountdown}
            </span>
          )}
        </div>
        {/* Line 1: Target pills + Rank pills */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="text-[10px] font-extrabold uppercase text-[#6a5c47]">
              Target:
            </span>
            {validTargets.map((target) => {
              const active = selectedTargetId === target.id;
              return (
                <button
                  key={target.id}
                  type="button"
                  onClick={() => onSelectTarget(target.id)}
                   className={`min-h-9 touch-manipulation cursor-pointer rounded border px-2 py-1 text-[11px] font-bold transition ${
                    active
                      ? 'border-[#8e1f1c] bg-[#b52b27] text-[#fffaf0]'
                      : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218]'
                  }`}
                >
                  {target.name} ({target.cardCount})
                </button>
              );
            })}
          </div>

          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="text-[10px] font-extrabold uppercase text-[#6a5c47]">
              Angka:
            </span>
            {ownedRanks.map((rank) => {
              const active = selectedRank === rank;
              return (
                <button
                  key={rank}
                  type="button"
                  onClick={() => onSelectRank(rank)}
                   className={`min-h-9 min-w-9 touch-manipulation cursor-pointer rounded border px-2 py-1 font-display text-xs font-extrabold transition ${
                    active
                      ? 'border-[#103121] bg-[#1f533b] text-[#faf5ea]'
                      : 'border-[#cbbba0] bg-[#fffdf7] text-[#1f1a14]'
                  }`}
                >
                  {rank}
                </button>
              );
            })}
          </div>
        </div>

        {/* Line 2: Suit pills + Submit CTA */}
        <div className="flex items-center justify-between gap-2 border-t border-[#dfd3bc] pt-1">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <span className="text-[10px] font-extrabold uppercase text-[#6a5c47]">
              Simbol:
            </span>
            {!selectedRank ? (
              <span className="text-[10px] text-[#7c6f5b]">
                Pilih angka atau ketuk kartu di bawah
              </span>
            ) : (
              missingSuitsForSelectedRank.map((suit) => {
                const meta = SUIT_META[suit];
                const active = selectedSuit === suit;
                const isRed = meta.color === 'red';
                return (
                  <button
                    key={suit}
                    type="button"
                    onClick={() => onSelectSuit(suit)}
                   className={`inline-flex min-h-9 min-w-9 touch-manipulation cursor-pointer items-center justify-center gap-1 rounded border px-2 py-1 text-[11px] font-bold transition ${
                      active
                        ? 'border-[#b52b27] bg-[#fff7eb] text-[#1f1a14] ring-1 ring-[#b52b27]'
                        : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218]'
                    }`}
                  >
                    <span className={isRed ? 'text-[#b91c1c]' : 'text-[#1c1917]'}>
                      {meta.symbol}
                    </span>
                    <span>{meta.name}</span>
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            disabled={!canSubmit}
            onClick={() => {
              if (canSubmit && selectedTargetId && selectedRank && selectedSuit) {
                void onSubmitGuess({
                  targetPlayerId: selectedTargetId,
                  rank: selectedRank,
                  suit: selectedSuit,
                });
              }
            }}
            className="btn-crimson inline-flex min-h-10 shrink-0 touch-manipulation items-center gap-1 rounded-lg px-3 py-1 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-3 w-3" />
            <span>{submitting ? '...' : 'Tebak Kartu'}</span>
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-2.5 sm:gap-3">
      {/* BIG Visual Card Display for Last Guess on Desktop & Portrait (zero verbose sentence!) */}
      {lastResult ? (
        <div
          key={lastResult.id}
          className={`flex flex-wrap items-center justify-center rounded-2xl border shadow-md ${
            isMyTurn
              ? 'gap-3 px-4 py-2'
              : 'gap-4 px-5 py-3.5 sm:gap-6 sm:px-6 sm:py-4'
          } ${
            lastResult.hit
              ? 'border-[#3d8b65]/70 bg-[#143c29]/90 text-[#f4ecda]'
              : 'border-[#c45550]/65 bg-[#2e1717]/85 text-[#f7e7e5]'
          }`}
        >
          {/* Actor Pill */}
          <div className="flex items-center gap-2 sm:gap-3">
            <span
              className={`truncate rounded-lg border border-[#d6c49e]/45 bg-[#102c1f]/90 font-extrabold text-[#faf5ea] shadow-xs ${
                isMyTurn
                  ? 'max-w-[120px] px-2.5 py-1 text-xs'
                  : 'max-w-[155px] px-3.5 py-1.5 text-sm sm:text-base'
              }`}
              title={nameOf(lastResult.actorId)}
            >
              {nameOf(lastResult.actorId)}
            </span>

            <ArrowRight
              className={`shrink-0 ${
                isMyTurn ? 'h-4 w-4' : 'h-5 w-5 sm:h-6 sm:w-6'
              } ${lastResult.hit ? 'text-[#8ee3b4]' : 'text-[#f29d98]'}`}
            />

            <span
              className={`truncate rounded-lg border border-[#d6c49e]/45 bg-[#102c1f]/90 font-extrabold text-[#f3e7ce] shadow-xs ${
                isMyTurn
                  ? 'max-w-[120px] px-2.5 py-1 text-xs'
                  : 'max-w-[155px] px-3.5 py-1.5 text-sm sm:text-base'
              }`}
              title={nameOf(lastResult.targetPlayerId)}
            >
              {nameOf(lastResult.targetPlayerId)}
            </span>
          </div>

          {/* BIG Physical Animated Guessed Card Display */}
          <div
            className={`relative shrink-0 ${
              lastResult.hit ? 'animate-guess-card-hit' : 'animate-guess-card-miss'
            }`}
            title={formatCardLabel(lastResult.rank, lastResult.suit)}
          >
            <div
              className={`relative flex flex-col justify-between rounded-xl border-2 bg-[#fffdf7] shadow-[0_10px_24px_rgba(0,0,0,0.48)] select-none ${
                isMyTurn
                  ? 'h-[62px] w-[44px] p-1'
                  : 'h-[106px] w-[74px] p-1.5 sm:h-[120px] sm:w-[84px] sm:p-2'
              } ${
                SUIT_META[lastResult.suit].color === 'red'
                  ? 'text-[#b91c1c]'
                  : 'text-[#1c1917]'
              } ${
                lastResult.hit
                  ? 'border-[#d6a23e]'
                  : 'border-[#b52b27]/85 opacity-95'
              }`}
            >
              <div
                className={`pointer-events-none absolute rounded-[6px] border border-[#eae0cc] ${
                  isMyTurn ? 'inset-[3px]' : 'inset-[5px]'
                }`}
              />

              <div className="relative z-10 flex w-fit flex-col items-center leading-none">
                <span
                  className={`font-display font-extrabold ${
                    isMyTurn ? 'text-[11px]' : 'text-sm sm:text-base'
                  }`}
                >
                  {lastResult.rank}
                </span>
                <span className={isMyTurn ? 'text-[9px]' : 'text-xs sm:text-sm'}>
                  {SUIT_META[lastResult.suit].symbol}
                </span>
              </div>

              <div
                className={`pointer-events-none relative z-10 -my-2 text-center leading-none ${
                  isMyTurn ? 'text-xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                {SUIT_META[lastResult.suit].symbol}
              </div>

              <div className="relative z-10 flex w-full justify-end leading-none">
                <div className="flex rotate-180 flex-col items-center leading-none">
                  <span
                    className={`font-display font-extrabold ${
                      isMyTurn ? 'text-[11px]' : 'text-sm sm:text-base'
                    }`}
                  >
                    {lastResult.rank}
                  </span>
                  {!isMyTurn && (
                    <span className="text-xs sm:text-sm">
                      {SUIT_META[lastResult.suit].symbol}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Crisp Visual Hit/Miss Stamp Badge on Corner of Card */}
            <span
              className={`absolute z-20 flex items-center justify-center rounded-full border-2 border-[#fffdf7] text-white shadow-lg ${
                isMyTurn
                  ? '-top-1.5 -right-1.5 h-5 w-5'
                  : '-top-2.5 -right-2.5 h-7 w-7 sm:h-8 sm:w-8'
              } ${lastResult.hit ? 'bg-[#1f6b47]' : 'bg-[#b52b27]'}`}
            >
              {lastResult.hit ? (
                <Check className={isMyTurn ? 'h-3 w-3 stroke-[3]' : 'h-4 w-4 stroke-[3] sm:h-5 sm:w-5'} />
              ) : (
                <X className={isMyTurn ? 'h-3 w-3 stroke-[3]' : 'h-4 w-4 stroke-[3] sm:h-5 sm:w-5'} />
              )}
            </span>
          </div>

          {/* Optional Quartet Badge (visual chip only) */}
          {lastResult.completedSetRank && (
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-[#d6a23e] bg-[#f6e3b4] font-extrabold text-[#5c3a06] shadow-sm ${
                isMyTurn ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-xs sm:text-sm'
              }`}
            >
              <Sparkles className="h-4 w-4 text-[#b47c18]" />
              <span>Kwartet {lastResult.completedSetRank} +1</span>
            </span>
          )}
        </div>
      ) : (
        state.hompimpa?.lastRound && (
          <div
            className={`rounded-xl border border-[#c89635]/60 bg-[#f7ebd0] font-semibold text-[#5a3b08] ${
              compactLandscape
                ? 'px-2.5 py-1 text-[11px]'
                : 'px-3 py-2 text-xs sm:px-4 sm:py-2.5 sm:text-sm'
            }`}
          >
            {state.hompimpa.lastRound.summary}
          </div>
        )
      )}

      {/* Turn Control Panel */}
      {!isMyTurn ? (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border border-[#3a6b51] bg-[#133324]/80 text-[#f4ecda] ${
            compactLandscape ? 'px-3 py-2' : 'px-3.5 py-3 sm:px-4 sm:py-3.5'
          }`}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              className={`flex shrink-0 items-center justify-center rounded-lg border border-[#c89635]/50 bg-[#254d39] text-[#ebd08a] ${
                compactLandscape ? 'h-7 w-7' : 'h-9 w-9'
              }`}
            >
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className={`font-bold text-[#faf5ea] ${compactLandscape ? 'text-xs' : 'text-sm'}`}>
                  Giliran {currentPlayer?.name ?? 'Pemain Lain'}
                </p>
                {currentPlayer?.isBot && state.botActivity?.playerId === currentPlayer.id && (
                  <span className="rounded border border-[#c89635]/50 bg-[#3a2a0f]/80 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#f4d78e]">
                    {state.botActivity.stage === 'reading'
                      ? 'Cek Kartu'
                      : state.botActivity.stage === 'thinking'
                        ? 'Berpikir'
                        : 'Memilih'}
                  </span>
                )}
              </div>
              <p className={`mt-0.5 text-[#c7ddce] ${compactLandscape ? 'text-[11px]' : 'text-xs'}`}>
                {currentPlayer?.isBot &&
                state.botActivity?.playerId === currentPlayer.id ? (
                  <span className="italic text-[#f2e4c2]">
                    "{state.botActivity.message}"
                  </span>
                ) : currentPlayer?.isBot ? (
                  'Menunggu jeda sejenak sebelum giliran berikutnya...'
                ) : idleCountdown ? (
                  `Bot mengambil alih dalam ${idleCountdown}`
                ) : (
                  'Amati tebakan di Catatan Meja untuk melacak kartu.'
                )}
              </p>
            </div>
          </div>
        </div>
      ) : (
        <section
          className={`paper-sheet relative rounded-2xl border-2 border-[#c89635] ${
            compactLandscape ? 'p-2' : 'p-3'
          }`}
        >
          <div
            className={`flex flex-wrap items-center justify-between gap-1.5 border-b border-[#dfd3bc] ${
              compactLandscape ? 'mb-1.5 pb-1' : 'mb-2 pb-1.5'
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <Target className="h-4 w-4 text-[#b52b27]" />
              <h3
                className={`font-display font-extrabold text-[#1f1a14] ${
                  compactLandscape ? 'text-xs' : 'text-base'
                }`}
              >
                Giliran Kamu Menebak
              </h3>
              {state.streakCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-bold text-[#fffaf0]">
                  <Flame className="h-3 w-3" />
                  {state.streakCount}x
                </span>
              )}
              {idleCountdown && (
                <span className="ml-auto rounded-md border border-[#b52b27]/30 bg-[#faecea] px-2 py-1 text-[10px] font-extrabold text-[#8f1d1d]">
                  Bot ambil alih {idleCountdown}
                </span>
              )}
            </div>
          </div>

          {/* 2-Row Compact Layout: Full-width Target row (fits 6 targets on 1 line!) + 2-col Rank & Suit below */}
          <div className={`flex flex-col ${compactLandscape ? 'gap-1.5' : 'gap-2'}`}>
            {/* Step 1: Target (Full-width horizontal strip so 6 targets never stack vertically!) */}
            <div
              className={`paper-inset min-w-0 rounded-xl border border-[#d6c8ad] ${
                compactLandscape ? 'p-1.5' : 'px-2.5 py-2'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={`shrink-0 font-extrabold uppercase tracking-wider text-[#6a5c47] ${
                    compactLandscape ? 'text-[9px]' : 'text-[10px]'
                  }`}
                >
                  1. Target:
                </span>
                {validTargets.map((target) => {
                  const active = selectedTargetId === target.id;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => onSelectTarget(target.id)}
                      className={`cursor-pointer rounded-md border font-bold transition ${
                        compactLandscape
                          ? 'px-1.5 py-0.5 text-[10px]'
                          : 'px-2 py-1 text-xs'
                      } ${
                        active
                          ? 'border-[#8e1f1c] bg-[#b52b27] text-[#fffaf0] shadow-[0_1.5px_0_#741815]'
                          : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218] hover:border-[#1f533b]'
                      }`}
                    >
                      {target.name} ({target.cardCount})
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 2 & Step 3 side-by-side */}
            <div className={`grid grid-cols-1 sm:grid-cols-2 ${compactLandscape ? 'grid-cols-2 gap-1.5' : 'gap-2'}`}>
              {/* Step 2: Rank */}
              <div
                className={`paper-inset min-w-0 rounded-xl border border-[#d6c8ad] ${
                  compactLandscape ? 'p-1.5' : 'px-2.5 py-2'
                }`}
              >
                <p
                  className={`font-extrabold uppercase tracking-wider text-[#6a5c47] ${
                    compactLandscape ? 'mb-1 text-[9px]' : 'mb-1.5 text-[10px]'
                  }`}
                >
                  2. Angka
                </p>
                <div className="flex flex-wrap gap-1">
                  {ownedRanks.map((rank) => {
                    const active = selectedRank === rank;
                    return (
                      <button
                        key={rank}
                        type="button"
                        onClick={() => onSelectRank(rank)}
                        title={`Angka ${RANK_META[rank].name}`}
                        className={`cursor-pointer rounded-md border font-display font-extrabold transition ${
                          compactLandscape
                            ? 'min-w-6 px-1.5 py-0.5 text-[10px]'
                            : 'min-w-7 px-2 py-1 text-xs'
                        } ${
                          active
                            ? 'border-[#103121] bg-[#1f533b] text-[#faf5ea] shadow-[0_1.5px_0_#103121]'
                            : 'border-[#cbbba0] bg-[#fffdf7] text-[#1f1a14] hover:border-[#1f533b]'
                        }`}
                      >
                        {rank}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Step 3: Missing Suit */}
              <div
                className={`paper-inset min-w-0 rounded-xl border border-[#d6c8ad] ${
                  compactLandscape ? 'p-1.5' : 'px-2.5 py-2'
                }`}
              >
                <p
                  className={`font-extrabold uppercase tracking-wider text-[#6a5c47] ${
                    compactLandscape ? 'mb-1 text-[9px]' : 'mb-1.5 text-[10px]'
                  }`}
                >
                  3. Simbol
                </p>
                {!selectedRank ? (
                  <p className={`text-[#7c6f5b] ${compactLandscape ? 'text-[10px]' : 'text-xs'}`}>
                    Pilih angka atau ketuk kartu di bawah.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {missingSuitsForSelectedRank.map((suit) => {
                      const meta = SUIT_META[suit];
                      const active = selectedSuit === suit;
                      const isRed = meta.color === 'red';
                      return (
                        <button
                          key={suit}
                          type="button"
                          onClick={() => onSelectSuit(suit)}
                          className={`inline-flex cursor-pointer items-center gap-0.5 rounded-md border font-bold transition ${
                            compactLandscape
                              ? 'px-1.5 py-0.5 text-[10px]'
                              : 'gap-1 px-2 py-1 text-xs'
                          } ${
                            active
                              ? 'border-[#b52b27] bg-[#fff7eb] text-[#1f1a14] ring-2 ring-[#b52b27]/40'
                              : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218] hover:border-[#1f533b]'
                          }`}
                        >
                          <span className={isRed ? 'text-[#b91c1c]' : 'text-[#1c1917]'}>
                            {meta.symbol}
                          </span>
                          <span>{meta.name}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Submit Footer */}
          <div
            className={`flex items-center justify-between gap-2 border-t border-[#dfd3bc] ${
              compactLandscape
                ? 'mt-1.5 pt-1.5'
                : 'mt-2 flex-col pt-2 sm:flex-row'
            }`}
          >
            <p className={`text-[#4a3f30] ${compactLandscape ? 'text-[11px]' : 'text-xs'}`}>
              {canSubmit && targetPlayer && selectedRank && selectedSuit ? (
                <>
                  Tebak ke <strong className="text-[#b52b27]">{targetPlayer.name}</strong>:{' '}
                  <strong className="rounded border border-[#d2c3a7] bg-[#fffdf7] px-1.5 py-0.5 text-[#1f1a14]">
                    {formatCardLabel(selectedRank, selectedSuit)}
                  </strong>
                </>
              ) : (
                <span className="text-[#776a56]">
                  Pilih target, angka, dan simbol.
                </span>
              )}
            </p>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => {
                if (canSubmit && selectedTargetId && selectedRank && selectedSuit) {
                  void onSubmitGuess({
                    targetPlayerId: selectedTargetId,
                    rank: selectedRank,
                    suit: selectedSuit,
                  });
                }
              }}
              className={`btn-crimson inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-extrabold disabled:cursor-not-allowed disabled:opacity-45 ${
                compactLandscape
                  ? 'px-3.5 py-1.5 text-xs'
                  : 'w-full px-4 py-2 text-xs sm:w-auto sm:text-sm'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>{submitting ? 'Mengirim...' : 'Tebak Kartu'}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
