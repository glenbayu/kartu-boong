import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  Bot,
  Crown,
  FastForward,
  Flame,
  MessageCircle,
  Sparkles,
  Trophy,
  User,
  WifiOff,
} from 'lucide-react';
import type { CapsaHandSortMode } from '@shared/capsa';
import { BOT_DIFFICULTY_META, SUIT_META } from '@shared/constants';
import type {
  Card,
  ClientGameState,
  GuessAction,
  HompimpaOrSuitChoice,
  PublicPlayer,
  Rank,
  Suit,
} from '@shared/types';
import { CapsaHandPanel } from './CapsaHandPanel';
import { CapsaTableStage } from './CapsaTableStage';
import { GuessBar } from './GuessBar';
import { HandPanel } from './HandPanel';
import { HompimpaModal } from './HompimpaModal';
import { CardBackStack } from './PlayingCard';

type DealStage = 'gather' | 'shuffle' | 'deal' | 'done';

interface SeatCoord {
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  rot: number; // landing tilt in deg
}

interface CardTableArenaProps {
  state: ClientGameState;
  selectedTargetId: string | null;
  selectedRank: Rank | null;
  selectedSuit: Suit | null;
  submittingGuess: boolean;
  selectedCapsaKeys?: ReadonlySet<string>;
  capsaSortMode?: CapsaHandSortMode;
  submittingCapsa?: boolean;
  compactLandscape?: boolean;
  onSelectTarget: (targetId: string) => void;
  onSelectRank: (rank: Rank) => void;
  onSelectSuit: (suit: Suit) => void;
  onSubmitHompimpaChoice: (choice: HompimpaOrSuitChoice) => Promise<boolean>;
  onSubmitGuess: (action: GuessAction) => Promise<void>;
  onToggleCapsaCard?: (card: Card) => void;
  onClearCapsaSelection?: () => void;
  onChangeCapsaSortMode?: (mode: CapsaHandSortMode) => void;
  onPlayCapsa?: () => Promise<void>;
  onPassCapsa?: () => Promise<void>;
}

interface SeatZones {
  left: PublicPlayer[];
  top: PublicPlayer[];
  right: PublicPlayer[];
  coords: Map<string, SeatCoord>;
  clockwiseOrderIds: string[];
}

function computeSeatZones(
  players: PublicPlayer[],
  meId: string | null
): SeatZones {
  const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const myIdx = meId ? ordered.findIndex((p) => p.id === meId) : -1;

  // Rotate so opponents are ordered strictly clockwise starting after "me" (at bottom / 6 o'clock)
  const opponents: PublicPlayer[] = [];
  if (myIdx >= 0) {
    for (let i = 1; i < ordered.length; i++) {
      opponents.push(ordered[(myIdx + i) % ordered.length]);
    }
  } else {
    opponents.push(...ordered);
  }

  let left: PublicPlayer[] = [];
  let top: PublicPlayer[] = [];
  let right: PublicPlayer[] = [];

  const n = opponents.length;
  if (n <= 3) {
    left = opponents.slice(0, 1);
    top = opponents.slice(1, 2);
    right = opponents.slice(2, 3);
  } else if (n === 4) {
    left = [opponents[0]];
    top = [opponents[1], opponents[2]];
    right = [opponents[3]];
  } else if (n === 5) {
    left = [opponents[0]];
    top = [opponents[1], opponents[2], opponents[3]];
    right = [opponents[4]];
  } else {
    // 6 opponents (7 total players): bottom-left -> upper-left -> top-left -> top-right -> upper-right -> bottom-right
    left = [opponents[1], opponents[0]]; // rendered top-to-bottom on left column
    top = [opponents[2], opponents[3]];
    right = [opponents[4], opponents[5]];
  }

  const coords = new Map<string, SeatCoord>();
  if (meId) {
    coords.set(meId, { x: 50, y: 88, rot: 0 });
  }

  // Assign coordinates matching left, top, right zones
  left.forEach((p, idx) => {
    const y = left.length === 1 ? 46 : idx === 0 ? 34 : 58;
    coords.set(p.id, { x: 11, y, rot: -18 });
  });

  top.forEach((p, idx) => {
    const step = 100 / (top.length + 1);
    const x = top.length === 1 ? 50 : Math.round(step * (idx + 1));
    coords.set(p.id, { x, y: 12, rot: (idx - (top.length - 1) / 2) * 8 });
  });

  right.forEach((p, idx) => {
    const y = right.length === 1 ? 46 : idx === 0 ? 34 : 58;
    coords.set(p.id, { x: 89, y, rot: 18 });
  });

  const clockwiseOrderIds = ordered.map((p) => p.id);

  return { left, top, right, coords, clockwiseOrderIds };
}

interface OpponentSeatCardProps {
  player: PublicPlayer;
  state: ClientGameState;
  displayedCardCount: number;
  isMyTurn: boolean;
  isSelected: boolean;
  isMissFlash: boolean;
  recentChatText?: string | null;
  seatSide: 'top' | 'left' | 'right' | 'mobile';
  bubblePlacement?: 'above' | 'below';
  compact?: boolean;
  onSelectTarget: (playerId: string) => void;
}

