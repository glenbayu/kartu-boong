import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Flame,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  Trophy,
} from 'lucide-react';
import {
  capsaCardEquals,
  capsaCardKey,
  CAPSA_STARTING_CARD,
  evaluateCapsaCombo,
  validateCapsaMove,
} from '@shared/capsa';
import { formatCardShort, SUIT_META } from '@shared/constants';
import type { Card, ClientGameState } from '@shared/types';

interface CapsaTableStageProps {
  state: ClientGameState;
  selectedKeys: ReadonlySet<string>;
  submitting: boolean;
  compactLandscape?: boolean;
  onClearSelection: () => void;
  onPlayCards: () => Promise<void>;
  onPassTurn: () => Promise<void>;
  onDiscardThrees: () => Promise<void>;
}

function TableCardMini({
  card,
  isBomb,
  compact,
}: {
  card: Card;
  isBomb: boolean;
  compact: boolean;
}) {
  const meta = SUIT_META[card.suit];
  const isRed = meta.color === 'red';
  return (
    <div
      className={`relative flex shrink-0 flex-col justify-between rounded-lg border-2 bg-[#fffdf7] shadow-[0_8px_18px_rgba(0,0,0,0.45)] select-none ${
        compact
          ? 'h-[56px] w-[39px] p-1'
          : 'h-[78px] w-[54px] p-1.5 sm:h-[94px] sm:w-[66px] sm:rounded-xl sm:p-1.5'
      } ${isRed ? 'text-[#b91c1c]' : 'text-[#1c1917]'} ${
        isBomb ? 'border-[#e0524c] ring-2 ring-[#f3c65f]/65' : 'border-[#d6a23e]'
      }`}
    >
      <div className="pointer-events-none absolute inset-[3px] rounded-[5px] border border-[#eae0cc]" />
      <div className="relative z-10 flex w-fit flex-col items-center leading-none">
        <span
          className={`font-display font-extrabold ${
            compact ? 'text-[10px]' : 'text-xs sm:text-sm'
          }`}
        >
          {card.rank}
        </span>
        <span className={compact ? 'text-[8px]' : 'text-[10px] sm:text-xs'}>
          {meta.symbol}
        </span>
      </div>
      <div
        className={`pointer-events-none relative z-10 -my-1.5 text-center leading-none ${
          compact ? 'text-base' : 'text-xl sm:text-2xl'
        }`}
      >
        {meta.symbol}
      </div>
      <div className="relative z-10 flex w-full justify-end leading-none">
        <span
          className={`font-display rotate-180 font-extrabold ${
            compact ? 'text-[10px]' : 'text-xs sm:text-sm'
          }`}
        >
          {card.rank}
        </span>
      </div>
    </div>
  );
}

