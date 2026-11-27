import type { CSSProperties } from 'react';
import { RANK_META, SUIT_META } from '@shared/constants';
import type { Rank, Suit } from '@shared/types';

interface FanPlayingCardProps {
  rank: Rank;
  suit: Suit;
  selected?: boolean;
  interactive?: boolean;
  hidden?: boolean;
  compactLandscape?: boolean;
  sameRankCount?: number;
  style?: CSSProperties;
  className?: string;
  onClick?: () => void;
}

export function FanPlayingCard({
  rank,
  suit,
  selected = false,
  interactive = true,
  hidden = false,
  compactLandscape = false,
  sameRankCount = 1,
  style,
  className = '',
  onClick,
}: FanPlayingCardProps) {
  const meta = SUIT_META[suit];
  const rankMeta = RANK_META[rank];
  const isRed = meta.color === 'red';

  const sizeClass = compactLandscape
    ? 'h-[76px] w-[52px] rounded-lg p-1'
    : 'h-[88px] w-[58px] rounded-lg p-1 sm:h-[116px] sm:w-[80px] sm:rounded-xl sm:p-1.5 lg:h-[126px] lg:w-[88px] lg:p-2';

  const indexTextClass = compactLandscape
    ? 'text-[11px]'
    : 'text-xs sm:text-sm lg:text-base';

  const pipSmallClass = compactLandscape
    ? 'text-[9px]'
    : 'text-[10px] sm:text-xs lg:text-sm';

  const centerPipClass = compactLandscape
    ? 'text-xl'
    : 'text-2xl sm:text-3xl lg:text-4xl';

  if (hidden) {
    return (
      <button
        type="button"
        onClick={onClick}
        style={style}
        title="Kartu ditutup — klik 'Buka Kartu' untuk melihat"
        className={`card-back-pattern relative flex shrink-0 cursor-pointer items-center justify-center border-2 border-[#f4e8ce] shadow-[-3px_6px_14px_rgba(6,18,12,0.45)] transition-all duration-200 select-none hover:-translate-y-1.5 ${sizeClass} ${className}`}
      >
        <div className="pointer-events-none absolute inset-[4px] rounded-[5px] border border-[#f4e8ce]/55 sm:inset-[6px] sm:rounded-[7px]" />
        <span className="font-display text-xs font-bold tracking-widest text-[#f7ebd0]/80 sm:text-sm">
          ♠
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      style={style}
      title={`${rankMeta.name} ${meta.name} (${sameRankCount}/4)`}
      className={`group relative flex shrink-0 flex-col justify-between border bg-[#fffdf7] text-left transition-all duration-200 select-none ${sizeClass} ${
        isRed ? 'text-[#b91c1c]' : 'text-[#1c1917]'
      } ${
        selected
          ? compactLandscape
            ? 'z-30 -translate-y-2.5 border-2 border-[#b52b27] shadow-[0_8px_14px_rgba(6,18,12,0.55),0_0_0_1.5px_rgba(255,250,240,0.85)]'
            : 'z-30 -translate-y-4 border-2 border-[#b52b27] shadow-[0_10px_18px_rgba(6,18,12,0.55),0_0_0_2px_rgba(255,250,240,0.85)] sm:-translate-y-5 lg:-translate-y-6'
          : interactive
            ? compactLandscape
              ? 'cursor-pointer border-[#cbbca0] shadow-[-2px_4px_10px_rgba(6,18,12,0.42)] hover:z-40 hover:-translate-y-2 hover:border-[#c89635]'
              : 'cursor-pointer border-[#cbbca0] shadow-[-3px_6px_14px_rgba(6,18,12,0.42),inset_0_1px_0_rgba(255,255,255,0.9)] hover:z-40 hover:-translate-y-3 hover:border-[#c89635] hover:shadow-[0_12px_20px_rgba(6,18,12,0.5)] sm:hover:-translate-y-4'
            : 'border-[#cbbca0] shadow-[-3px_6px_14px_rgba(6,18,12,0.4)]'
      } ${className}`}
    >
      {/* Classic thin inner ornamental frame */}
      <div
        className={`pointer-events-none absolute inset-[3px] rounded-[5px] border sm:inset-[5px] sm:rounded-[7px] ${
          selected ? 'border-[#b52b27]/25' : 'border-[#eae0cc]'
        }`}
      />

      {/* Top-Left Index (always legible even when overlapped) */}
      <div className="relative z-10 flex w-fit flex-col items-center leading-none">
        <span className={`font-display font-extrabold tracking-tight ${indexTextClass}`}>
          {rank}
        </span>
        <span className={`mt-0.5 leading-none ${pipSmallClass}`}>
          {meta.symbol}
        </span>
      </div>

      {/* Center Suit Pip */}
      <div className={`pointer-events-none relative z-10 -my-2 flex items-center justify-center leading-none ${centerPipClass}`}>
        {meta.symbol}
      </div>

      {/* Bottom-Right Inverted Index (authentic playing card corner, zero text collision) */}
      <div className="relative z-10 flex w-full justify-end leading-none">
        <div className="flex rotate-180 flex-col items-center leading-none">
          <span className={`font-display font-extrabold tracking-tight ${indexTextClass}`}>
            {rank}
          </span>
          <span className={`mt-0.5 leading-none ${pipSmallClass}`}>
            {meta.symbol}
          </span>
        </div>
      </div>
    </button>
  );
}

interface CardBackStackProps {
  count: number;
}

export function CardBackStack({ count }: CardBackStackProps) {
  if (count <= 0) {
    return (
      <div className="flex h-7 w-5 items-center justify-center rounded border border-dashed border-[#c7b89c] text-[9px] font-bold text-[#8c7f6b]">
        0
      </div>
    );
  }

  const visibleLayers = Math.min(count, 4);

  return (
    <div className="relative flex h-7 w-7 items-center">
      {Array.from({ length: visibleLayers }).map((_, idx) => (
        <div
          key={idx}
          style={{ left: `${idx * 3}px`, zIndex: idx + 1 }}
          className="card-back-pattern absolute top-0 h-7 w-5 rounded-[3px] border border-[#f5ecd9] shadow-sm"
        />
      ))}
    </div>
  );
}
