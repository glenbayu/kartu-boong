import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Loader2,
  LogOut,
  Maximize2,
  MessageSquare,
  Minimize2,
  Smartphone,
  Trophy,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { capsaCardKey, type CapsaHandSortMode } from '@shared/capsa';
import { GAME_MODE_META, SUITS, TOTAL_SETS } from '@shared/constants';
import { isPlayerNameBanned } from '@shared/playerName';
import type { Card, GuessAction, Rank, Suit } from '@shared/types';
import { CardTableArena } from './components/CardTableArena';
import { GameOverScreen } from './components/GameOverScreen';
import { HomeScreen } from './components/HomeScreen';
import { LobbyScreen } from './components/LobbyScreen';
import { MobileLandscapeStage } from './components/MobileLandscapeStage';
import { MysteryEventModal } from './components/MysteryEventModal';
import { ScoreboardAndLog } from './components/ScoreboardAndLog';
import { TutorialMode } from './components/TutorialMode';
import { readStoredPlayerName, useGameSocket } from './hooks/useGameSocket';
import { useMobileLandscape } from './hooks/useMobileLandscape';

export default function App() {
  const {
    connected,
    reconnecting,
    gameState,
    rooms,
    serverUrls,
    error,
    clearError,
    refreshRooms,
    createRoom,
    joinRoom,
    leaveRoom,
    addBot,
    removeBot,
    kickOfflinePlayer,
    setBotDifficulty,
    setGameMode,
    startGame,
    submitHompimpaChoice,
    submitGuess,
    submitEventAnswer,
    discardCapsaThrees,
    playCapsaCards,
    passCapsaTurn,
    playAgain,
    returnToLobby,
    sendChat,
  } = useGameSocket();

  const viewport = useMobileLandscape();
  const [rawTargetId, setRawTargetId] = useState<string | null>(null);
  const [rawRank, setRawRank] = useState<Rank | null>(null);
  const [rawSuit, setRawSuit] = useState<Suit | null>(null);
  const [submittingGuess, setSubmittingGuess] = useState(false);
  const [rawCapsaKeys, setRawCapsaKeys] = useState<string[]>([]);
  const [capsaSortMode, setCapsaSortMode] = useState<CapsaHandSortMode>('rank');
  const [submittingCapsa, setSubmittingCapsa] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<'score' | 'log' | 'chat' | null>(null);
  const [seenMobileChats, setSeenMobileChats] = useState(0);

  const totalChats = gameState?.chatMessages.length ?? 0;
  useEffect(() => {
    if (mobileSheet === 'chat') {
      setSeenMobileChats(totalChats);
    }
  }, [mobileSheet, totalChats]);
  const unreadMobileChats =
    mobileSheet === 'chat' ? 0 : Math.max(0, totalChats - seenMobileChats);

  const { selectedTargetId, selectedRank, selectedSuit } = useMemo(() => {
    if (!gameState || gameState.phase !== 'playing') {
      return { selectedTargetId: null, selectedRank: null, selectedSuit: null };
    }

    const validTarget = gameState.players.some(
      (p) => p.id === rawTargetId && p.id !== gameState.meId && p.cardCount > 0
    )
      ? rawTargetId
      : null;

    const validRank =
      rawRank && gameState.myHand.some((c) => c.rank === rawRank)
        ? rawRank
        : null;

    const validSuit =
      validRank &&
      rawSuit &&
      !gameState.myHand.some((c) => c.rank === validRank && c.suit === rawSuit)
        ? rawSuit
        : null;

    return {
      selectedTargetId: validTarget,
      selectedRank: validRank,
      selectedSuit: validSuit,
    };
  }, [gameState, rawTargetId, rawRank, rawSuit]);

  const handleSelectRank = (rank: Rank) => {
    setRawRank(rank);
    if (!gameState) {
      setRawSuit(null);
      return;
    }
    const missing = SUITS.filter(
      (s) => !gameState.myHand.some((c) => c.rank === rank && c.suit === s)
    );
    setRawSuit(missing.length === 1 ? missing[0] : null);
  };

  const handleSubmitGuess = async (action: GuessAction) => {
    setSubmittingGuess(true);
    const res = await submitGuess(action);
    setSubmittingGuess(false);
    if (res) {
      setRawSuit(null);
    }
  };

  // Prune selected Capsa cards whenever hand changes (after playing or new deal)
  const selectedCapsaKeys = useMemo(() => {
    if (
      !gameState ||
      gameState.mode !== 'capsa_banting' ||
      gameState.phase !== 'playing' ||
      gameState.capsa?.openingThrees !== null
    ) {
      return new Set<string>();
    }
    const owned = new Set(gameState.myHand.map(capsaCardKey));
    return new Set(rawCapsaKeys.filter((k) => owned.has(k)));
  }, [gameState, rawCapsaKeys]);

  const handleToggleCapsaCard = (card: Card) => {
    const key = capsaCardKey(card);
    setRawCapsaKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 5) {
        return prev;
      }
      return [...prev, key];
    });
  };

  const handleClearCapsaSelection = () => {
    setRawCapsaKeys([]);
  };

  const handlePlayCapsa = async () => {
    if (!gameState || selectedCapsaKeys.size === 0) return;
    const cardsToPlay = gameState.myHand.filter((c) =>
      selectedCapsaKeys.has(capsaCardKey(c))
    );
    if (cardsToPlay.length === 0) return;
    setSubmittingCapsa(true);
    const combo = await playCapsaCards(cardsToPlay);
    setSubmittingCapsa(false);
    if (combo) {
      setRawCapsaKeys([]);
    }
  };

  const handlePassCapsa = async () => {
    setSubmittingCapsa(true);
    const ok = await passCapsaTurn();
    setSubmittingCapsa(false);
    if (ok) {
      setRawCapsaKeys([]);
    }
  };

  const handleDiscardCapsaThrees = async () => {
    setSubmittingCapsa(true);
    const ok = await discardCapsaThrees();
    setSubmittingCapsa(false);
    if (ok) {
      setRawCapsaKeys([]);
    }
  };

  const mobileControls = viewport.isMobileViewport ? (
    <div className="flex items-center gap-1">
      {viewport.isPortraitPhone && (
        <button
          type="button"
          onClick={viewport.toggleAutoLandscape}
          aria-label="Aktifkan orientasi landscape"
          className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2.5 text-[10px] font-bold text-[#f3d99d] transition hover:border-[#c89635] active:scale-95"
          title={
            viewport.autoLandscapeEnabled
              ? 'Ubah ke tampilan Portrait'
              : 'Ubah ke tampilan Landscape'
          }
        >
          <Smartphone className="h-4 w-4 rotate-90" strokeWidth={2.25} />
          <span>Landscape</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => void viewport.requestLandscapeFullscreen()}
        className="inline-flex items-center gap-1 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2 py-1 text-[10px] font-bold text-[#f0e3cb] transition hover:border-[#c89635]"
        title={
          viewport.isFullscreen
            ? 'Keluar Layar Penuh'
            : 'Layar Penuh & Kunci Landscape'
        }
      >
        {viewport.isFullscreen ? (
          <Minimize2 className="h-3 w-3" />
        ) : (
          <Maximize2 className="h-3 w-3" />
        )}
      </button>
    </div>
  ) : null;

  const errorBanner = error && (
    <div className="fixed top-2 right-3 left-3 z-50 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-xl border-2 border-[#b52b27] bg-[#fff5f4] px-3 py-2 text-xs font-bold text-[#7a1714] shadow-xl sm:text-sm">
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-[#b52b27]" />
        <span>{error}</span>
      </div>
      <button
        type="button"
        onClick={clearError}
        className="rounded-lg p-1 text-[#993330] hover:bg-[#f7dedb] hover:text-[#5c100d]"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );

  let content: React.ReactNode;

  if (reconnecting) {
    content = (
      <div className="flex min-h-full flex-col items-center justify-center gap-3 px-4 py-12 text-[#f5eedc]">
        <Loader2 className="h-8 w-8 animate-spin text-[#dfc382]" />
        <p className="font-display text-base font-bold">
          Menyambungkan kembali ke kursimu di meja...
        </p>
      </div>
    );
  } else if (!gameState) {
    content = tutorialOpen ? (
      <>
        {errorBanner}
        <TutorialMode
          compactLandscape={viewport.isCompactLandscape}
          onExit={() => setTutorialOpen(false)}
          onStartVsBot={() => {
            setTutorialOpen(false);
            const savedName = readStoredPlayerName().trim() || 'Pemain';
            // Nama tersimpan bisa saja termasuk yang dilarang — pakai nama netral.
            void createRoom(isPlayerNameBanned(savedName) ? 'Pemain' : savedName, 3);
          }}
        />
      </>
    ) : (
      <>
        {errorBanner}
        <HomeScreen
          connected={connected}
          rooms={rooms}
          serverUrls={serverUrls}
          compactLandscape={viewport.isCompactLandscape}
          mobileControls={mobileControls}
          onCreateRoom={createRoom}
          onJoinRoom={joinRoom}
          onRefreshRooms={refreshRooms}
          onStartTutorial={() => setTutorialOpen(true)}
        />
      </>
    );
  } else if (gameState.phase === 'lobby') {
    content = (
      <>
        {errorBanner}
        <LobbyScreen
          state={gameState}
          compactLandscape={viewport.isCompactLandscape}
          mobileControls={mobileControls}
          onAddBot={addBot}
          onRemoveBot={removeBot}
          onKickOfflinePlayer={kickOfflinePlayer}
          onSetBotDifficulty={setBotDifficulty}
          onSetGameMode={setGameMode}
          onStartGame={startGame}
          onLeaveRoom={leaveRoom}
          onSendChat={sendChat}
        />
      </>
    );
  } else if (gameState.phase === 'finished') {
    content = (
      <>
        {errorBanner}
        <GameOverScreen
          state={gameState}
          compactLandscape={viewport.isCompactLandscape}
          mobileControls={mobileControls}
          onPlayAgain={playAgain}
          onReturnToLobby={returnToLobby}
          onLeaveRoom={leaveRoom}
          onKickOfflinePlayer={kickOfflinePlayer}
        />
      </>
    );
  } else {
    const me = gameState.players.find((p) => p.id === gameState.meId);
    const compact = viewport.isCompactLandscape;
    const isCapsa = gameState.mode === 'capsa_banting';
    const modeMeta = GAME_MODE_META[gameState.mode];

    content = (
      <div
        className={
          compact
            ? 'flex h-[100dvh] flex-col overflow-hidden'
            : 'min-h-[100dvh] pb-4 sm:pb-6'
        }
      >
        {errorBanner}

        {/* Sticky Wooden Table Rail Header */}
        <header className="wood-rail sticky top-0 z-30 shrink-0 border-b-2 border-[#b89352]/70 shadow-md">
          <div
            className={`mx-auto flex max-w-[1440px] items-center justify-between gap-2 ${
              compact ? 'px-2.5 py-1.5' : 'px-3 py-2 sm:px-4 sm:py-2.5'
            }`}
          >
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <div
                className={`font-display flex items-center gap-1 font-extrabold text-[#faf5ea] ${
                  compact ? 'text-sm' : 'text-base sm:text-lg'
                }`}
              >
                <span className="text-[#dfc382]">♠</span>
                <span className="truncate">{modeMeta.name}</span>
              </div>
              <span className="rounded border border-[#b89352]/55 bg-[#29170d] px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-[#f3d99d] sm:px-2 sm:text-xs">
                {gameState.roomCode}
              </span>
              <span className="hidden rounded border border-[#6e4c30] bg-[#2f1a0e] px-2 py-0.5 text-xs font-semibold text-[#e6d7ba] md:inline-block">
                {isCapsa
                  ? gameState.capsa?.openingThrees
                    ? 'Fase Buang 3'
                    : `Putaran #${gameState.capsa?.trickNumber ?? 1} • Giliran #${gameState.turnNumber}`
                  : gameState.phase === 'hompimpa'
                    ? 'Fase Hompimpa'
                    : `Giliran #${gameState.turnNumber}`}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {/* Mobile/Landscape Drawer Triggers for Buku Skor & Catatan Meja */}
              <button
                type="button"
                onClick={() =>
                  setMobileSheet((cur) => (cur === 'score' ? null : 'score'))
                }
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition sm:text-[11px] lg:hidden ${
                  mobileSheet === 'score'
                    ? 'border-[#d6a23e] bg-[#c89635] text-[#211608]'
                    : 'border-[#7c5636] bg-[#2a170c] text-[#f3d99d]'
                }`}
                title={isCapsa ? 'Buka Status Meja' : 'Buka Buku Skor'}
              >
                <Trophy className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>
                  {isCapsa
                    ? `${gameState.capsa?.finishOrder.length ?? 0}/3`
                    : `${gameState.completedSets.length}/${TOTAL_SETS}`}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setMobileSheet((cur) => (cur === 'log' ? null : 'log'))
                }
                className={`inline-flex min-h-9 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition sm:text-[11px] lg:hidden ${
                  mobileSheet === 'log'
                    ? 'border-[#d6a23e] bg-[#c89635] text-[#211608]'
                    : 'border-[#7c5636] bg-[#2a170c] text-[#f0e3cb]'
                }`}
                title="Buka Catatan Meja"
              >
                <BookOpen className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>Log</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileSheet((cur) => (cur === 'chat' ? null : 'chat'));
                  setSeenMobileChats(totalChats);
                }}
                className={`relative inline-flex min-h-9 items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition sm:text-[11px] lg:hidden ${
                  mobileSheet === 'chat'
                    ? 'border-[#d6a23e] bg-[#c89635] text-[#211608]'
                    : 'border-[#7c5636] bg-[#2a170c] text-[#f0e3cb]'
                }`}
                title="Buka Chat Meja"
              >
                <MessageSquare className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                <span>Chat</span>
                {unreadMobileChats > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#b52b27] px-1 text-[9px] font-extrabold text-[#fffaf0]">
                    {unreadMobileChats > 9 ? '9+' : unreadMobileChats}
                  </span>
                )}
              </button>

              {mobileControls}

              {me && !compact && (
                <div className="hidden items-center gap-2 rounded-lg border border-[#6e4c30] bg-[#2a170c] px-3 py-1 text-xs text-[#f2e6cf] md:flex">
                  <span className="font-bold">{me.name}</span>
                  <span className="text-[#8a6a4a]">•</span>
                  <span className="font-extrabold text-[#f0cc78]">
                    {isCapsa ? `${me.cardCount} kartu` : `${me.score} poin`}
                  </span>
                </div>
              )}

              <div
                className={`inline-flex items-center gap-1 rounded-lg border px-1.5 py-1 text-xs font-bold sm:px-2 ${
                  connected
                    ? 'border-[#3e7c5a] bg-[#173c2a] text-[#bce7cd]'
                    : 'border-[#9e312e] bg-[#4a1816] text-[#f8ccc8]'
                }`}
                title={connected ? 'Terhubung ke server' : 'Koneksi terputus'}
              >
                {connected ? (
                  <Wifi className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                ) : (
                  <WifiOff className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                )}
                {!compact && (
                  <span className="hidden sm:inline">
                    {connected ? 'Online' : 'Offline'}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      'Keluar dari permainan? Kursimu akan diambil alih oleh AI Bot agar pemain lain tetap bisa melanjutkan.'
                    )
                  ) {
                    void leaveRoom();
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2 py-1 text-xs font-bold text-[#f0e3cb] transition hover:border-[#b52b27] hover:bg-[#4a1816] sm:px-3"
                title="Keluar dari meja"
              >
                <LogOut className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                {!compact && <span className="hidden sm:inline">Keluar</span>}
              </button>
            </div>
          </div>
        </header>

        {/* Main Content Layout: min-w-0 prevents horizontal grid clipping on narrow viewports */}
        <main
          className={`mx-auto grid max-w-[1440px] items-start gap-4 ${
            compact
              ? 'h-full min-h-0 w-full max-w-none flex-1 grid-cols-1 grid-rows-1 gap-1 overflow-hidden px-1.5 py-1'
              : 'mt-2.5 px-2 sm:mt-4 sm:px-4 lg:grid-cols-12'
          }`}
        >
          <div className={compact ? 'h-full min-h-0 min-w-0' : 'min-w-0 lg:col-span-9'}>
            <CardTableArena
              state={gameState}
              selectedTargetId={selectedTargetId}
              selectedRank={selectedRank}
              selectedSuit={selectedSuit}
              submittingGuess={submittingGuess}
              selectedCapsaKeys={selectedCapsaKeys}
              capsaSortMode={capsaSortMode}
              submittingCapsa={submittingCapsa}
              compactLandscape={compact}
              onSelectTarget={setRawTargetId}
              onSelectRank={handleSelectRank}
              onSelectSuit={setRawSuit}
              onSubmitHompimpaChoice={submitHompimpaChoice}
              onSubmitGuess={handleSubmitGuess}
              onToggleCapsaCard={handleToggleCapsaCard}
              onClearCapsaSelection={handleClearCapsaSelection}
              onChangeCapsaSortMode={setCapsaSortMode}
              onPlayCapsa={handlePlayCapsa}
              onPassCapsa={handlePassCapsa}
              onDiscardCapsaThrees={handleDiscardCapsaThrees}
            />
          </div>

          {/* Desktop Sidebar */}
          {!compact && (
            <aside className="hidden min-w-0 lg:col-span-3 lg:block">
              <ScoreboardAndLog
                state={gameState}
                onSendChat={sendChat}
                onKickOfflinePlayer={kickOfflinePlayer}
              />
            </aside>
          )}
        </main>

        {/* Mobile Drawer for Buku Skor, Catatan Meja & Chat */}
        {mobileSheet && (
          <div
            className={`fixed inset-0 z-40 flex bg-black/60 lg:hidden ${
              compact ? 'items-stretch justify-end' : 'items-end justify-center'
            }`}
            onClick={() => setMobileSheet(null)}
          >
            <div
              className={`custom-scrollbar overflow-y-auto bg-[#193f2e] shadow-2xl ${
                compact
                  ? 'h-full w-[350px] max-w-[84%] border-l-2 border-[#b89352] p-3'
                  : 'max-h-[82dvh] w-full rounded-t-2xl border-t-2 border-[#b89352] px-3 pt-3 pb-5'
              }`}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={() => setMobileSheet('score')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                      mobileSheet === 'score'
                        ? 'bg-[#f7f1e3] text-[#1f1a14]'
                        : 'bg-[#123123] text-[#cde0d4]'
                    }`}
                  >
                    <Trophy className="h-3.5 w-3.5 text-[#a67317]" />
                    <span>Skor</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileSheet('log')}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                      mobileSheet === 'log'
                        ? 'bg-[#f7f1e3] text-[#1f1a14]'
                        : 'bg-[#123123] text-[#cde0d4]'
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5 text-[#1f533b]" />
                    <span>Log</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSheet('chat');
                      setSeenMobileChats(totalChats);
                    }}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-extrabold transition ${
                      mobileSheet === 'chat'
                        ? 'bg-[#f7f1e3] text-[#1f1a14]'
                        : 'bg-[#123123] text-[#cde0d4]'
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[#a67317]" />
                    <span>Chat</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSheet(null)}
                  className="rounded-lg border border-[#3e7357] bg-[#133324] p-1.5 text-[#f4ecda]"
                  aria-label="Tutup panel"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <ScoreboardAndLog
                state={gameState}
                onSendChat={sendChat}
                onKickOfflinePlayer={kickOfflinePlayer}
                section={mobileSheet}
              />
            </div>
          </div>
        )}

        {gameState.activeEvent && (
          <MysteryEventModal
            state={gameState}
            compactLandscape={compact}
            onSubmit={submitEventAnswer}
          />
        )}
      </div>
    );
  }

  return (
    <MobileLandscapeStage viewport={viewport}>{content}</MobileLandscapeStage>
  );
}
