import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { RANK_META, RANKS } from '@shared/constants';
import type { Card, Rank } from '@shared/types';
import { FanPlayingCard } from './PlayingCard';

interface HandPanelProps {
  hand: Card[];
  canGuess: boolean;
  isDealing?: boolean;
  compactLandscape?: boolean;
  selectedRank: Rank | null;
  onSelectRank: (rank: Rank) => void;
}

export function HandPanel({
  hand,
  canGuess,
  isDealing = false,
  compactLandscape = false,
  selectedRank,
  onSelectRank,
}: HandPanelProps) {
  const [cardsHidden, setCardsHidden] = useState(false);

  // Quick keyboard shortcut 'H' to hide/show cards instantly when someone glances over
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

  const groupedByRank = useMemo(() => {
    const map = new Map<Rank, number>();
    for (const card of hand) {
      map.set(card.rank, (map.get(card.rank) ?? 0) + 1);
    }
    return map;
  }, [hand]);

  const multiCardRanks = useMemo(
    () => RANKS.filter((r) => (groupedByRank.get(r) ?? 0) >= 2),
    [groupedByRank]
  );

  const activeRank: Rank | null =
    !cardsHidden && canGuess && selectedRank && groupedByRank.has(selectedRank)
      ? selectedRank
      : null;

  const handleCardClick = (rank: Rank) => {
    if (cardsHidden) {
      setCardsHidden(false);
      return;
    }
    if (canGuess) {
      onSelectRank(rank);
    }
  };

  const total = hand.length;
  const maxHalfAngle = Math.min(12, Math.max(2.5, total * 0.95));

  return (
    <div className="min-w-0 max-w-full px-0.5 sm:px-1">
      {/* Single Clean Header Row: Card count + Hide/Show toggle + Near-Quartet Badges */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`font-display font-extrabold text-[#faf5ea] ${
              compactLandscape ? 'text-xs' : 'text-xs sm:text-sm'
            }`}
          >
            Kartu ({hand.length})
          </span>
          {canGuess && !cardsHidden && (
            <span className="text-[10px] font-semibold text-[#d9c991]">
              Ketuk kartu untuk memilih angka
            </span>
          )}

          {hand.length > 0 && (
            <button
              type="button"
              onClick={() => setCardsHidden((prev) => !prev)}
              className={`inline-flex min-h-9 touch-manipulation cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-extrabold transition ${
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

          {!cardsHidden && multiCardRanks.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {multiCardRanks.map((rank) => {
                const count = groupedByRank.get(rank)!;
                const isActive = activeRank === rank;
                return (
                  <button
                    key={rank}
                    type="button"
                    onClick={() => handleCardClick(rank)}
                    className={`cursor-pointer rounded border px-1.5 py-0.5 text-[10px] font-extrabold transition ${
                      count === 3
                        ? 'border-[#e0655d] bg-[#b52b27] text-[#fffaf0]'
                        : isActive
                          ? 'border-[#e8c673] bg-[#c89635] text-[#211608]'
                          : 'border-[#4a7d63] bg-[#163b2a] text-[#e8dfc8] hover:border-[#c89635]'
                    }`}
                    title={`Kamu punya ${count}/4 kartu angka ${RANK_META[rank].name}`}
                  >
                    {rank} ({count}/4)
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* First-Person POV Card Fan */}
      {hand.length === 0 ? (
        <div className="mt-1.5 rounded-xl border border-dashed border-[#3b6e55] bg-[#133324]/60 py-4 text-center">
          <p className="font-display text-xs font-bold text-[#f4ecda] sm:text-sm">
            {isDealing ? 'Kartu sedang dibagikan ke tanganmu...' : 'Kartumu sudah habis!'}
          </p>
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
            {hand.map((card, index) => {
              const prevCard = index > 0 ? hand[index - 1] : null;
              const isSameRankAsPrev = prevCard?.rank === card.rank;
              const sameRankCount = groupedByRank.get(card.rank) ?? 1;
              const isSelectedRank = activeRank === card.rank;

              const t = total <= 1 ? 0 : (index / (total - 1)) * 2 - 1;
              const angle = isSelectedRank
                ? 0
                : t * (compactLandscape ? Math.min(8, maxHalfAngle) : maxHalfAngle);
              const arcDrop = isSelectedRank
                ? 0
                : Math.round(t * t * (compactLandscape ? 7 : 11));

              const overlapClass =
                index === 0
                  ? ''
                  : compactLandscape
                    ? isSameRankAsPrev
                      ? '-ml-5'
                      : total >= 11
                        ? '-ml-4'
                        : '-ml-2.5'
                    : isSameRankAsPrev
                      ? total >= 11
                        ? '-ml-8 sm:-ml-11 lg:-ml-12'
                        : '-ml-7 sm:-ml-9 lg:-ml-10'
                      : total >= 12
                        ? '-ml-7 sm:-ml-9 lg:-ml-10'
                        : total >= 9
                          ? '-ml-5 sm:-ml-7 lg:-ml-8'
                          : total >= 6
                            ? '-ml-3.5 sm:-ml-5'
                            : '-ml-2 sm:-ml-3';

              return (
                <div
                  key={`${card.rank}-${card.suit}`}
                  className={`relative transition-all duration-200 hover:!z-50 ${overlapClass}`}
                  style={{
                    zIndex: isSelectedRank ? 25 + index : index + 1,
                    transform: `translateY(${arcDrop}px) rotate(${angle.toFixed(2)}deg)`,
                    transformOrigin: 'bottom center',
                  }}
                >
                  <div className={isDealing ? 'animate-hand-deal-in' : ''}>
                    <FanPlayingCard
                      rank={card.rank}
                      suit={card.suit}
                      selected={isSelectedRank}
                      hidden={cardsHidden}
                      compactLandscape={compactLandscape}
                      sameRankCount={sameRankCount}
                      onClick={() => handleCardClick(card.rank)}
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