export function CapsaTableStage({
  state,
  selectedKeys,
  submitting,
  compactLandscape = false,
  onClearSelection,
  onPlayCards,
  onPassTurn,
  onDiscardThrees,
}: CapsaTableStageProps) {
  const capsa = state.capsa;
  const isMyTurn =
    state.phase === 'playing' &&
    state.meId !== null &&
    state.currentTurnPlayerId === state.meId;

  const currentPlayer = state.players.find(
    (p) => p.id === state.currentTurnPlayerId
  );
  const myFinish = capsa?.finishOrder.find((f) => f.playerId === state.meId) ?? null;
  const isMePassed = Boolean(
    state.meId && capsa?.passedPlayerIds.includes(state.meId)
  );

  const selectedCards = useMemo(
    () => state.myHand.filter((c) => selectedKeys.has(capsaCardKey(c))),
    [state.myHand, selectedKeys]
  );

  const liveValidation = useMemo(() => {
    if (!capsa || selectedCards.length === 0) return null;
    return validateCapsaMove(state.myHand, selectedCards, capsa);
  }, [capsa, state.myHand, selectedCards]);

  const preselectCombo = useMemo(() => {
    if (selectedCards.length === 0) return null;
    return evaluateCapsaCombo(selectedCards);
  }, [selectedCards]);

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

  if (!capsa) return null;

  if (capsa.openingThrees) {
    const opening = capsa.openingThrees;
    const myThrees = state.myHand.filter((c) => c.rank === '3');
    const isMePending = Boolean(
      state.meId && opening.pendingPlayerIds.includes(state.meId)
    );
    const activePlayers = state.players.filter(
      (p) => !capsa.dragonPlayerIds.includes(p.id)
    );
    const allDroppedCards = opening.drops.flatMap((d) =>
      d.cards.map((card) => ({ playerId: d.playerId, card }))
    );

    if (compactLandscape) {
      return (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 shrink-0 items-center gap-2 rounded-xl border border-[#c89635]/60 bg-[#123626]/90 px-2.5 py-1.5 shadow-sm">
            {allDroppedCards.length > 0 ? (
              <div className="flex items-center -space-x-2">
                {allDroppedCards.map(({ card }) => (
                  <TableCardMini
                    key={capsaCardKey(card)}
                    card={card}
                    isBomb={capsaCardEquals(card, CAPSA_STARTING_CARD)}
                    compact
                  />
                ))}
              </div>
            ) : (
              <div className="px-1 py-2 text-left">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#dfc382]">
                  Buang Angka 3
                </p>
                <p className="text-[11px] font-bold text-[#faf5ea]">
                  Pemegang 3♠ jalan duluan
                </p>
              </div>
            )}
          </div>

          <div className="paper-sheet flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border-2 border-[#c89635] px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-[#7a5310]">
                  Fase Pembukaan
                </span>
                {idleCountdown && (
                  <span className="rounded bg-[#faecea] px-1.5 py-0.5 text-[9px] font-extrabold text-[#8f1d1d]">
                    {idleCountdown}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] font-bold text-[#1f1a14]">
                {isMePending
                  ? `Keluarkan ${myThrees.map((c) => formatCardShort(c.rank, c.suit)).join(' ')}`
                  : myThrees.length === 0 && !opening.drops.some((d) => d.playerId === state.meId)
                    ? 'Tidak punya angka 3 — menunggu pemain lain...'
                    : 'Angka 3 kamu sudah turun — menunggu pemain lain...'}
              </p>
            </div>

            {isMePending && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void onDiscardThrees()}
                className="btn-crimson inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-3 py-1 text-xs font-extrabold disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                <span>
                  {submitting
                    ? '...'
                    : `Keluarkan Semua 3 (${myThrees.map((c) => formatCardShort(c.rank, c.suit)).join(' ')})`}
                </span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <div className="flex min-w-0 flex-col gap-2.5 sm:gap-3">
        <div className="relative flex flex-col items-center justify-center rounded-2xl border border-[#c89635]/65 bg-[#123827]/88 px-3 py-3.5 text-center text-[#f4ecda] shadow-md sm:px-5 sm:py-4">
          <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider">
            <span className="inline-flex items-center gap-1 rounded border border-[#c89635]/55 bg-[#102c1f]/90 px-2.5 py-0.5 text-[#f3d99d]">
              <Sparkles className="h-3 w-3 text-[#dfc382]" />
              Pembukaan • Buang Angka 3
            </span>
            {idleCountdown && (
              <span className="rounded border border-[#e0524c]/50 bg-[#3a1514]/80 px-2 py-0.5 text-[#fbd4cf]">
                Otomatis {idleCountdown}
              </span>
            )}
          </div>

          <p className="max-w-md text-xs text-[#d6e6dc]">
            Semua pemain menurunkan angka 3 terlebih dahulu. Pemegang{' '}
            <strong className="text-[#f6e3b4]">3♠ (Waru)</strong> bebas membuka Putaran #1!
          </p>

          {allDroppedCards.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              {allDroppedCards.map(({ playerId, card }) => {
                const owner = state.players.find((p) => p.id === playerId);
                const isThreeSpades = capsaCardEquals(card, CAPSA_STARTING_CARD);
                return (
                  <div key={capsaCardKey(card)} className="flex flex-col items-center gap-1">
                    <TableCardMini card={card} isBomb={isThreeSpades} compact={false} />
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                        isThreeSpades
                          ? 'bg-[#c89635] text-[#211608]'
                          : 'bg-[#102c1f]/90 text-[#d8e6dd]'
                      }`}
                    >
                      {owner?.name ?? '-'}
                      {isThreeSpades ? ' • Jalan Duluan' : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {activePlayers.map((p) => {
              const isPending = opening.pendingPlayerIds.includes(p.id);
              const dropped = opening.drops.find((d) => d.playerId === p.id);
              return (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold ${
                    isPending
                      ? 'border-[#c89635]/50 bg-[#2a1f0b]/80 text-[#f3d99d]'
                      : 'border-[#3d8b65]/60 bg-[#184a34] text-[#d9f2e4]'
                  }`}
                >
                  <span>{isPending ? '…' : '✓'}</span>
                  <span>
                    {p.name}
                    {dropped
                      ? ` (${dropped.cards.map((c) => formatCardShort(c.rank, c.suit)).join(' ')})`
                      : isPending
                        ? ' (Menunggu 3)'
                        : ' (Tanpa 3)'}
                  </span>
                </span>
              );
            })}
          </div>
        </div>

        <section className="paper-sheet rounded-2xl border-2 border-[#c89635] p-3">
          {isMePending ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-extrabold text-[#1f1a14] sm:text-sm">
                  Kamu memegang kartu angka 3!
                </p>
                <p className="text-[11px] text-[#6a5c47]">
                  Turunkan semua angka 3 di tanganmu sebelum Putaran #1 dimulai.
                </p>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void onDiscardThrees()}
                className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {submitting
                    ? 'Mengirim...'
                    : `Keluarkan Semua 3 (${myThrees.map((c) => formatCardShort(c.rank, c.suit)).join(' ')})`}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs font-bold text-[#4b4030]">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#b47c18]" />
              <span>
                {opening.drops.some((d) => d.playerId === state.meId)
                  ? 'Angka 3 milikmu sudah diturunkan. Menunggu pemain lain...'
                  : 'Kamu tidak memegang angka 3. Menunggu pemain lain menurunkan angka 3...'}
              </span>
            </div>
          )}
        </section>
      </div>
    );
  }

  const tablePlay = capsa.tablePlay;
  const tableOwner = tablePlay
    ? state.players.find((p) => p.id === tablePlay.playerId)
    : null;
  const isTableBomb = tablePlay?.combo.kind === 'bomb';
  const isTableSingleTwo =
    tablePlay?.combo.kind === 'single' && tablePlay.combo.primaryRank === '2';

  const canPlay = Boolean(isMyTurn && !submitting && liveValidation?.valid);
  const canPass = Boolean(isMyTurn && !submitting && tablePlay !== null);

  // COMPACT LANDSCAPE MOBILE: sleek side-by-side table cards + controls (~104px tall)
  if (compactLandscape) {
    return (
      <div className="flex min-w-0 items-center justify-between gap-2">
        {/* Left: Table Cards */}
        <div
          className={`flex min-w-0 shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 shadow-sm ${
            isTableBomb
              ? 'border-[#e0524c] bg-[#3b1514]/90'
              : 'border-[#3d8b65]/65 bg-[#123626]/90'
          }`}
        >
          {tablePlay ? (
            <>
              <div
                key={tablePlay.id}
                className={`flex items-center -space-x-2.5 ${
                  isTableBomb ? 'animate-capsa-bomb' : 'animate-capsa-slam'
                }`}
              >
                {tablePlay.combo.cards.map((card) => (
                  <TableCardMini
                    key={capsaCardKey(card)}
                    card={card}
                    isBomb={isTableBomb}
                    compact
                  />
                ))}
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="max-w-[92px] truncate text-[10px] font-extrabold text-[#faf5ea]">
                  {tableOwner?.name ?? '-'}
                </span>
                <span
                  className={`mt-0.5 inline-flex w-fit items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-extrabold ${
                    isTableBomb
                      ? 'bg-[#b52b27] text-[#fffaf0]'
                      : 'bg-[#f6e3b4] text-[#4b3105]'
                  }`}
                >
                  {isTableBomb && <Flame className="h-2.5 w-2.5" />}
                  {tablePlay.combo.label}
                </span>
              </div>
            </>
          ) : (
            <div className="px-1 py-2 text-left">
              <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#dfc382]">
                Putaran #{capsa.trickNumber}
              </p>
              <p className="text-[11px] font-bold text-[#faf5ea]">
                {capsa.mustIncludeCard
                  ? `Wajib sertakan ${formatCardShort(capsa.mustIncludeCard.rank, capsa.mustIncludeCard.suit)}`
                  : 'Meja kosong — bebas buka!'}
              </p>
            </div>
          )}
        </div>

        {/* Right: Turn Status or Action Bar */}
        {isMyTurn ? (
          <div className="paper-sheet flex min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border-2 border-[#c89635] px-2.5 py-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-extrabold uppercase text-[#7a5310]">
                  Giliran Kamu
                </span>
                {idleCountdown && (
                  <span className="rounded bg-[#faecea] px-1.5 py-0.5 text-[9px] font-extrabold text-[#8f1d1d]">
                    {idleCountdown}
                  </span>
                )}
              </div>
              <p className="truncate text-[11px] font-bold text-[#1f1a14]">
                {selectedCards.length === 0
                  ? capsa.mustIncludeCard
                    ? `Pilih kartu yg memuat ${formatCardShort(capsa.mustIncludeCard.rank, capsa.mustIncludeCard.suit)}`
                    : 'Ketuk 1–5 kartu di bawah'
                  : liveValidation?.valid && liveValidation.combo
                    ? `${liveValidation.combo.label} ✓`
                    : liveValidation?.error ?? 'Kombinasi tidak valid'}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {selectedCards.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="btn-paper inline-flex min-h-9 items-center justify-center rounded-lg px-2 py-1 text-[11px] font-bold"
                  title="Batal pilih"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                disabled={!canPass}
                onClick={() => void onPassTurn()}
                className="btn-paper inline-flex min-h-9 items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Ban className="h-3 w-3" />
                <span>Pass</span>
              </button>
              <button
                type="button"
                disabled={!canPlay}
                onClick={() => void onPlayCards()}
                className="btn-crimson inline-flex min-h-9 items-center gap-1 rounded-lg px-3 py-1 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45"
              >
                {liveValidation?.combo?.kind === 'bomb' ? (
                  <Flame className="h-3.5 w-3.5" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>
                  {submitting
                    ? '...'
                    : liveValidation?.combo?.kind === 'bomb'
                      ? 'BOM!'
                      : 'Banting'}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#3a6b51] bg-[#133324]/85 px-3 py-2 text-[#f4ecda]">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#ebd08a]" />
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-[#faf5ea]">
                {myFinish
                  ? `Kamu Juara #${myFinish.place} • Giliran ${currentPlayer?.name ?? '-'}`
                  : `Giliran ${currentPlayer?.name ?? 'Pemain Lain'}`}
              </p>
              <p className="truncate text-[10px] text-[#c7ddce]">
                {currentPlayer?.isBot &&
                state.botActivity?.playerId === currentPlayer.id ? (
                  <span className="italic text-[#f2e4c2]">
                    "{state.botActivity.message}"
                  </span>
                ) : isMePassed ? (
                  'Kamu sudah Pass di putaran ini'
                ) : idleCountdown ? (
                  `Bot mengambil alih dalam ${idleCountdown}`
                ) : (
                  'Menunggu aksi berikutnya...'
                )}
              </p>
            </div>
          </div>
        )}
      </div>
    );
  }

  // DESKTOP & PORTRAIT VIEW
  return (
    <div className="flex min-w-0 flex-col gap-2.5 sm:gap-3">
      {/* CENTER BAIZE PLAY PILE */}
      <div
        className={`relative flex flex-col items-center justify-center rounded-2xl border px-3 py-3 text-center shadow-md sm:px-5 sm:py-4 ${
          isTableBomb
            ? 'border-[#e0524c]/85 bg-[#3a1514]/90 text-[#fff5f2]'
            : 'border-[#3d8b65]/65 bg-[#123827]/85 text-[#f4ecda]'
        }`}
      >
        <div className="mb-2 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider">
          <span className="rounded border border-[#c89635]/45 bg-[#102c1f]/90 px-2 py-0.5 text-[#dfc382]">
            Putaran #{capsa.trickNumber}
          </span>
          {tableOwner && tablePlay && (
            <span className="rounded border border-[#d6c49e]/40 bg-[#102c1f]/90 px-2 py-0.5 text-[#faf5ea]">
              {tableOwner.name}
            </span>
          )}
          {tablePlay && (
            <span
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                isTableBomb
                  ? 'bg-[#b52b27] text-[#fffaf0]'
                  : 'bg-[#f6e3b4] text-[#4b3105]'
              }`}
            >
              {isTableBomb && <Flame className="h-3 w-3" />}
              {tablePlay.combo.label}
            </span>
          )}
        </div>

        {tablePlay ? (
          <>
            <div
              key={tablePlay.id}
              className={`flex items-center justify-center -space-x-2 sm:-space-x-1.5 ${
                isTableBomb ? 'animate-capsa-bomb' : 'animate-capsa-slam'
              }`}
            >
              {tablePlay.combo.cards.map((card) => (
                <TableCardMini
                  key={capsaCardKey(card)}
                  card={card}
                  isBomb={isTableBomb}
                  compact={false}
                />
              ))}
            </div>
            {isTableSingleTwo && (
              <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-[#e0524c]/50 bg-[#2e1514]/80 px-2.5 py-0.5 text-[10px] font-bold text-[#fbd4cf]">
                <Flame className="h-3 w-3 text-[#f3a84f]" />
                <span>
                  Single 2 di meja! Hanya bisa dipotong{' '}
                  <strong>Bom 4 kartu kembar</strong> (2 tidak bisa ditimpa 2 lagi)
                </span>
              </p>
            )}
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-3 sm:py-5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#c89635]/55 bg-[#102c1f]/90 px-3.5 py-1 text-xs font-extrabold text-[#f3d99d]">
              <Sparkles className="h-3.5 w-3.5 text-[#dfc382]" />
              <span>
                {capsa.mustIncludeCard
                  ? `Giliran Pembuka • Wajib Sertakan ${formatCardShort(capsa.mustIncludeCard.rank, capsa.mustIncludeCard.suit)}`
                  : 'Meja Kosong — Bebas Buka Kombo Baru'}
              </span>
            </div>
            <p className="mt-1.5 text-[11px] text-[#c7ddce]">
              {capsa.mustIncludeCard
                ? `${currentPlayer?.name ?? 'Pembuka'} harus membanting Single, Pair, Triple, atau 5-kartu yang memuat ${formatCardShort(capsa.mustIncludeCard.rank, capsa.mustIncludeCard.suit)}.`
                : `${currentPlayer?.name ?? 'Pemegang kontrol'} memegang kontrol putaran ini.`}
            </p>
          </div>
        )}
      </div>

      {/* TURN CONTROL BAR */}
      {myFinish ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#c89635]/60 bg-[#2a1f0b]/85 px-4 py-2.5 text-[#f6e3b4]">
          <div className="flex items-center gap-2.5">
            <Trophy className="h-5 w-5 shrink-0 text-[#dfc382]" />
            <div>
              <p className="text-xs font-extrabold sm:text-sm">
                Kamu sudah finis di Peringkat #{myFinish.place}
                {myFinish.reason === 'dragon' ? ' (DRAGON!)' : ''}!
              </p>
              <p className="text-[11px] text-[#e7d6ae]">
                Menunggu pemain tersisa menentukan peringkat akhir • Giliran{' '}
                <strong>{currentPlayer?.name ?? '-'}</strong>
              </p>
            </div>
          </div>
        </div>
      ) : !isMyTurn ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#3a6b51] bg-[#133324]/85 px-3.5 py-2.5 text-[#f4ecda] sm:px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#c89635]/50 bg-[#254d39] text-[#ebd08a]">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-xs font-bold text-[#faf5ea] sm:text-sm">
                  Giliran {currentPlayer?.name ?? 'Pemain Lain'}
                </p>
                {isMePassed && (
                  <span className="rounded border border-[#b89352]/50 bg-[#3a2a0f]/80 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#f4d78e]">
                    Kamu Pass
                  </span>
                )}
                {currentPlayer?.isBot &&
                  state.botActivity?.playerId === currentPlayer.id && (
                    <span className="rounded border border-[#c89635]/50 bg-[#3a2a0f]/80 px-1.5 py-0.5 text-[9px] font-bold uppercase text-[#f4d78e]">
                      {state.botActivity.stage === 'reading'
                        ? 'Cek Kartu'
                        : state.botActivity.stage === 'thinking'
                          ? 'Menyusun'
                          : 'Memutuskan'}
                    </span>
                  )}
              </div>
              <p className="mt-0.5 text-[11px] text-[#c7ddce] sm:text-xs">
                {currentPlayer?.isBot &&
                state.botActivity?.playerId === currentPlayer.id ? (
                  <span className="italic text-[#f2e4c2]">
                    "{state.botActivity.message}"
                  </span>
                ) : idleCountdown ? (
                  `Bot mengambil alih dalam ${idleCountdown}`
                ) : isMePassed ? (
                  'Menunggu putaran selesai sebelum kamu bisa ikut lagi.'
                ) : (
                  'Kamu sudah bisa memilih kartu di tangan sambil menunggu giliran.'
                )}
              </p>
            </div>
          </div>

          {selectedCards.length > 0 && (
            <div className="flex items-center gap-1.5">
              <span className="rounded-lg border border-[#4a7d63] bg-[#163b2a] px-2 py-1 text-[10px] font-bold text-[#f3d99d]">
                {preselectCombo
                  ? `Siap: ${preselectCombo.label}`
                  : `${selectedCards.length} kartu dipilih`}
              </span>
              <button
                type="button"
                onClick={onClearSelection}
                className="rounded-lg border border-[#4a7d63] bg-[#163b2a] p-1.5 text-[#d8e6dd] hover:border-[#c89635] hover:text-white"
                title="Batal pilih kartu"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <section className="paper-sheet rounded-2xl border-2 border-[#c89635] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-extrabold uppercase text-[#fffaf0]">
                  Giliran Kamu
                </span>
                {!tablePlay && (
                  <span className="rounded border border-[#1f533b]/35 bg-[#e2f2e9] px-1.5 py-0.5 text-[10px] font-extrabold text-[#174630]">
                    Pegang Kontrol
                  </span>
                )}
                {idleCountdown && (
                  <span className="rounded border border-[#b52b27]/30 bg-[#faecea] px-2 py-0.5 text-[10px] font-extrabold text-[#8f1d1d]">
                    Bot ambil alih {idleCountdown}
                  </span>
                )}
              </div>

              {/* Live Combo Feedback */}
              <div className="mt-1.5 text-xs">
                {selectedCards.length === 0 ? (
                  <p className="font-medium text-[#6a5c47]">
                    {capsa.mustIncludeCard
                      ? `Pilih 1–5 kartu yang memuat ${formatCardShort(capsa.mustIncludeCard.rank, capsa.mustIncludeCard.suit)} untuk memulai.`
                      : tablePlay
                        ? `Pilih kartu untuk mengalahkan ${tablePlay.combo.label}, atau klik Pass.`
                        : 'Pilih Single, Pair, Triple, atau Kombo 5-kartu dari tanganmu.'}
                  </p>
                ) : liveValidation?.valid && liveValidation.combo ? (
                  <p className="inline-flex flex-wrap items-center gap-1.5 font-extrabold text-[#174630]">
                    <span
                      className={`rounded px-2 py-0.5 text-[11px] ${
                        liveValidation.combo.kind === 'bomb'
                          ? 'bg-[#b52b27] text-[#fffaf0]'
                          : 'bg-[#1f533b] text-[#faf5ea]'
                      }`}
                    >
                      {liveValidation.combo.label}
                    </span>
                    <span>Siap dibanting!</span>
                  </p>
                ) : (
                  <p className="font-bold text-[#9b221e]">
                    {liveValidation?.combo && (
                      <span className="mr-1.5 rounded border border-[#d6c8ad] bg-[#f4ecda] px-1.5 py-0.5 text-[10px] text-[#4a3e2d]">
                        {liveValidation.combo.label}
                      </span>
                    )}
                    <span>{liveValidation?.error ?? 'Kombinasi kartu belum sah.'}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {selectedCards.length > 0 && (
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="btn-paper inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-bold"
                  title="Batalkan pilihan kartu"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              )}

              <button
                type="button"
                disabled={!canPass}
                onClick={() => void onPassTurn()}
                className="btn-paper inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
                title={
                  tablePlay === null
                    ? 'Tidak bisa Pass saat memegang kontrol meja'
                    : 'Lewati putaran ini'
                }
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Pass</span>
              </button>

              <button
                type="button"
                disabled={!canPlay}
                onClick={() => void onPlayCards()}
                className="btn-crimson inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
              >
                {liveValidation?.combo?.kind === 'bomb' ? (
                  <Flame className="h-4 w-4" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>
                  {submitting
                    ? 'Mengirim...'
                    : liveValidation?.combo?.kind === 'bomb'
                      ? 'Banting BOM!'
                      : 'Banting'}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
