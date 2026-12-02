import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Flame,
  MessageSquare,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { MAX_GUESS_LOG_ENTRIES, RANKS, SUIT_META, TOTAL_SETS } from '@shared/constants';
import type { ActionLogEntry, ClientGameState } from '@shared/types';
import { ChatPanel } from './ChatPanel';
import {
  formatOfflineKickCountdown,
  offlineKickSecondsRemaining,
  useOfflineKickClock,
} from '../hooks/useOfflineKickClock';

interface ScoreboardAndLogProps {
  state: ClientGameState;
  onSendChat: (text: string) => Promise<boolean>;
  onKickOfflinePlayer: (playerId: string) => Promise<boolean>;
  section?: 'all' | 'score' | 'log' | 'chat';
}

type LogFilter = 'all' | 'guesses';
type FeedTab = 'log' | 'chat';

function MiniCardTag({
  rank,
  suit,
}: {
  rank: NonNullable<ActionLogEntry['rank']>;
  suit: NonNullable<ActionLogEntry['suit']>;
}) {
  const meta = SUIT_META[suit];
  const isRed = meta.color === 'red';
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded border border-[#cfc0a2] bg-[#fffdf7] px-1.5 py-0.5 font-display text-[11px] font-extrabold leading-none shadow-2xs ${
        isRed ? 'text-[#b91c1c]' : 'text-[#1c1917]'
      }`}
      title={`${rank} ${meta.name}`}
    >
      <span>{rank}</span>
      <span>{meta.symbol}</span>
    </span>
  );
}

export function ScoreboardAndLog({
  state,
  onSendChat,
  onKickOfflinePlayer,
  section = 'all',
}: ScoreboardAndLogProps) {
  const [filter, setFilter] = useState<LogFilter>('all');
  const [activeTab, setActiveTab] = useState<FeedTab>('log');
  const [seenChatCount, setSeenChatCount] = useState(state.chatMessages.length);
  const [kickingPlayerId, setKickingPlayerId] = useState<string | null>(null);
  const clockNow = useOfflineKickClock(state.players);
  const isHost = Boolean(
    state.players.find((player) => player.id === state.meId)?.isHost
  );

  // Sync seen chat count while chat tab is actively visible
  useEffect(() => {
    if (activeTab === 'chat' || section === 'chat') {
      setSeenChatCount(state.chatMessages.length);
    }
  }, [activeTab, section, state.chatMessages.length]);

  const unreadChatCount =
    activeTab === 'chat' || section === 'chat'
      ? 0
      : Math.max(0, state.chatMessages.length - seenChatCount);

  const isCapsa = state.mode === 'capsa_banting';
  const capsaFinishMap = new Map(
    (state.capsa?.finishOrder ?? []).map((f) => [f.playerId, f])
  );

  const sortedPlayers = [...state.players].sort((a, b) => {
    if (isCapsa) {
      const fa = capsaFinishMap.get(a.id)?.place ?? 99;
      const fb = capsaFinishMap.get(b.id)?.place ?? 99;
      if (fa !== fb) return fa - fb;
      if (a.cardCount !== b.cardCount) return a.cardCount - b.cardCount;
      return a.seatIndex - b.seatIndex;
    }
    if (b.score !== a.score) return b.score - a.score;
    return a.seatIndex - b.seatIndex;
  });

  const completedByRank = new Map(
    state.completedSets.map((set) => [set.rank, set.ownerId])
  );
  const nameOf = (id?: string) => {
    if (!id) return '-';
    return state.players.find((p) => p.id === id)?.name ?? id;
  };

  const handleKickOfflinePlayer = async (playerId: string, playerName: string) => {
    if (
      !window.confirm(
        `Kick ${playerName}? Karena permainan sedang berjalan, bot akan mengambil alih kursinya.`
      )
    ) {
      return;
    }
    setKickingPlayerId(playerId);
    await onKickOfflinePlayer(playerId);
    setKickingPlayerId(null);
  };

  const showScore = section === 'all' || section === 'score';
  const showFeedCard = section === 'all' || section === 'log' || section === 'chat';
  const effectiveTab: FeedTab =
    section === 'log' ? 'log' : section === 'chat' ? 'chat' : activeTab;

  const guessCount = state.actionLog.filter((e) =>
    isCapsa
      ? e.type === 'capsa_play' ||
        e.type === 'capsa_bomb' ||
        e.type === 'capsa_dragon' ||
        e.type === 'capsa_discard_threes' ||
        e.type === 'capsa_finish'
      : e.type === 'guess_hit' ||
        e.type === 'guess_miss' ||
        e.type === 'event_hit' ||
        e.type === 'event_miss' ||
        e.type === 'quartet_completed' ||
        e.type === 'deal_quartet'
  ).length;

  const filteredEntries = state.actionLog
    .filter((entry) => {
      if (filter === 'guesses') {
        return isCapsa
          ? entry.type === 'capsa_play' ||
              entry.type === 'capsa_bomb' ||
              entry.type === 'capsa_dragon' ||
              entry.type === 'capsa_discard_threes' ||
              entry.type === 'capsa_finish'
          : entry.type === 'guess_hit' ||
              entry.type === 'guess_miss' ||
              entry.type === 'event_hit' ||
              entry.type === 'event_miss' ||
              entry.type === 'quartet_completed' ||
              entry.type === 'deal_quartet';
      }
      return true;
    })
    .slice()
    .reverse();

  const renderLogRow = (entry: ActionLogEntry) => {
    if (
      (entry.type === 'capsa_play' ||
        entry.type === 'capsa_bomb' ||
        entry.type === 'capsa_dragon' ||
        entry.type === 'capsa_discard_threes') &&
      entry.cards &&
      entry.cards.length > 0
    ) {
      const isBomb = entry.type === 'capsa_bomb';
      const isDragon = entry.type === 'capsa_dragon';
      const isDiscardThrees = entry.type === 'capsa_discard_threes';
      return (
        <div
          key={entry.id}
          className={`flex flex-col gap-1 px-3 py-2 text-xs ${
            isBomb
              ? 'bg-[#faecea]'
              : isDragon
                ? 'bg-[#fbf1d6]'
                : isDiscardThrees
                  ? 'bg-[#f6efe0]'
                  : 'bg-[#fffdf7]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-extrabold text-[#1f1a14]">
              {nameOf(entry.actorId)}
            </span>
            {entry.comboLabel && (
              <span
                className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                  isBomb
                    ? 'bg-[#b52b27] text-[#fffaf0]'
                    : isDragon
                      ? 'bg-[#c89635] text-[#211608]'
                      : isDiscardThrees
                        ? 'bg-[#ead8b1] text-[#5c3d07]'
                        : 'bg-[#eef7f1] text-[#174630]'
                }`}
              >
                {isBomb && <Flame className="h-2.5 w-2.5" />}
                {entry.comboLabel}
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {entry.cards.slice(0, isDragon ? 13 : 5).map((card) => (
              <MiniCardTag
                key={`${card.rank}-${card.suit}`}
                rank={card.rank}
                suit={card.suit}
              />
            ))}
          </div>
        </div>
      );
    }

    if (entry.type === 'capsa_finish') {
      return (
        <div
          key={entry.id}
          className="flex items-center gap-1.5 bg-[#fbf1d6] px-3 py-2 text-xs font-bold text-[#4d3206]"
        >
          <Trophy className="h-3.5 w-3.5 shrink-0 text-[#b47c18]" />
          <span>{entry.message}</span>
        </div>
      );
    }

    if (entry.type === 'capsa_pass') {
      return (
        <div
          key={entry.id}
          className="flex items-center justify-between gap-2 bg-[#faf6ec]/70 px-3 py-1.5 text-[11px] text-[#6b5e4a]"
        >
          <span className="truncate font-semibold">{nameOf(entry.actorId)}</span>
          <span className="rounded border border-[#d6c8ad] bg-[#f4ecda] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#6e4a0c]">
            Pass
          </span>
        </div>
      );
    }
    if (
      (entry.type === 'guess_hit' ||
        entry.type === 'guess_miss' ||
        entry.type === 'event_hit' ||
        entry.type === 'event_miss') &&
      entry.rank &&
      entry.suit
    ) {
      const isHit = entry.type === 'guess_hit' || entry.type === 'event_hit';
      const isEvent = entry.type === 'event_hit' || entry.type === 'event_miss';
      return (
        <div
          key={entry.id}
          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
            isHit ? 'bg-[#eef7f1]/75' : 'bg-[#fffdf7]'
          }`}
        >
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            {isEvent && (
              <span className="rounded bg-[#efe0bb] px-1 py-0.5 text-[9px] font-extrabold tracking-wide text-[#7a5b12] uppercase">
                Event
              </span>
            )}
            <span className="truncate font-extrabold text-[#1f1a14]">
              {nameOf(entry.actorId)}
            </span>
            <ArrowRight className="h-3 w-3 shrink-0 text-[#9c8e78]" />
            <span className="truncate font-semibold text-[#5a4e3d]">
              {nameOf(entry.targetId)}
            </span>
            <MiniCardTag rank={entry.rank} suit={entry.suit} />
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide ${
              isHit
                ? 'bg-[#1f533b] text-[#faf5ea]'
                : 'border border-[#e3bdb9] bg-[#faecea] text-[#9b221e]'
            }`}
          >
            {isHit ? (
              <>
                <Check className="h-2.5 w-2.5" />
                <span>Kena</span>
              </>
            ) : (
              <>
                <X className="h-2.5 w-2.5" />
                <span>Salah</span>
              </>
            )}
          </span>
        </div>
      );
    }

    if (
      (entry.type === 'quartet_completed' || entry.type === 'deal_quartet') &&
      entry.rank
    ) {
      return (
        <div
          key={entry.id}
          className="flex items-center justify-between gap-2 bg-[#fbf1d6] px-3 py-2 text-xs"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#b47c18]" />
            <span className="truncate font-extrabold text-[#4d3206]">
              {nameOf(entry.actorId)}
            </span>
            <span className="text-[#6e4c11]">kwartet</span>
            <span className="rounded border border-[#c89635] bg-[#fffdf7] px-1.5 py-0.5 font-display text-[11px] font-extrabold leading-none text-[#4d3206]">
              {entry.rank}
            </span>
          </div>
          <span className="shrink-0 rounded bg-[#c89635] px-1.5 py-0.5 text-[10px] font-extrabold text-[#211608]">
            +1 Poin
          </span>
        </div>
      );
    }

    const dotColor =
      entry.type === 'hompimpa_winner' || entry.type === 'game_finished'
        ? 'bg-[#c89635]'
        : entry.type === 'hompimpa_round'
          ? 'bg-[#8f7d63]'
          : 'bg-[#1f533b]';

    const textStyle =
      entry.type === 'hompimpa_winner' || entry.type === 'game_finished'
        ? 'font-bold text-[#1f1a14] bg-[#f8f0dc]/70'
        : 'text-[#5b5040] bg-[#faf6ec]/70';

    return (
      <div
        key={entry.id}
        className={`flex items-start gap-2 px-3 py-1.5 text-[11px] leading-snug ${textStyle}`}
      >
        <span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
        <span>{entry.message}</span>
      </div>
    );
  };

  return (
    <div
      className={`flex flex-col gap-3 ${
        section === 'all' ? 'lg:h-[754px] xl:h-[768px]' : ''
      }`}
    >
      {showScore && (
        <section className="paper-sheet shrink-0 rounded-2xl border border-[#c8b89a] p-3.5">
          <div className="mb-2 flex items-center justify-between border-b border-[#dfd3bc] pb-2">
            <div className="flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-[#a67317]" />
              <h2 className="font-display text-sm font-extrabold text-[#1f1a14]">
                {isCapsa ? 'Status Meja' : 'Buku Skor'}
              </h2>
            </div>
            <span className="font-mono text-[11px] font-bold text-[#6a5c47]">
              {isCapsa
                ? state.capsa?.openingThrees
                  ? 'Buang 3'
                  : `Putaran #${state.capsa?.trickNumber ?? 1}`
                : `${state.completedSets.length}/${TOTAL_SETS} Set`}
            </span>
          </div>

          {/* Progress Meter */}
          <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full border border-[#d6c8ad] bg-[#e9dfc9]">
            <div
              className="h-full bg-[#1f533b] transition-all duration-300"
              style={{
                width: isCapsa
                  ? `${Math.min(100, Math.round(((state.capsa?.finishOrder.length ?? 0) / 3) * 100))}%`
                  : `${Math.round((state.completedSets.length / TOTAL_SETS) * 100)}%`,
              }}
            />
          </div>

          {/* Ruled Score Rows */}
          <div className="divide-y divide-[#e3d7c0] rounded-xl border border-[#d7c9af] bg-[#fffdf7]">
            {sortedPlayers.map((player, index) => {
              const capsaFin = isCapsa ? capsaFinishMap.get(player.id) : undefined;
              const capsaPassed =
                isCapsa &&
                Boolean(state.capsa?.passedPlayerIds.includes(player.id)) &&
                player.cardCount > 0;
              return (
                <div
                  key={player.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 text-xs ${
                    player.id === state.meId ? 'bg-[#eef7f1]' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="w-4 font-mono text-[11px] font-bold text-[#8a7c65]">
                      {index + 1}.
                    </span>
                    <span className="truncate font-bold text-[#1f1a14]">
                      {player.name}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="text-[11px] text-[#7c6e58]">
                      {player.cardCount} kartu
                    </span>
                    {isCapsa ? (
                      capsaFin ? (
                        <span className="rounded bg-[#1f533b] px-1.5 py-0.5 text-[10px] font-extrabold text-[#faf5ea]">
                          #{capsaFin.place}
                        </span>
                      ) : capsaPassed ? (
                        <span className="rounded border border-[#d8c499] bg-[#f7ebd0] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#6b4608]">
                          Pass
                        </span>
                      ) : null
                    ) : (
                      <span className="min-w-6 rounded border border-[#d8c499] bg-[#f7ebd0] px-1.5 py-0.5 text-center font-display text-xs font-extrabold leading-none text-[#6b4608]">
                        {player.score}
                      </span>
                    )}
                    {isHost &&
                      (state.phase === 'playing' || state.phase === 'hompimpa') &&
                      !player.isBot &&
                      !player.isConnected && (
                        <button
                          type="button"
                          disabled={
                            kickingPlayerId !== null ||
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
                          {kickingPlayerId === player.id
                            ? '...'
                            : offlineKickSecondsRemaining(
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
                </div>
              );
            })}
          </div>

          {/* 13 Quartets Grid (Classic only) */}
          {!isCapsa && (
            <div className="mt-2.5 border-t border-[#dfd3bc] pt-2">
              <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6a5c47]">
                Status 13 Kwartet
              </p>
              <div className="grid grid-cols-7 gap-1">
                {RANKS.map((rank) => {
                  const ownerId = completedByRank.get(rank);
                  return (
                    <div
                      key={rank}
                      title={
                        ownerId
                          ? `Kwartet ${rank} diselesaikan oleh ${nameOf(ownerId)}`
                          : `Kwartet ${rank} masih beredar`
                      }
                      className={`flex h-6 items-center justify-center rounded border font-display text-[11px] font-bold ${
                        ownerId
                          ? 'border-[#b8862b] bg-[#f6e3b4] text-[#5c3a06]'
                          : 'border-[#ddd0b8] bg-[#efe5cf]/70 text-[#9c8e78]'
                      }`}
                    >
                      {rank}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      {showFeedCard && (
        <section
          className={`paper-sheet flex min-h-0 flex-col rounded-2xl border border-[#c8b89a] p-3.5 ${
            section === 'all' ? 'flex-1' : ''
          }`}
        >
          {/* Tab Header (Desktop shows Catatan | Chat tabs; Mobile drawer shows single header) */}
          {section === 'all' ? (
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#dfd3bc] pb-2">
              <div className="grid w-full grid-cols-2 rounded-xl border border-[#d4c5a8] bg-[#ece2cc] p-0.5 text-xs font-extrabold">
                <button
                  type="button"
                  onClick={() => setActiveTab('log')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                    effectiveTab === 'log'
                      ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                      : 'text-[#6e604a] hover:text-[#1f1a14]'
                  }`}
                >
                  <BookOpen className="h-3.5 w-3.5 text-[#1f533b]" />
                  <span>Catatan</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('chat');
                    setSeenChatCount(state.chatMessages.length);
                  }}
                  className={`relative inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                    effectiveTab === 'chat'
                      ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                      : 'text-[#6e604a] hover:text-[#1f1a14]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#a67317]" />
                  <span>Chat</span>
                  {unreadChatCount > 0 && (
                    <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#b52b27] px-1 text-[10px] font-extrabold text-[#fffaf0]">
                      {unreadChatCount > 9 ? '9+' : unreadChatCount}
                    </span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#dfd3bc] pb-2">
              <div className="flex items-center gap-1.5">
                {effectiveTab === 'chat' ? (
                  <>
                    <MessageSquare className="h-4 w-4 text-[#a67317]" />
                    <h2 className="font-display text-sm font-extrabold text-[#1f1a14]">
                      Chat Meja
                    </h2>
                  </>
                ) : (
                  <>
                    <BookOpen className="h-4 w-4 text-[#1f533b]" />
                    <h2 className="font-display text-sm font-extrabold text-[#1f1a14]">
                      Catatan Meja
                    </h2>
                  </>
                )}
              </div>
              {effectiveTab === 'log' && (
                <div className="flex items-center rounded-lg border border-[#d4c5a8] bg-[#ece2cc] p-0.5 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setFilter('all')}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                      filter === 'all'
                        ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                        : 'text-[#6e604a]'
                    }`}
                  >
                    Semua ({state.actionLog.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilter('guesses')}
                    className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                      filter === 'guesses'
                        ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                        : 'text-[#6e604a]'
                    }`}
                  >
                    {isCapsa ? 'Banting' : 'Tebakan'} ({guessCount})
                  </button>
                </div>
              )}
            </div>
          )}

          {effectiveTab === 'log' ? (
            <div className="flex min-h-0 flex-1 flex-col">
              {section === 'all' && (
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center rounded-lg border border-[#d4c5a8] bg-[#ece2cc] p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setFilter('all')}
                      className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                        filter === 'all'
                          ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                          : 'text-[#6e604a] hover:text-[#1f1a14]'
                      }`}
                    >
                      Semua ({state.actionLog.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFilter('guesses')}
                      className={`cursor-pointer rounded-md px-2 py-0.5 transition ${
                        filter === 'guesses'
                          ? 'bg-[#fffdf7] text-[#1f1a14] shadow-2xs'
                          : 'text-[#6e604a] hover:text-[#1f1a14]'
                      }`}
                    >
                      {isCapsa ? 'Banting' : 'Tebakan'} ({guessCount})
                    </button>
                  </div>
                  <span className="text-[10px] font-medium text-[#8a7c65]">
                    Terbaru di atas
                  </span>
                </div>
              )}

              <div
                className={`custom-scrollbar min-h-0 flex-1 overflow-y-auto rounded-xl border border-[#d7c9af] bg-[#fffdf7] ${
                  section === 'log' ? 'max-h-[55dvh]' : ''
                }`}
              >
                {filteredEntries.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-[#8a7c65]">
                    {filter === 'guesses'
                      ? 'Belum ada tebakan kartu di ronde ini.'
                      : 'Belum ada catatan permainan.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[#e8dec9]">
                    {filteredEntries.map(renderLogRow)}
                  </div>
                )}
              </div>

              {!isCapsa && (
                <p className="mt-1.5 shrink-0 text-[10px] font-medium text-[#8a7c65]">
                  Catatan hanya menyimpan {MAX_GUESS_LOG_ENTRIES} tebakan terakhir.
                </p>
              )}
            </div>
          ) : (
            <ChatPanel
              messages={state.chatMessages}
              meId={state.meId}
              onSendChat={onSendChat}
              listClassName={section === 'chat' ? 'h-[42dvh]' : 'min-h-0 flex-1'}
            />
          )}
        </section>
      )}
    </div>
  );
}