function OpponentSeatCard({
  player,
  state,
  displayedCardCount,
  isMyTurn,
  isSelected,
  isMissFlash,
  recentChatText = null,
  seatSide,
  bubblePlacement = 'below',
  compact = false,
  onSelectTarget,
}: OpponentSeatCardProps) {
  const isCapsa = state.mode === 'capsa_banting';
  const capsaFinish = isCapsa
    ? state.capsa?.finishOrder.find((f) => f.playerId === player.id) ?? null
    : null;
  const capsaPassed = isCapsa
    ? Boolean(state.capsa?.passedPlayerIds.includes(player.id))
    : false;
  const isCurrentTurn =
    state.phase === 'playing' && state.currentTurnPlayerId === player.id;
  const isTargetable = !isCapsa && isMyTurn && player.cardCount > 0;
  const isEmpty = player.cardCount === 0;
  const activeBotThought =
    state.botActivity?.playerId === player.id ? state.botActivity : null;

  const bubbleAlignClass =
    seatSide === 'left'
      ? 'left-0'
      : seatSide === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  const bubbleVerticalClass =
    bubblePlacement === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5';

  return (
    <div className={`relative w-full ${compact ? '' : 'max-w-[180px]'}`}>
      <button
        type="button"
        disabled={!isTargetable}
        onClick={() => isTargetable && onSelectTarget(player.id)}
        className={`relative flex w-full flex-col justify-between rounded-xl border-2 text-left transition-colors ${
          compact ? 'px-2 py-1.5' : 'px-2.5 py-2'
        } ${
          isSelected
            ? 'border-[#b52b27] bg-[#fff7eb] shadow-[0_4px_0_#8e1f1c,0_10px_18px_rgba(6,18,12,0.48)]'
            : isCurrentTurn
              ? 'border-[#d6a23e] bg-[#fcf5e3] shadow-[0_4px_0_#8f681d,0_8px_16px_rgba(6,18,12,0.4)]'
              : isTargetable
                ? 'cursor-pointer border-[#cbbba0] bg-[#f7f1e3] shadow-[0_3px_0_#0f281c] hover:border-[#d6a23e] hover:bg-[#fffcf4]'
                : 'cursor-default border-[#c4b498]/90 bg-[#f2ead8] shadow-[0_2px_0_#0f281c]'
        } ${isEmpty ? 'opacity-65' : ''}`}
      >
        {/* Top Row: Seat + Name + Score */}
        <div className="flex items-center justify-between gap-1">
          <div className="flex min-w-0 items-center gap-1">
            <span
              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded text-[9px] font-extrabold sm:h-4.5 sm:w-4.5 sm:text-[10px] ${
                isCurrentTurn
                  ? 'bg-[#c89635] text-[#211608]'
                  : 'bg-[#e3d7be] text-[#534634]'
              }`}
            >
              {player.seatIndex + 1}
            </span>
            {!compact &&
              (player.isBot ? (
                <Bot className="h-3.5 w-3.5 shrink-0 text-[#6e5f48]" />
              ) : (
                <User className="h-3.5 w-3.5 shrink-0 text-[#1f533b]" />
              ))}
            <span className="truncate text-[11px] font-extrabold text-[#1f1a14] sm:text-xs">
              {player.name}
            </span>
            {!compact && player.isHost && (
              <Crown className="h-3 w-3 shrink-0 text-[#b47c18]" />
            )}
          </div>

          {isCapsa ? (
            capsaFinish && (
              <span
                className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#b8862b] bg-[#f6e3b4] px-1.5 py-0.5 text-[9px] font-extrabold text-[#5c3a06] sm:text-[10px]"
                title={`Juara #${capsaFinish.place}`}
              >
                <Trophy className="h-2.5 w-2.5 text-[#a67317]" />
                #{capsaFinish.place}
              </span>
            )
          ) : (
            <span
              className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[#dccda9] bg-[#f4e8ca] px-1 py-0.5 text-[9px] font-extrabold text-[#6b4709] sm:px-1.5 sm:text-[10px]"
              title={`${player.score} poin kwartet`}
            >
              <Trophy className="h-2.5 w-2.5 text-[#a67317]" />
              {player.score}
            </span>
          )}
        </div>

        {/* Fixed-height Status Chip Row so seat card height never jumps! */}
        <div className="mt-1 flex h-4 items-center gap-1 overflow-hidden">
          {isCurrentTurn && (
            <span className="inline-flex items-center gap-1 rounded border border-[#b47c18]/40 bg-[#f6e3b4] px-1 py-0.5 text-[9px] font-extrabold uppercase leading-none tracking-wide text-[#6b4608]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#b52b27]" />
              Giliran
            </span>
          )}
          {!isCapsa && isCurrentTurn && state.streakCount > 0 && (
            <span className="inline-flex items-center gap-0.5 rounded bg-[#b52b27] px-1 py-0.5 text-[9px] font-bold leading-none text-[#fffaf0]">
              <Flame className="h-2.5 w-2.5" />
              {state.streakCount}x
            </span>
          )}
          {!isCapsa && isSelected && (
            <span className="rounded bg-[#b52b27] px-1 py-0.5 text-[9px] font-extrabold uppercase leading-none text-[#fffaf0]">
              Target
            </span>
          )}
          {isCapsa && capsaPassed && !isEmpty && (
            <span className="rounded border border-[#c89635]/50 bg-[#efe2c4] px-1.5 py-0.5 text-[9px] font-extrabold uppercase leading-none text-[#6e4a0c]">
              Pass
            </span>
          )}
          {isCapsa && capsaFinish ? (
            <span className="rounded bg-[#1f533b] px-1.5 py-0.5 text-[9px] font-extrabold uppercase leading-none text-[#faf5ea]">
              {capsaFinish.reason === 'dragon'
                ? `Dragon #${capsaFinish.place}`
                : `Juara #${capsaFinish.place}`}
            </span>
          ) : (
            isEmpty && (
              <span className="rounded bg-[#e5dac2] px-1 py-0.5 text-[9px] font-semibold leading-none text-[#6f624d]">
                Habis
              </span>
            )
          )}
          {!player.isBot && !player.isConnected && (
            <span className="inline-flex items-center gap-0.5 text-[9px] font-bold leading-none text-[#b52b27]">
              <WifiOff className="h-2.5 w-2.5" /> Offline
            </span>
          )}
          {!isCurrentTurn &&
            !isSelected &&
            !capsaPassed &&
            !isEmpty &&
            player.isBot &&
            player.botDifficulty && (
              <span
                className="rounded border border-[#d6c8ad] bg-[#f4ecda] px-1 py-0.5 text-[9px] font-bold leading-none text-[#6a5c47]"
                title={BOT_DIFFICULTY_META[player.botDifficulty].description}
              >
                {BOT_DIFFICULTY_META[player.botDifficulty].shortLabel}
              </span>
            )}
        </div>

        {/* Card Back Stack + Completed Ranks */}
        <div
          className={`flex items-center justify-between gap-1 border-t border-[#e0d4bc] ${
            compact ? 'mt-1 pt-1' : 'mt-1.5 pt-1.5'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {!compact && <CardBackStack count={displayedCardCount} />}
            <span className="font-display text-[11px] font-extrabold text-[#1f1a14] sm:text-xs">
              {displayedCardCount}
              <span className="ml-0.5 font-sans text-[9px] font-medium text-[#726450] sm:text-[10px]">
                kartu
              </span>
            </span>
          </div>

          {!isCapsa && player.completedRanks.length > 0 && (
            <div className="flex flex-wrap justify-end gap-0.5">
              {player.completedRanks.slice(0, compact ? 2 : 3).map((rank) => (
                <span
                  key={rank}
                  className="rounded border border-[#d2c09b] bg-[#fffdf7] px-1 font-display text-[9px] font-bold text-[#3f3527]"
                >
                  {rank}
                </span>
              ))}
              {player.completedRanks.length > (compact ? 2 : 3) && (
                <span className="text-[9px] font-bold text-[#726450]">
                  +{player.completedRanks.length - (compact ? 2 : 3)}
                </span>
              )}
            </div>
          )}
        </div>
      </button>

      {/* FLOATING Live Chat Bubble (absolute positioned -> 0px layout shift!) */}
      {recentChatText && (
        <div
          className={`pointer-events-none absolute z-35 w-44 rounded-lg border-2 border-[#1f533b] bg-[#fffdf7] px-2.5 py-1.5 text-[11px] font-semibold leading-snug text-[#1f1a14] shadow-lg ${bubbleVerticalClass} ${bubbleAlignClass}`}
        >
          <span className="line-clamp-2">"{recentChatText}"</span>
        </div>
      )}

      {/* FLOATING Natural Bot Thought Bubble (absolute positioned -> 0px layout shift!) */}
      {!recentChatText && activeBotThought && !compact && (
        <div
          className={`pointer-events-none absolute z-30 flex w-44 items-start gap-1.5 rounded-lg border border-[#d8c18b] bg-[#fffaf0]/95 px-2 py-1 text-[11px] leading-snug text-[#4e3f27] shadow-md ${bubbleVerticalClass} ${bubbleAlignClass}`}
        >
          <MessageCircle className="mt-0.5 h-3 w-3 shrink-0 animate-pulse text-[#b47c18]" />
          <span className="italic">{activeBotThought.message}</span>
        </div>
      )}

      {/* Brief Miss Speech Stamp */}
      {isMissFlash && (
        <div className="pointer-events-none absolute -top-2 right-1 z-20 rounded-md border border-[#8e1f1c] bg-[#b52b27] px-1.5 py-0.5 text-[9px] font-extrabold text-[#fffaf0] shadow-md sm:-top-2.5 sm:right-2 sm:px-2 sm:text-[10px]">
          Nggak punya!
        </div>
      )}
    </div>
  );
}

