import { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Eye, EyeOff, Trophy } from 'lucide-react';
import {
  capsaCardEquals,
  capsaCardKey,
  sortCapsaHand,
  type CapsaHandSortMode,
} from '@shared/capsa';
import { formatCardShort } from '@shared/constants';
import type { Card } from '@shared/types';
import { FanPlayingCard } from './PlayingCard';

interface CapsaHandPanelProps {
  hand: Card[];
  selectedKeys: ReadonlySet<string>;
  isMyTurn: boolean;
  isDealing?: boolean;
  isOpeningThrees?: boolean;
  compactLandscape?: boolean;
  mustIncludeCard: Card | null;
  finishPlace: number | null;
  sortMode: CapsaHandSortMode;
  onChangeSortMode: (mode: CapsaHandSortMode) => void;
  onToggleCard: (card: Card) => void;
}

export function CapsaHandPanel({
  hand,
  selectedKeys,
  isMyTurn,
  isDealing = false,
  isOpeningThrees = false,
  compactLandscape = false,
  mustIncludeCard,
  finishPlace,
  sortMode,
  onChangeSortMode,
  onToggleCard,
}: CapsaHandPanelProps) {
  const [cardsHidden, setCardsHidden] = useState(false);

  // Shortcut keyboard 'H' untuk tutup/buka kartu (konsisten dengan mode Klasik)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'h' || e.key === 'H') {
        setCardsHidden((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const sortedHand = useMemo(
    () => sortCapsaHand(hand, sortMode),
    [hand, sortMode]
  );

  const groupedByRank = useMemo(() => {
    const map = new Map<string, number>();
    for (const card of sortedHand) {
      map.set(card.rank, (map.get(card.rank) ?? 0) + 1);
    }
    return map;
  }, [sortedHand]);

  const handleCardClick = (card: Card) => {
    if (cardsHidden) {
      setCardsHidden(false);
      return;
    }
    if (!isDealing && !isOpeningThrees) {
      onToggleCard(card);
    }
  };

  const total = sortedHand.length;
  const maxHalfAngle = Math.min(11, Math.max(2.5, total * 0.85));

  return (
    <div className="min-w-0 max-w-full px-0.5 sm:px-1">
      {/* Header Row: Card Count + Sort Toggle + Hide Toggle + Hint */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`font-display font-extrabold text-[#faf5ea] ${
              compactLandscape ? 'text-xs' : 'text-xs sm:text-sm'
            }`}
          >
            Kartu ({hand.length})
          </span>

          {hand.length > 0 && !cardsHidden && (
            <button
              type="button"
              onClick={() =>
                onChangeSortMode(sortMode === 'rank' ? 'suit' : 'rank')
              }
              className="inline-flex min-h-8 touch-manipulation cursor-pointer items-center gap-1 rounded-md border border-[#4a7d63] bg-[#163b2a] px-2 py-0.5 text-[10px] font-extrabold text-[#e8dfc8] transition hover:border-[#c89635] hover:text-white"
              title="Ubah urutan kartu di tangan"
            >
              <ArrowUpDown className="h-3 w-3 text-[#dfc382]" />
              <span>
                {sortMode === 'rank' ? 'Urut: Angka (3→2)' : 'Urut: Simbol (♦♣♥♠)'}
              </span>
            </button>
          )}

          {hand.length > 0 && (
            <button
              type="button"
              onClick={() => setCardsHidden((prev) => !prev)}
              className={`inline-flex min-h-8 touch-manipulation cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-extrabold transition ${
                cardsHidden
                  ? 'border-[#e8c673] bg-[#c89635] text-[#211608] shadow-xs'
                  : 'border-[#4a7d63] bg-[#163b2a] text-[#e8dfc8] hover:border-[#c89635] hover:text-white'
              }`}
              title="Tutup/Buka kartu di tangan (shortcut keyboard: H)"
            >
              {cardsHidden ? (
                <>
                  <Eye className="h-3 w-3" />
                  <span>Buka Kartu</span>
                </>
              ) : (
                <>
                  <EyeOff className="h-3 w-3" />
                  <span>Tutup Kartu</span>
                </>
              )}
            </button>
          )}

          {cardsHidden && (
            <span className="text-[10px] font-semibold text-[#ebd08a]">
              Mode anti-intip aktif
            </span>
          )}

          {!cardsHidden && isOpeningThrees && hand.some((c) => c.rank === '3') && (
            <span className="rounded border border-[#e8c673] bg-[#c89635] px-1.5 py-0.5 text-[10px] font-extrabold text-[#211608]">
              Keluarkan angka 3 di tengah meja
            </span>
          )}

          {!cardsHidden && !isOpeningThrees && isMyTurn && mustIncludeCard && (
            <span className="rounded border border-[#e8c673] bg-[#c89635] px-1.5 py-0.5 text-[10px] font-extrabold text-[#211608]">
              Wajib sertakan {formatCardShort(mustIncludeCard.rank, mustIncludeCard.suit)}
            </span>
          )}

          {!cardsHidden && hand.length > 0 && selectedKeys.size > 0 && (
            <span className="rounded border border-[#e0655d] bg-[#b52b27] px-1.5 py-0.5 text-[10px] font-extrabold text-[#fffaf0]">
              {selectedKeys.size} kartu dipilih
            </span>
          )}

          {!cardsHidden && hand.length > 0 && selectedKeys.size === 0 && (
            <span className="hidden text-[10px] font-semibold text-[#d9c991] sm:inline">
              {isMyTurn
                ? 'Ketuk 1–5 kartu untuk dibanting'
                : 'Bisa pilih kartu dulu sambil menunggu giliran'}
            </span>
          )}
        </div>
      </div>

      {/* First-Person POV Card Fan */}
      {hand.length === 0 ? (
        <div className="mt-1.5 rounded-xl border border-dashed border-[#c89635]/55 bg-[#133324]/70 py-3.5 text-center">
          {isDealing ? (
            <p className="font-display text-xs font-bold text-[#f4ecda] sm:text-sm">
              Kartu sedang dibagikan ke tanganmu...
            </p>
          ) : finishPlace ? (
            <div className="inline-flex items-center gap-2 text-[#f6e3b4]">
              <Trophy className="h-4 w-4 text-[#dfc382]" />
              <p className="font-display text-xs font-extrabold sm:text-sm">
                Kartumu habis! Kamu finis di Peringkat #{finishPlace} — menyaksikan sisa meja...
              </p>
            </div>
          ) : (
            <p className="font-display text-xs font-bold text-[#f4ecda] sm:text-sm">
              Kartumu sudah habis!
            </p>
          )}
        </div>
      ) : (
        <div
          className={`custom-scrollbar mt-1 max-w-full touch-pan-x overflow-x-auto ${
            compactLandscape
              ? 'pt-3 pb-1'
              : 'pt-6 pb-2 sm:pt-7 md:overflow-x-visible'
          }`}
        >
          <div className="mx-auto flex w-fit items-end justify-center px-2 sm:px-3">
            {sortedHand.map((card, index) => {
              const key = capsaCardKey(card);
              const isSelected = !cardsHidden && selectedKeys.has(key);
              const isRequiredOpener =
                !cardsHidden &&
                ((isOpeningThrees && card.rank === '3') ||
                  (!isOpeningThrees &&
                    isMyTurn &&
                    mustIncludeCard !== null &&
                    capsaCardEquals(card, mustIncludeCard)));
              const sameRankCount = groupedByRank.get(card.rank) ?? 1;

              const t = total <= 1 ? 0 : (index / (total - 1)) * 2 - 1;
              const angle = isSelected
                ? 0
                : t * (compactLandscape ? Math.min(7, maxHalfAngle) : maxHalfAngle);
              const arcDrop = isSelected
                ? 0
                : Math.round(t * t * (compactLandscape ? 6 : 10));

              const overlapClass =
                index === 0
                  ? ''
                  : compactLandscape
                    ? total >= 11
                      ? '-ml-4.5'
                      : total >= 8
                        ? '-ml-3.5'
                        : '-ml-2'
                    : total >= 12
                      ? '-ml-6 sm:-ml-8 lg:-ml-9'
                      : total >= 9
                        ? '-ml-5 sm:-ml-7 lg:-ml-7'
                        : total >= 6
                          ? '-ml-3.5 sm:-ml-5'
                          : '-ml-2 sm:-ml-3';

              return (
                <div
                  key={key}
                  className={`relative transition-all duration-200 hover:!z-50 ${overlapClass}`}
                  style={{
                    zIndex: isSelected ? 28 + index : index + 1,
                    transform: `translateY(${arcDrop}px) rotate(${angle.toFixed(2)}deg)`,
                    transformOrigin: 'bottom center',
                  }}
                >
                  <div className={isDealing ? 'animate-hand-deal-in' : ''}>
                    <FanPlayingCard
                      rank={card.rank}
                      suit={card.suit}
                      selected={isSelected}
                      hidden={cardsHidden}
                      compactLandscape={compactLandscape}
                      sameRankCount={sameRankCount}
                      className={
                        isRequiredOpener && !isSelected
                          ? 'ring-2 ring-[#e8c673] ring-offset-1 ring-offset-[#194833]'
                          : ''
                      }
                      onClick={() => handleCardClick(card)}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