export function CardTableArena({
  state,
  selectedTargetId,
  selectedRank,
  selectedSuit,
  submittingGuess,
  selectedCapsaKeys = new Set<string>(),
  capsaSortMode = 'rank',
  submittingCapsa = false,
  compactLandscape = false,
  onSelectTarget,
  onSelectRank,
  onSelectSuit,
  onSubmitHompimpaChoice,
  onSubmitGuess,
  onToggleCapsaCard,
  onClearCapsaSelection,
  onChangeCapsaSortMode,
  onPlayCapsa,
  onPassCapsa,
}: CardTableArenaProps) {
  const isCapsa = state.mode === 'capsa_banting';
  const zones = useMemo(
    () => computeSeatZones(state.players, state.meId),
    [state.players, state.meId]
  );

  // Deal & Shuffle Animation Orchestrator (plays once per fresh match deal, immune to mid-deal socket updates)
  const gameDealKey = `${state.roomId}:${state.actionLog[0]?.id ?? ''}`;
  const playedDealKeyRef = useRef<string | null>(null);
  const dealTimersRef = useRef<{
    timeouts: Array<ReturnType<typeof setTimeout>>;
    interval: ReturnType<typeof setInterval> | null;
  }>({ timeouts: [], interval: null });
  const [dealStage, setDealStage] = useState<DealStage>('done');
  const [dealProgress, setDealProgress] = useState(1); // 0..1 during 'deal' stage

  const clearDealTimers = () => {
    for (const t of dealTimersRef.current.timeouts) {
      clearTimeout(t);
    }
    dealTimersRef.current.timeouts = [];
    if (dealTimersRef.current.interval) {
      clearInterval(dealTimersRef.current.interval);
      dealTimersRef.current.interval = null;
    }
  };

  useEffect(() => {
    return () => clearDealTimers();
  }, []);

  useEffect(() => {
    const isFreshClassicDeal =
      state.mode === 'classic' &&
      state.phase === 'hompimpa' &&
      state.hompimpa !== null &&
      state.hompimpa.history.length === 0 &&
      state.hompimpa.submittedPlayerIds.length === 0 &&
      state.actionLog.length > 0;

    const isFreshCapsaDeal =
      state.mode === 'capsa_banting' &&
      state.phase === 'playing' &&
      state.turnNumber === 1 &&
      state.capsa !== null &&
      state.capsa.tablePlay === null &&
      state.capsa.passedPlayerIds.length === 0 &&
      state.actionLog.length > 0;

    if ((!isFreshClassicDeal && !isFreshCapsaDeal) || playedDealKeyRef.current === gameDealKey) {
      return;
    }

    playedDealKeyRef.current = gameDealKey;
    clearDealTimers();
    setDealStage('gather');
    setDealProgress(0);

    const tShuffle = setTimeout(() => {
      setDealStage('shuffle');
    }, 520);

    const tDeal = setTimeout(() => {
      setDealStage('deal');
    }, 1980);

    const tProgressStart = setTimeout(() => {
      const startTime = Date.now();
      const duration = 1550;
      dealTimersRef.current.interval = setInterval(() => {
        const pct = Math.min(1, (Date.now() - startTime) / duration);
        setDealProgress(pct);
        if (pct >= 1 && dealTimersRef.current.interval) {
          clearInterval(dealTimersRef.current.interval);
          dealTimersRef.current.interval = null;
        }
      }, 65);
    }, 2000);

    const tDone = setTimeout(() => {
      clearDealTimers();
      setDealProgress(1);
      setDealStage('done');
    }, 3720);

    dealTimersRef.current.timeouts = [tShuffle, tDeal, tProgressStart, tDone];
  }, [
    gameDealKey,
    state.mode,
    state.phase,
    state.hompimpa,
    state.capsa,
    state.turnNumber,
    state.actionLog.length,
  ]);

  const skipDealAnimation = () => {
    clearDealTimers();
    setDealProgress(1);
    setDealStage('done');
  };

  // Card Transfer Flight & Quartet Pop on GuessResult changes (isolated timers so botActivity updates don't cancel flights)
  const lastAnimatedGuessRef = useRef<string | null>(null);
  const fxTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const [flyingTransfer, setFlyingTransfer] = useState<{
    id: string;
    rank: Rank;
    suit: Suit;
    from: SeatCoord;
    to: SeatCoord;
  } | null>(null);
  const [quartetBanner, setQuartetBanner] = useState<{
    id: string;
    rank: Rank;
    actorName: string;
  } | null>(null);
  const [missCardFx, setMissCardFx] = useState<{
    id: string;
    rank: Rank;
    suit: Suit;
    at: SeatCoord;
  } | null>(null);
  const [missTargetId, setMissTargetId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      for (const t of fxTimersRef.current) clearTimeout(t);
      fxTimersRef.current = [];
    };
  }, []);

  useEffect(() => {
    const res = state.lastGuessResult;
    if (!res || lastAnimatedGuessRef.current === res.id) return;
    lastAnimatedGuessRef.current = res.id;

    for (const t of fxTimersRef.current) clearTimeout(t);
    fxTimersRef.current = [];

    if (res.hit) {
      const from = zones.coords.get(res.targetPlayerId) ?? { x: 50, y: 15, rot: 0 };
      const to = zones.coords.get(res.actorId) ?? { x: 50, y: 88, rot: 0 };
      setMissTargetId(null);
      setMissCardFx(null);
      setFlyingTransfer({
        id: res.id,
        rank: res.rank,
        suit: res.suit,
        from,
        to,
      });

      const tClearFlight = setTimeout(() => setFlyingTransfer(null), 1200);
      fxTimersRef.current.push(tClearFlight);

      if (res.completedSetRank) {
        const actorName =
          state.players.find((p) => p.id === res.actorId)?.name ?? 'Pemain';
        const qRank = res.completedSetRank;
        const tStartQuartet = setTimeout(() => {
          setQuartetBanner({ id: res.id, rank: qRank, actorName });
          const tClearQuartet = setTimeout(() => setQuartetBanner(null), 2150);
          fxTimersRef.current.push(tClearQuartet);
        }, 700);
        fxTimersRef.current.push(tStartQuartet);
      }
    } else {
      const at = zones.coords.get(res.targetPlayerId) ?? { x: 50, y: 20, rot: 0 };
      setFlyingTransfer(null);
      setMissTargetId(res.targetPlayerId);
      setMissCardFx({
        id: res.id,
        rank: res.rank,
        suit: res.suit,
        at,
      });
      const tClearMiss = setTimeout(() => {
        setMissTargetId(null);
        setMissCardFx(null);
      }, 1380);
      fxTimersRef.current.push(tClearMiss);
    }
  }, [state.lastGuessResult, state.players, zones.coords]);

  // Brief floating seat chat bubble (4.2s) whenever someone sends a chat message
  const lastChatIdRef = useRef<string | null>(
    state.chatMessages[state.chatMessages.length - 1]?.id ?? null
  );
  const chatBubbleTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const [recentChatByPlayer, setRecentChatByPlayer] = useState<Record<string, string>>({});

  useEffect(() => {
    const timers = chatBubbleTimersRef.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const latest = state.chatMessages[state.chatMessages.length - 1];
    if (!latest || latest.id === lastChatIdRef.current) return;
    lastChatIdRef.current = latest.id;

    const senderId = latest.senderId;
    setRecentChatByPlayer((prev) => ({ ...prev, [senderId]: latest.text }));

    const prevTimer = chatBubbleTimersRef.current.get(senderId);
    if (prevTimer) clearTimeout(prevTimer);
    const nextTimer = setTimeout(() => {
      chatBubbleTimersRef.current.delete(senderId);
      setRecentChatByPlayer((prev) => {
        const copy = { ...prev };
        delete copy[senderId];
        return copy;
      });
    }, 4200);
    chatBubbleTimersRef.current.set(senderId, nextTimer);
  }, [state.chatMessages]);

  const isMyTurn =
    state.phase === 'playing' &&
    state.meId !== null &&
    state.currentTurnPlayerId === state.meId;

  const me = state.players.find((p) => p.id === state.meId);
  const isAnimatingIntro = dealStage !== 'done';

  // Flying deal card descriptors (20 crisp cards shooting clockwise across all seats)
  const flyingDealCards = useMemo(() => {
    if (dealStage !== 'deal') return [];
    const seatIds = zones.clockwiseOrderIds;
    if (seatIds.length === 0) return [];
    const totalPulses = Math.min(24, seatIds.length * 4);
    return Array.from({ length: totalPulses }, (_, i) => {
      const targetId = seatIds[i % seatIds.length];
      const coord = zones.coords.get(targetId) ?? { x: 50, y: 50, rot: 0 };
      return {
        key: `deal-${i}`,
        delayMs: i * 62,
        coord,
      };
    });
  }, [dealStage, zones.clockwiseOrderIds, zones.coords]);

  const displayedCountFor = (player: PublicPlayer): number => {
    if (dealStage === 'gather' || dealStage === 'shuffle') return 0;
    if (dealStage === 'deal') return Math.round(player.cardCount * dealProgress);
    return player.cardCount;
  };

  const visibleMyHandCount =
    dealStage === 'gather' || dealStage === 'shuffle'
      ? 0
      : dealStage === 'deal'
        ? Math.max(0, Math.round(state.myHand.length * dealProgress))
        : state.myHand.length;

  const displayedMyHand = state.myHand.slice(0, visibleMyHandCount);

  const mobileOpponents = state.players.filter((p) => p.id !== state.meId);

  return (
    <div
      className={`card-table-frame rounded-[20px] p-1.5 sm:rounded-[28px] sm:p-3 md:rounded-[40px] ${
        compactLandscape ? 'h-full min-h-0 overflow-hidden' : ''
      }`}
    >
      <div
        className={`card-table-cloth relative flex flex-col overflow-hidden rounded-[15px] sm:rounded-[22px] md:rounded-[32px] ${
          compactLandscape
            ? 'h-[min(296px,calc(100dvh-76px))] min-h-0 px-2 py-1.5'
            : 'px-2.5 py-2.5 sm:px-4 sm:py-3.5 md:h-[730px] xl:h-[744px]'
        }`}
      >
        {/* Subtle Decorative Inner Brass Felt Line */}
        <div className="pointer-events-none absolute inset-2 rounded-[12px] border border-[#d6b368]/20 sm:inset-2.5 sm:rounded-[16px] md:inset-3.5 md:rounded-[26px]" />

        {/* Subtle Watermark on Felt */}
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-[0.06] select-none">
          <div className="text-center text-[#f7eed8]">
            <div className="text-4xl tracking-[0.4em]">♠ ♥ ♦ ♣</div>
            <div className="font-display mt-1 text-2xl font-extrabold tracking-[0.25em] uppercase">
              {isCapsa ? 'Capsa Banting' : 'Kartu Boong'}
            </div>
          </div>
        </div>

        {/* === GLOBAL OVERLAY: FLYING DEAL CARDS === */}
        {dealStage === 'deal' && (
          <div className="pointer-events-none absolute inset-0 z-30 overflow-hidden">
            {flyingDealCards.map((fc) => (
              <div
                key={fc.key}
                style={
                  {
                    '--target-x': `${fc.coord.x}%`,
                    '--target-y': `${fc.coord.y}%`,
                    '--target-rot': `${fc.coord.rot}deg`,
                    animationDelay: `${fc.delayMs}ms`,
                  } as CSSProperties
                }
                className="animate-deal-fly card-back-pattern absolute h-16 w-11 rounded-md border-2 border-[#f7ecd6] shadow-lg"
              />
            ))}
          </div>
        )}

        {/* === GLOBAL OVERLAY: FLYING TRANSFERRED CARD ON GUESS HIT === */}
        {flyingTransfer && (
          <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
            <div
              key={flyingTransfer.id}
              style={
                {
                  '--from-x': `${flyingTransfer.from.x}%`,
                  '--from-y': `${flyingTransfer.from.y}%`,
                  '--to-x': `${flyingTransfer.to.x}%`,
                  '--to-y': `${flyingTransfer.to.y}%`,
                } as CSSProperties
              }
              className={`animate-transfer-fly absolute flex h-24 w-16 flex-col justify-between rounded-xl border-2 border-[#c89635] bg-[#fffdf7] p-1.5 shadow-[0_14px_26px_rgba(0,0,0,0.55)] ${
                SUIT_META[flyingTransfer.suit].color === 'red'
                  ? 'text-[#b91c1c]'
                  : 'text-[#1c1917]'
              }`}
            >
              <div className="flex flex-col items-center self-start leading-none">
                <span className="font-display text-xs font-extrabold">
                  {flyingTransfer.rank}
                </span>
                <span className="text-[10px]">
                  {SUIT_META[flyingTransfer.suit].symbol}
                </span>
              </div>
              <div className="text-center text-2xl leading-none">
                {SUIT_META[flyingTransfer.suit].symbol}
              </div>
              <div className="flex rotate-180 flex-col items-center self-end leading-none">
                <span className="font-display text-xs font-extrabold">
                  {flyingTransfer.rank}
                </span>
                <span className="text-[10px]">
                  {SUIT_META[flyingTransfer.suit].symbol}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* === GLOBAL OVERLAY: MISSED GUESSED CARD POP & SHAKE AT TARGET SEAT === */}
        {missCardFx && (
          <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
            <div
              key={missCardFx.id}
              style={{
                left: `${missCardFx.at.x}%`,
                top: `${missCardFx.at.y}%`,
              }}
              className="animate-miss-card-seat absolute"
            >
              <div
                className={`relative flex h-22 w-15 flex-col justify-between rounded-xl border-2 border-[#b52b27] bg-[#fffdf7] p-1.5 shadow-[0_14px_26px_rgba(0,0,0,0.5)] ${
                  SUIT_META[missCardFx.suit].color === 'red'
                    ? 'text-[#b91c1c]'
                    : 'text-[#1c1917]'
                }`}
              >
                <div className="flex flex-col items-center self-start leading-none">
                  <span className="font-display text-xs font-extrabold">
                    {missCardFx.rank}
                  </span>
                  <span className="text-[10px]">
                    {SUIT_META[missCardFx.suit].symbol}
                  </span>
                </div>
                <div className="text-center text-2xl leading-none">
                  {SUIT_META[missCardFx.suit].symbol}
                </div>
                <div className="flex rotate-180 flex-col items-center self-end leading-none">
                  <span className="font-display text-xs font-extrabold">
                    {missCardFx.rank}
                  </span>
                  <span className="text-[10px]">
                    {SUIT_META[missCardFx.suit].symbol}
                  </span>
                </div>
                <span className="absolute -top-2 -right-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#fffdf7] bg-[#b52b27] text-xs font-black text-white shadow-md">
                  ✕
                </span>
              </div>
            </div>
          </div>
        )}

        {/* === GLOBAL OVERLAY: QUARTET CELEBRATION POP === */}
        {quartetBanner && (
          <div
            key={quartetBanner.id}
            className="animate-quartet-pop pointer-events-none absolute top-[46%] left-1/2 z-40 rounded-2xl border-2 border-[#c89635] bg-[#faf4e4] px-5 py-3 text-center shadow-[0_16px_36px_rgba(4,14,9,0.65)]"
          >
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6219]">
              <Sparkles className="h-3.5 w-3.5 text-[#c89635]" />
              <span>Kwartet Lengkap!</span>
              <Sparkles className="h-3.5 w-3.5 text-[#c89635]" />
            </div>
            <p className="font-display mt-0.5 text-xl font-extrabold text-[#1f1a14]">
              Angka {quartetBanner.rank} • +1 Poin
            </p>
            <p className="text-xs font-bold text-[#1f533b]">
              {quartetBanner.actorName}
            </p>
          </div>
        )}

        {/* === TABLETOP SPATIAL LAYOUT (Zero-overlap 3-band layout in compactLandscape, full 3-rim table on desktop!) === */}
        <div
          className={`relative z-10 flex min-h-0 min-w-0 flex-1 flex-col ${
            compactLandscape ? 'justify-between gap-1' : 'gap-2 md:gap-2.5'
          }`}
        >
          {/* COMPACT LANDSCAPE MOBILE: ALL opponents in 1 sleek horizontal top bar (~48px) -> frees full width for center & hand! */}
          {compactLandscape && (
            <div className="flex shrink-0 items-center justify-center gap-1.5 overflow-x-auto pb-0.5">
              {mobileOpponents.map((opp) => {
                const isOppTurn =
                  state.phase === 'playing' && state.currentTurnPlayerId === opp.id;
                const isTargetable = !isCapsa && isMyTurn && opp.cardCount > 0;
                const isSelected = !isCapsa && isMyTurn && selectedTargetId === opp.id;
                const oppFinish = isCapsa
                  ? state.capsa?.finishOrder.find((f) => f.playerId === opp.id) ?? null
                  : null;
                const oppPassed = isCapsa
                  ? Boolean(state.capsa?.passedPlayerIds.includes(opp.id))
                  : false;
                return (
                  <button
                    key={opp.id}
                    type="button"
                    disabled={!isTargetable}
                    onClick={() => isTargetable && onSelectTarget(opp.id)}
                    className={`flex min-w-[92px] flex-1 max-w-[132px] flex-col rounded-lg border-2 px-2 py-1 text-left transition ${
                      isSelected
                        ? 'border-[#b52b27] bg-[#fff7eb] shadow-sm'
                        : isOppTurn
                          ? 'border-[#d6a23e] bg-[#fcf5e3] shadow-sm'
                          : isTargetable
                            ? 'cursor-pointer border-[#cbbba0] bg-[#f7f1e3]'
                            : 'cursor-default border-[#c4b498]/85 bg-[#f2ead8]'
                    } ${opp.cardCount === 0 ? 'opacity-60' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-[10px] font-extrabold text-[#1f1a14]">
                        {opp.seatIndex + 1}. {opp.name}
                      </span>
                      {isCapsa ? (
                        oppFinish && (
                          <span className="shrink-0 rounded bg-[#1f533b] px-1 text-[9px] font-extrabold text-[#faf5ea]">
                            #{oppFinish.place}
                          </span>
                        )
                      ) : (
                        <span className="shrink-0 rounded bg-[#f4e8ca] px-1 text-[9px] font-extrabold text-[#6b4709]">
                          ★{opp.score}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[9px] text-[#6a5e4b]">
                      <span className="font-bold text-[#1f1a14]">
                        {displayedCountFor(opp)} kartu
                      </span>
                      {isSelected ? (
                        <span className="rounded bg-[#b52b27] px-1 font-extrabold text-white">
                          TARGET
                        </span>
                      ) : isOppTurn ? (
                        <span className="rounded bg-[#f6e3b4] px-1 font-extrabold text-[#6b4608]">
                          GILIRAN
                        </span>
                      ) : oppPassed && opp.cardCount > 0 ? (
                        <span className="rounded bg-[#efe2c4] px-1 font-extrabold text-[#6e4a0c]">
                          PASS
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* PORTRAIT MOBILE OPPONENTS BAR (hidden when in landscape tabletop or desktop md+) */}
          {!compactLandscape && (
            <div
              className={`grid shrink-0 gap-1.5 sm:gap-2 md:hidden ${
                mobileOpponents.length === 3 ? 'grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'
              }`}
            >
              {mobileOpponents.map((opp) => (
                <OpponentSeatCard
                  key={opp.id}
                  player={opp}
                  state={state}
                  displayedCardCount={displayedCountFor(opp)}
                  isMyTurn={isMyTurn}
                  isSelected={isMyTurn && selectedTargetId === opp.id}
                  isMissFlash={missTargetId === opp.id}
                  recentChatText={recentChatByPlayer[opp.id] ?? null}
                  seatSide="mobile"
                  compact
                  onSelectTarget={onSelectTarget}
                />
              ))}
            </div>
          )}

          {/* DESKTOP TOP RIM OPPONENTS (md+ only) */}
          {!compactLandscape && zones.top.length > 0 && (
            <div className="hidden shrink-0 items-center justify-center gap-3 md:flex md:h-[108px]">
              {zones.top.map((opp) => (
                <div key={opp.id} className="w-full max-w-[180px]">
                  <OpponentSeatCard
                    player={opp}
                    state={state}
                    displayedCardCount={displayedCountFor(opp)}
                    isMyTurn={isMyTurn}
                    isSelected={isMyTurn && selectedTargetId === opp.id}
                    isMissFlash={missTargetId === opp.id}
                    recentChatText={recentChatByPlayer[opp.id] ?? null}
                    seatSide="top"
                    onSelectTarget={onSelectTarget}
                  />
                </div>
              ))}
            </div>
          )}

          {/* MIDDLE ROW: Full-width center in compactLandscape, 3-column Left | Center | Right on desktop! */}
          <div
            className={`relative z-20 grid min-h-0 min-w-0 flex-1 items-center ${
              compactLandscape
                ? 'grid-cols-1'
                : 'gap-3 md:grid-cols-[164px_minmax(0,1fr)_164px] xl:grid-cols-[180px_minmax(0,1fr)_180px]'
            }`}
          >
            {/* Desktop Left Rim */}
            {!compactLandscape && (
              <div className="hidden flex-col items-center justify-center gap-3 md:flex">
                {zones.left.map((opp, idx) => (
                  <OpponentSeatCard
                    key={opp.id}
                    player={opp}
                    state={state}
                    displayedCardCount={displayedCountFor(opp)}
                    isMyTurn={isMyTurn}
                    isSelected={isMyTurn && selectedTargetId === opp.id}
                    isMissFlash={missTargetId === opp.id}
                    recentChatText={recentChatByPlayer[opp.id] ?? null}
                    seatSide="left"
                    bubblePlacement={zones.left.length > 1 && idx === 0 ? 'above' : 'below'}
                    onSelectTarget={onSelectTarget}
                  />
                ))}
              </div>
            )}

            {/* CENTER FELT STAGE */}
            <div
              className={`relative flex min-w-0 flex-col justify-center ${
                compactLandscape ? '' : 'min-h-[156px]'
              }`}
            >
              {isAnimatingIntro ? (
                <div className={`relative flex flex-col items-center justify-center text-center ${compactLandscape ? 'py-2' : 'py-8'}`}>
                  {/* Skip animation button */}
                  <button
                    type="button"
                    onClick={skipDealAnimation}
                    className="absolute top-0 right-0 inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#3e7357] bg-[#133324]/85 px-2.5 py-1 text-[11px] font-bold text-[#d8e6dd] transition hover:border-[#c89635] hover:text-white"
                  >
                    <span>Lewati</span>
                    <FastForward className="h-3 w-3" />
                  </button>

                  {/* Center Deck Stack + Riffle Shuffle Visual */}
                  <div className={`relative flex items-center justify-center ${compactLandscape ? 'mb-2 h-20 w-36' : 'mb-5 h-28 w-44'}`}>
                    {dealStage === 'gather' && (
                      <div className={`animate-deck-gather relative ${compactLandscape ? 'h-16 w-11' : 'h-24 w-16'}`}>
                        {[0, 1, 2, 3, 4].map((layer) => (
                          <div
                            key={layer}
                            style={{
                              transform: `translate(${-layer * 1.5}px, ${-layer * 2}px)`,
                            }}
                            className="card-back-pattern absolute inset-0 rounded-lg border-2 border-[#f7ecd6] shadow-md"
                          />
                        ))}
                      </div>
                    )}

                    {dealStage === 'shuffle' && (
                      <div className="relative flex h-24 w-44 items-center justify-center">
                        {/* Left Shuffle Half */}
                        <div className={`animate-shuffle-left relative ${compactLandscape ? 'h-16 w-11' : 'h-24 w-16'}`}>
                          {[0, 1, 2].map((layer) => (
                            <div
                              key={layer}
                              style={{
                                transform: `translate(${-layer * 1.5}px, ${-layer * 1.8}px)`,
                              }}
                              className="card-back-pattern absolute inset-0 rounded-lg border-2 border-[#f7ecd6] shadow-md"
                            />
                          ))}
                        </div>
                        {/* Right Shuffle Half */}
                        <div className={`animate-shuffle-right absolute ${compactLandscape ? 'h-16 w-11' : 'h-24 w-16'}`}>
                          {[0, 1, 2].map((layer) => (
                            <div
                              key={layer}
                              style={{
                                transform: `translate(${layer * 1.5}px, ${-layer * 1.8}px)`,
                              }}
                              className="card-back-pattern absolute inset-0 rounded-lg border-2 border-[#f7ecd6] shadow-md"
                            />
                          ))}
                        </div>
                      </div>
                    )}

                    {dealStage === 'deal' && (
                      <div className={`relative ${compactLandscape ? 'h-16 w-11' : 'h-24 w-16'}`}>
                        {Array.from({
                          length: Math.max(1, Math.round((1 - dealProgress) * 5)),
                        }).map((_, layer) => (
                          <div
                            key={layer}
                            style={{
                              transform: `translate(${-layer * 1.4}px, ${-layer * 1.8}px)`,
                            }}
                            className="card-back-pattern absolute inset-0 rounded-lg border-2 border-[#f7ecd6] shadow-md"
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Stage Caption Pill */}
                  <div className="rounded-full border border-[#c89635]/60 bg-[#102c1f]/90 px-3.5 py-1 shadow-lg">
                    <p className={`font-display font-bold text-[#f7eed8] ${compactLandscape ? 'text-xs' : 'text-sm'}`}>
                      {dealStage === 'gather'
                        ? 'Menyiapkan 52 kartu remi di meja...'
                        : dealStage === 'shuffle'
                          ? 'Mengocok tumpukan kartu...'
                          : 'Membagikan kartu ke semua kursi...'}
                    </p>
                  </div>
                </div>
              ) : isCapsa ? (
                <CapsaTableStage
                  state={state}
                  selectedKeys={selectedCapsaKeys}
                  submitting={submittingCapsa}
                  compactLandscape={compactLandscape}
                  onClearSelection={() => onClearCapsaSelection?.()}
                  onPlayCards={async () => {
                    await onPlayCapsa?.();
                  }}
                  onPassTurn={async () => {
                    await onPassCapsa?.();
                  }}
                />
              ) : state.phase === 'hompimpa' ? (
                <HompimpaModal
                  state={state}
                  compactLandscape={compactLandscape}
                  onSubmitChoice={onSubmitHompimpaChoice}
                />
              ) : (
                <GuessBar
                  state={state}
                  selectedTargetId={selectedTargetId}
                  selectedRank={selectedRank}
                  selectedSuit={selectedSuit}
                  submitting={submittingGuess}
                  compactLandscape={compactLandscape}
                  onSelectTarget={onSelectTarget}
                  onSelectRank={onSelectRank}
                  onSelectSuit={onSelectSuit}
                  onSubmitGuess={onSubmitGuess}
                />
              )}
            </div>

            {/* Desktop Right Rim */}
            {!compactLandscape && (
              <div className="hidden flex-col items-center justify-center gap-3 md:flex">
                {zones.right.map((opp, idx) => (
                  <OpponentSeatCard
                    key={opp.id}
                    player={opp}
                    state={state}
                    displayedCardCount={displayedCountFor(opp)}
                    isMyTurn={isMyTurn}
                    isSelected={isMyTurn && selectedTargetId === opp.id}
                    isMissFlash={missTargetId === opp.id}
                    recentChatText={recentChatByPlayer[opp.id] ?? null}
                    seatSide="right"
                    bubblePlacement={zones.right.length > 1 && idx === 0 ? 'above' : 'below'}
                    onSelectTarget={onSelectTarget}
                  />
                ))}
              </div>
            )}
          </div>

          {/* BOTTOM EDGE: YOUR POV SEAT & FANNED HAND (z-10 beneath center controls so it never steals clicks!) */}
          <div
            className={`relative z-10 min-w-0 shrink-0 border-t border-[#d6b368]/20 ${
              compactLandscape ? 'pt-1' : 'pt-2.5'
            }`}
          >
            {/* Floating self chat bubble right above your seat */}
            {me && recentChatByPlayer[me.id] && (
              <div className="pointer-events-none absolute -top-9 left-2 z-35 max-w-[260px] rounded-lg border-2 border-[#1f533b] bg-[#fffdf7] px-2.5 py-1 text-[11px] font-semibold text-[#1f1a14] shadow-lg">
                <span className="line-clamp-1">"{recentChatByPlayer[me.id]}"</span>
              </div>
            )}
            {me && !compactLandscape && (
              <div className={`flex flex-wrap items-center justify-between gap-1.5 px-0.5 ${compactLandscape ? 'mb-1' : 'mb-1.5'}`}>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg border font-extrabold ${
                      compactLandscape ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
                    } ${
                      isMyTurn
                        ? 'border-[#d6a23e] bg-[#f6e3b4] text-[#4b3105] shadow-sm'
                        : 'border-[#3a6b51] bg-[#133324]/85 text-[#f4ecda]'
                    }`}
                  >
                    <User className="h-3 w-3" />
                    <span>
                      #{me.seatIndex + 1} {me.name}
                    </span>
                    {isMyTurn && (
                      <span className="ml-0.5 rounded bg-[#b52b27] px-1 py-0.5 text-[9px] uppercase text-[#fffaf0]">
                        Giliranmu
                      </span>
                    )}
                    {!isCapsa && isMyTurn && state.streakCount > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[9px] font-black text-[#b52b27]">
                        <Flame className="h-2.5 w-2.5" />
                        {state.streakCount}x
                      </span>
                    )}
                  </span>

                  {isCapsa ? (
                    (() => {
                      const myFinish = state.capsa?.finishOrder.find(
                        (f) => f.playerId === me.id
                      );
                      const isMePassed = Boolean(
                        state.capsa?.passedPlayerIds.includes(me.id)
                      );
                      return (
                        <>
                          {myFinish && (
                            <span className="inline-flex items-center gap-1 rounded-lg border border-[#c89635]/60 bg-[#f6e3b4] px-2.5 py-1 text-xs font-extrabold text-[#4b3105]">
                              <Trophy className="h-3 w-3 text-[#a67317]" />
                              <span>Juara #{myFinish.place}</span>
                            </span>
                          )}
                          {isMePassed && me.cardCount > 0 && (
                            <span className="rounded-lg border border-[#c89635]/50 bg-[#3a2a0f]/80 px-2 py-1 text-xs font-extrabold text-[#f4d78e]">
                              PASS
                            </span>
                          )}
                        </>
                      );
                    })()
                  ) : (
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg border border-[#c89635]/50 bg-[#271a0a]/75 font-extrabold text-[#f3d488] ${
                        compactLandscape ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
                      }`}
                    >
                      <Trophy className="h-3 w-3 text-[#d6a23e]" />
                      <span>{me.score} poin</span>
                    </span>
                  )}
                </div>

                {!isCapsa && me.completedRanks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] font-semibold text-[#c5d9cb]">
                      Kwartet:
                    </span>
                    {me.completedRanks.map((rank) => (
                      <span
                        key={rank}
                        className="rounded border border-[#c89635]/60 bg-[#f6e3b4] px-1 py-0.5 font-display text-[9px] font-extrabold text-[#4b3105]"
                      >
                        {rank}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {isCapsa ? (
              <CapsaHandPanel
                hand={displayedMyHand}
                selectedKeys={selectedCapsaKeys}
                isMyTurn={isMyTurn && !isAnimatingIntro}
                isDealing={dealStage === 'deal'}
                compactLandscape={compactLandscape}
                mustIncludeCard={state.capsa?.mustIncludeCard ?? null}
                finishPlace={
                  state.capsa?.finishOrder.find((f) => f.playerId === state.meId)
                    ?.place ?? null
                }
                sortMode={capsaSortMode}
                onChangeSortMode={(mode) => onChangeCapsaSortMode?.(mode)}
                onToggleCard={(card) => onToggleCapsaCard?.(card)}
              />
            ) : (
              <HandPanel
                hand={displayedMyHand}
                canGuess={isMyTurn && !isAnimatingIntro}
                isDealing={dealStage === 'deal'}
                compactLandscape={compactLandscape}
                selectedRank={selectedRank}
                onSelectRank={onSelectRank}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
