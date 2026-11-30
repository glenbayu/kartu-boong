import { useState, type CSSProperties } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  Hand,
  Play,
  RotateCcw,
  Scissors,
  Send,
  Shield,
  Sparkles,
  Trophy,
  User,
  X,
} from 'lucide-react';
import {
  formatCardLabel,
  HOMPIMPA_LABELS,
  RANK_META,
  RANKS,
  SUIT_CHOICE_LABELS,
  SUIT_META,
  SUITS,
} from '@shared/constants';
import type {
  Card,
  HompimpaChoice,
  Rank,
  Suit,
  SuitChoice,
} from '@shared/types';
import { CardBackStack, FanPlayingCard } from './PlayingCard';

interface TutorialModeProps {
  compactLandscape?: boolean;
  onExit: () => void;
  onStartVsBot: () => void;
}

type TutorialStep =
  | 'intro'
  | 'hompimpa'
  | 'suit'
  | 'guess_hit'
  | 'guess_quartet'
  | 'guess_miss'
  | 'complete';

const STEP_ORDER: readonly TutorialStep[] = [
  'intro',
  'hompimpa',
  'suit',
  'guess_hit',
  'guess_quartet',
  'guess_miss',
  'complete',
];

const INITIAL_HAND: Card[] = [
  { rank: 'A', suit: 'spades' },
  { rank: 'A', suit: 'clubs' },
  { rank: 'A', suit: 'hearts' },
  { rank: '7', suit: 'spades' },
  { rank: '7', suit: 'diamonds' },
  { rank: 'K', suit: 'clubs' },
  { rank: 'K', suit: 'hearts' },
];

interface TutorialOpponent {
  id: 'dika' | 'sari' | 'raka';
  name: string;
  seat: number;
  cards: number;
  score: number;
  side: 'left' | 'top' | 'right';
  coord: { x: number; y: number };
}

const INITIAL_OPPONENTS: TutorialOpponent[] = [
  { id: 'dika', name: 'Bot Dika', seat: 2, cards: 6, score: 0, side: 'left', coord: { x: 12, y: 46 } },
  { id: 'sari', name: 'Bot Sari', seat: 3, cards: 6, score: 0, side: 'top', coord: { x: 50, y: 12 } },
  { id: 'raka', name: 'Bot Raka', seat: 4, cards: 5, score: 0, side: 'right', coord: { x: 88, y: 46 } },
];

const SUIT_WIN_COUNTER: Record<SuitChoice, SuitChoice> = {
  batu: 'gunting',
  gunting: 'kertas',
  kertas: 'batu',
};

export function TutorialMode({
  compactLandscape = false,
  onExit,
  onStartVsBot,
}: TutorialModeProps) {
  const [step, setStep] = useState<TutorialStep>('intro');
  const [hand, setHand] = useState<Card[]>(INITIAL_HAND);
  const [opponents, setOpponents] = useState<TutorialOpponent[]>(INITIAL_OPPONENTS);
  const [myScore, setMyScore] = useState(0);
  const [myCompleted, setMyCompleted] = useState<Rank[]>([]);
  const [cardsHidden, setCardsHidden] = useState(false);

  // Interactive tutorial form state
  const [targetId, setTargetId] = useState<'dika' | 'sari' | 'raka' | null>(null);
  const [selectedRank, setSelectedRank] = useState<Rank | null>(null);
  const [selectedSuit, setSelectedSuit] = useState<Suit | null>(null);
  const [hintFeedback, setHintFeedback] = useState<string | null>(null);

  // Step feedback banners & animations
  const [hompimpaResult, setHompimpaResult] = useState<string | null>(null);
  const [suitResult, setSuitResult] = useState<string | null>(null);
  const [stepDone, setStepDone] = useState(false);
  const [visualGuess, setVisualGuess] = useState<{
    id: string;
    targetName: string;
    rank: Rank;
    suit: Suit;
    hit: boolean;
    quartet?: Rank;
  } | null>(null);
  const [flyingCard, setFlyingCard] = useState<{
    id: string;
    rank: Rank;
    suit: Suit;
    from: { x: number; y: number };
    to: { x: number; y: number };
  } | null>(null);
  const [quartetPop, setQuartetPop] = useState<Rank | null>(null);

  const stepIndex = STEP_ORDER.indexOf(step);

  const resetTutorial = () => {
    setStep('intro');
    setHand(INITIAL_HAND);
    setOpponents(INITIAL_OPPONENTS);
    setMyScore(0);
    setMyCompleted([]);
    setCardsHidden(false);
    setTargetId(null);
    setSelectedRank(null);
    setSelectedSuit(null);
    setHintFeedback(null);
    setHompimpaResult(null);
    setSuitResult(null);
    setStepDone(false);
    setVisualGuess(null);
    setFlyingCard(null);
    setQuartetPop(null);
  };

  const goToStep = (next: TutorialStep) => {
    setStep(next);
    setStepDone(false);
    setHintFeedback(null);
    setTargetId(null);
    setSelectedRank(null);
    setSelectedSuit(null);
    setVisualGuess(null);
  };

  const handleHompimpaPick = (choice: HompimpaChoice) => {
    if (stepDone) return;
    const opposite: HompimpaChoice = choice === 'putih' ? 'hitam' : 'putih';
    setHompimpaResult(
      `Kamu, Bot Dika, & Bot Sari memilih ${HOMPIMPA_LABELS[choice]} (3) vs Bot Raka ${HOMPIMPA_LABELS[opposite]} (1). Minoritas (Bot Raka) gugur! Setelah 1 ronde lagi tersisa 2 pemain → lanjut Suit!`
    );
    setStepDone(true);
  };

  const handleSuitPick = (choice: SuitChoice) => {
    if (stepDone) return;
    const botChoice = SUIT_WIN_COUNTER[choice];
    setSuitResult(
      `Kamu (${SUIT_CHOICE_LABELS[choice]}) mengalahkan Bot Dika (${SUIT_CHOICE_LABELS[botChoice]})! Kamu menjadi pemain pertama yang menebak.`
    );
    setStepDone(true);
  };

  const handleSelectRank = (rank: Rank) => {
    setSelectedRank(rank);
    setHintFeedback(null);
    const missing = SUITS.filter(
      (s) => !hand.some((c) => c.rank === rank && c.suit === s)
    );
    setSelectedSuit(missing.length === 1 ? missing[0] : null);
  };

  const handleSubmitTutorialGuess = () => {
    if (!targetId || !selectedRank || !selectedSuit) return;

    if (step === 'guess_hit') {
      if (targetId !== 'dika' || selectedRank !== '7' || selectedSuit !== 'hearts') {
        setHintFeedback(
          'Ikuti panduan dulu ya: pilih target Bot Dika, angka 7, simbol Hati ♥.'
        );
        return;
      }
      setHintFeedback(null);
      const from = opponents.find((o) => o.id === 'dika')!.coord;
      setFlyingCard({
        id: `hit-${Date.now()}`,
        rank: '7',
        suit: 'hearts',
        from,
        to: { x: 50, y: 88 },
      });
      setTimeout(() => setFlyingCard(null), 1150);

      setHand((prev) => {
        const next = [...prev, { rank: '7' as Rank, suit: 'hearts' as Suit }];
        return next.sort((a, b) => RANK_META[a.rank].order - RANK_META[b.rank].order);
      });
      setOpponents((prev) =>
        prev.map((o) => (o.id === 'dika' ? { ...o, cards: o.cards - 1 } : o))
      );
      setVisualGuess({
        id: `vg-${Date.now()}`,
        targetName: 'Bot Dika',
        rank: '7',
        suit: 'hearts',
        hit: true,
      });
      setStepDone(true);
      return;
    }

    if (step === 'guess_quartet') {
      if (targetId !== 'sari' || selectedRank !== 'A' || selectedSuit !== 'diamonds') {
        setHintFeedback(
          'Untuk melengkapi kwartet As, pilih target Bot Sari, angka A, simbol Wajik ♦.'
        );
        return;
      }
      setHintFeedback(null);
      const from = opponents.find((o) => o.id === 'sari')!.coord;
      setFlyingCard({
        id: `q-${Date.now()}`,
        rank: 'A',
        suit: 'diamonds',
        from,
        to: { x: 50, y: 88 },
      });
      setTimeout(() => setFlyingCard(null), 1150);
      setTimeout(() => {
        setQuartetPop('A');
        setTimeout(() => setQuartetPop(null), 2000);
      }, 600);

      setHand((prev) => prev.filter((c) => c.rank !== 'A'));
      setOpponents((prev) =>
        prev.map((o) => (o.id === 'sari' ? { ...o, cards: o.cards - 1 } : o))
      );
      setMyScore((s) => s + 1);
      setMyCompleted(['A']);
      setVisualGuess({
        id: `vg-${Date.now()}`,
        targetName: 'Bot Sari',
        rank: 'A',
        suit: 'diamonds',
        hit: true,
        quartet: 'A',
      });
      setStepDone(true);
      return;
    }

    if (step === 'guess_miss') {
      if (targetId !== 'raka' || selectedRank !== 'K' || selectedSuit !== 'spades') {
        setHintFeedback(
          'Coba tebak meleset dulu: pilih target Bot Raka, angka K, simbol Waru ♠.'
        );
        return;
      }
      setHintFeedback(null);
      setVisualGuess({
        id: `vg-${Date.now()}`,
        targetName: 'Bot Raka',
        rank: 'K',
        suit: 'spades',
        hit: false,
      });
      setStepDone(true);
    }
  };

  const ownedRanks = RANKS.filter((r) => hand.some((c) => c.rank === r));
  const missingSuits = selectedRank
    ? SUITS.filter((s) => !hand.some((c) => c.rank === selectedRank && c.suit === s))
    : [];
  const isGuessStep =
    step === 'guess_hit' || step === 'guess_quartet' || step === 'guess_miss';
  const expectedTargetId: 'dika' | 'sari' | 'raka' | null =
    step === 'guess_hit'
      ? 'dika'
      : step === 'guess_quartet'
        ? 'sari'
        : step === 'guess_miss'
          ? 'raka'
          : null;

  const coachCopy: Record<
    TutorialStep,
    { badge: string; title: string; body: string }
  > = {
    intro: {
      badge: 'Langkah 1/6 • Dasar Permainan',
      title: 'Selamat Datang di Meja Kartu Boong!',
      body: 'Semua 52 kartu remi (tanpa Joker) dibagi habis ke 3–7 pemain. Tugasmu mengumpulkan 4 simbol lengkap (Waru ♠, Keriting ♣, Hati ♥, Wajik ♦) untuk 1 angka = 1 Kwartet (+1 poin). Pemenang adalah poin terbanyak saat 13 set selesai!',
    },
    hompimpa: {
      badge: 'Langkah 2/6 • Hompimpa',
      title: 'Menentukan Pemain Pertama dengan Hompimpa',
      body: 'Setelah kartu dibagi, semua pemain memilih Putih atau Hitam. Kelompok minoritas tereliminasi hingga tersisa 2 pemain. Coba pilih salah satu tombol di bawah!',
    },
    suit: {
      badge: 'Langkah 3/6 • Babak Final Suit',
      title: 'Tersisa 2 Pemain → Lanjut Suit!',
      body: 'Saat tinggal 2 peserta (Kamu vs Bot Dika), pemenangnya ditentukan lewat Suit (Batu kalahkan Gunting, Gunting kalahkan Kertas, Kertas kalahkan Batu). Pilih jagoanmu!',
    },
    guess_hit: {
      badge: 'Langkah 4/6 • Tebakan Benar & Streak',
      title: 'Coba Tebak Kartu Lawan!',
      body: 'Kamu hanya boleh menebak angka yang ada di tanganmu, dan simbol yang BELUM kamu pegang. Coba tebak ke Bot Dika → angka 7 → simbol Hati ♥!',
    },
    guess_quartet: {
      badge: 'Langkah 5/6 • Cetak Kwartet (+1 Poin)',
      title: 'Lengkapi 4 Simbol Angka As!',
      body: 'Karena tebakanmu benar, kamu berhak menebak lagi (Streak)! Kamu sudah punya 3 kartu As (♠ ♣ ♥) — kurang Wajik ♦. Coba klik Bot Sari, lalu klik kartu As di tanganmu untuk menebak As Wajik ♦!',
    },
    guess_miss: {
      badge: 'Langkah 6/6 • Tebakan Salah & Anti-Intip',
      title: 'Bagaimana Jika Tebakan Meleset?',
      body: 'Coba tebak Bot Raka → angka K → simbol Waru ♠ (yang tidak ia pegang). Jika salah, giliran pindah searah jarum jam (pemain berkartu 0 otomatis dilewati). Kamu juga bisa coba tombol Tutup Kartu di bawah saat main LAN!',
    },
    complete: {
      badge: 'Tutorial Selesai!',
      title: 'Kamu Sudah Siap Main Kartu Boong!',
      body: 'Semua aturan inti sudah dikuasai. Sekarang kamu bisa langsung menjajal mode Main vs AI Bot (dengan 5 pilihan level: Dongo sampai Pinter Banget) atau buat Room LAN bersama teman!',
    },
  };

  const currentCoach = coachCopy[step];

  return (
    <div className="flex min-h-[100dvh] flex-col overflow-x-hidden pb-4">
      {/* Wooden Top Rail */}
      <header className="wood-rail sticky top-0 z-30 border-b-2 border-[#b89352]/70 px-3 py-2 shadow-md sm:px-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-[#dfc382]" />
            <span className="font-display text-base font-extrabold text-[#faf5ea] sm:text-lg">
              Mode Tutorial — Kartu Boong
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Step Progress Dots */}
            <div className="hidden items-center gap-1 sm:flex">
              {STEP_ORDER.map((s, idx) => (
                <span
                  key={s}
                  className={`h-2 rounded-full transition-all ${
                    idx === stepIndex
                      ? 'w-5 bg-[#dfc382]'
                      : idx < stepIndex
                        ? 'w-2 bg-[#47a774]'
                        : 'w-2 bg-[#6e4c30]'
                  }`}
                />
              ))}
            </div>

            <button
              type="button"
              onClick={resetTutorial}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2.5 py-1 text-xs font-bold text-[#f3d99d] transition hover:border-[#c89635]"
              title="Ulangi tutorial dari awal"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ulangi</span>
            </button>

            <button
              type="button"
              onClick={onExit}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#7c5636] bg-[#2a170c] px-2.5 py-1 text-xs font-bold text-[#f0e3cb] transition hover:border-[#b52b27] hover:bg-[#4a1816]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Kembali</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Tutorial Table */}
      <main className="mx-auto mt-3 w-full max-w-5xl flex-1 px-2 sm:mt-4 sm:px-4">
        <div className="card-table-frame rounded-[22px] p-2 sm:rounded-[34px] sm:p-3">
          <div className="card-table-cloth relative flex flex-col gap-3 overflow-hidden rounded-[16px] px-3 py-3 sm:rounded-[26px] sm:px-5 sm:py-4">
            <div className="pointer-events-none absolute inset-2.5 rounded-[12px] border border-[#d6b368]/20 sm:rounded-[22px]" />

            {/* Flying Card Transfer Overlay */}
            {flyingCard && (
              <div className="pointer-events-none absolute inset-0 z-40 overflow-hidden">
                <div
                  key={flyingCard.id}
                  style={
                    {
                      '--from-x': `${flyingCard.from.x}%`,
                      '--from-y': `${flyingCard.from.y}%`,
                      '--to-x': `${flyingCard.to.x}%`,
                      '--to-y': `${flyingCard.to.y}%`,
                    } as CSSProperties
                  }
                  className={`animate-transfer-fly absolute flex h-24 w-16 flex-col justify-between rounded-xl border-2 border-[#c89635] bg-[#fffdf7] p-1.5 shadow-2xl ${
                    SUIT_META[flyingCard.suit].color === 'red'
                      ? 'text-[#b91c1c]'
                      : 'text-[#1c1917]'
                  }`}
                >
                  <span className="font-display text-xs font-extrabold">
                    {flyingCard.rank} {SUIT_META[flyingCard.suit].symbol}
                  </span>
                  <span className="text-center text-2xl leading-none">
                    {SUIT_META[flyingCard.suit].symbol}
                  </span>
                  <span className="font-display rotate-180 self-end text-xs font-extrabold">
                    {flyingCard.rank}
                  </span>
                </div>
              </div>
            )}

            {/* Quartet Celebration Pop */}
            {quartetPop && (
              <div className="animate-quartet-pop pointer-events-none absolute top-[44%] left-1/2 z-40 rounded-2xl border-2 border-[#c89635] bg-[#faf4e4] px-5 py-3 text-center shadow-2xl">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#8a6219]">
                  <Sparkles className="h-3.5 w-3.5 text-[#c89635]" />
                  <span>Kwartet Lengkap!</span>
                  <Sparkles className="h-3.5 w-3.5 text-[#c89635]" />
                </div>
                <p className="font-display mt-0.5 text-xl font-extrabold text-[#1f1a14]">
                  Angka {quartetPop} • +1 Poin
                </p>
              </div>
            )}

            {/* Top Opponents Row */}
            <div className="relative z-10 grid grid-cols-3 gap-2 sm:mx-auto sm:w-full sm:max-w-xl sm:gap-3">
              {opponents.map((opp) => {
                const isSelectable = isGuessStep && !stepDone;
                const isSelected = isSelectable && targetId === opp.id;
                const isSuggested = isSelectable && expectedTargetId === opp.id && !targetId;
                const isTurnAfterMiss = step === 'guess_miss' && stepDone && opp.id === 'dika';

                return (
                  <button
                    key={opp.id}
                    type="button"
                    disabled={!isSelectable}
                    onClick={() => {
                      if (isSelectable) {
                        setTargetId(opp.id);
                        setHintFeedback(null);
                      }
                    }}
                    className={`relative flex flex-col justify-between rounded-xl border-2 px-2.5 py-2 text-left transition ${
                      isSelected
                        ? 'border-[#b52b27] bg-[#fff7eb] shadow-[0_3px_0_#8e1f1c]'
                        : isTurnAfterMiss
                          ? 'border-[#d6a23e] bg-[#fcf5e3] shadow-[0_3px_0_#8f681d]'
                          : isSuggested
                            ? 'cursor-pointer border-[#e8c673] bg-[#fffdf4] ring-2 ring-[#e8c673]/60'
                            : isSelectable
                              ? 'cursor-pointer border-[#cbbba0] bg-[#f7f1e3] hover:border-[#d6a23e]'
                              : 'cursor-default border-[#c4b498]/85 bg-[#f2ead8]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex min-w-0 items-center gap-1">
                        <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-[#e3d7be] text-[9px] font-extrabold text-[#534634]">
                          {opp.seat}
                        </span>
                        <Bot className="hidden h-3.5 w-3.5 shrink-0 text-[#6e5f48] sm:inline" />
                        <span className="truncate text-[11px] font-extrabold text-[#1f1a14] sm:text-xs">
                          {opp.name}
                        </span>
                      </div>
                      <span className="rounded bg-[#f4e8ca] px-1 text-[9px] font-extrabold text-[#6b4709]">
                        ★{opp.score}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between border-t border-[#e0d4bc] pt-1.5">
                      <div className="flex items-center gap-1.5">
                        <CardBackStack count={opp.cards} />
                        <span className="font-display text-xs font-extrabold text-[#1f1a14]">
                          {opp.cards}
                        </span>
                      </div>
                      {isSelected && (
                        <span className="rounded bg-[#b52b27] px-1 py-0.5 text-[9px] font-extrabold uppercase text-white">
                          Target
                        </span>
                      )}
                      {isTurnAfterMiss && (
                        <span className="rounded bg-[#f6e3b4] px-1 py-0.5 text-[9px] font-extrabold uppercase text-[#6b4608]">
                          Giliran
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Center Interactive Coach & Action Card */}
            <div className="relative z-20 mx-auto w-full max-w-2xl">
              <div className="paper-sheet rounded-2xl border-2 border-[#c89635] p-3.5 sm:p-5">
                <span className="inline-block rounded border border-[#c89635]/60 bg-[#f6e5bc] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6e4909]">
                  {currentCoach.badge}
                </span>
                <h1 className="font-display mt-1.5 text-lg font-extrabold text-[#1f1a14] sm:text-xl">
                  {currentCoach.title}
                </h1>
                <p className="mt-1 text-xs leading-relaxed text-[#574b3a] sm:text-sm">
                  {currentCoach.body}
                </p>

                {/* Step-specific interactive content */}
                {step === 'intro' && (
                  <div className="mt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => goToStep('hompimpa')}
                      className="btn-crimson inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold"
                    >
                      <span>Lanjut ke Hompimpa</span>
                      <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {step === 'hompimpa' && (
                  <div className="mt-3.5">
                    {!stepDone ? (
                      <div className="grid grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => handleHompimpaPick('putih')}
                          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-[#c4b498] bg-[#fffdf7] py-3.5 text-[#1f1a14] shadow-[0_3px_0_#bdb096] transition hover:bg-white active:translate-y-0.5"
                        >
                          <Hand className="h-5 w-5" />
                          <span className="font-display text-base font-extrabold">Putih</span>
                          <span className="text-[11px] opacity-75">Telapak Tangan</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleHompimpaPick('hitam')}
                          className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border-2 border-[#14110e] bg-[#29231e] py-3.5 text-[#faf5ea] shadow-[0_3px_0_#120f0c] transition hover:bg-[#362e27] active:translate-y-0.5"
                        >
                          <Hand className="h-5 w-5" />
                          <span className="font-display text-base font-extrabold">Hitam</span>
                          <span className="text-[11px] opacity-75">Punggung Tangan</span>
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#1f533b]/35 bg-[#e6f3eb] p-3">
                        <p className="text-xs font-semibold text-[#174630] sm:text-sm">
                          {hompimpaResult}
                        </p>
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => goToStep('suit')}
                            className="btn-forest inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold sm:text-sm"
                          >
                            <span>Lanjut ke Babak Suit</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {step === 'suit' && (
                  <div className="mt-3.5">
                    {!stepDone ? (
                      <div className="grid grid-cols-3 gap-2.5">
                        {(
                          [
                            { id: 'batu', label: 'Batu', icon: Shield },
                            { id: 'gunting', label: 'Gunting', icon: Scissors },
                            { id: 'kertas', label: 'Kertas', icon: FileText },
                          ] as const
                        ).map((opt) => {
                          const Icon = opt.icon;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSuitPick(opt.id)}
                              className="btn-paper flex cursor-pointer flex-col items-center justify-center gap-1 rounded-xl py-3.5"
                            >
                              <Icon className="h-5 w-5 text-[#b52b27]" />
                              <span className="font-display text-sm font-extrabold text-[#1f1a14]">
                                {opt.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#1f533b]/35 bg-[#e6f3eb] p-3">
                        <p className="text-xs font-semibold text-[#174630] sm:text-sm">
                          {suitResult}
                        </p>
                        <div className="mt-3 flex justify-end">
                          <button
                            type="button"
                            onClick={() => goToStep('guess_hit')}
                            className="btn-crimson inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold sm:text-sm"
                          >
                            <span>Mulai Latihan Menebak</span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {isGuessStep && (
                  <div className="mt-3 flex flex-col gap-2.5">
                    {/* Visual Guess Display after action */}
                    {visualGuess && (
                      <div
                        key={visualGuess.id}
                        className={`flex flex-wrap items-center justify-center gap-3 rounded-xl border px-3.5 py-2.5 ${
                          visualGuess.hit
                            ? 'border-[#3d8b65]/60 bg-[#143c29] text-[#f4ecda]'
                            : 'border-[#c45550]/60 bg-[#2e1717] text-[#f7e7e5]'
                        }`}
                      >
                        <span className="rounded bg-[#102c1f] px-2.5 py-1 text-xs font-extrabold">
                          Kamu
                        </span>
                        <ArrowRight className="h-4 w-4" />
                        <span className="rounded bg-[#102c1f] px-2.5 py-1 text-xs font-extrabold">
                          {visualGuess.targetName}
                        </span>
                        <div
                          className={`relative ${
                            visualGuess.hit
                              ? 'animate-guess-card-hit'
                              : 'animate-guess-card-miss'
                          }`}
                        >
                          <div
                            className={`flex h-16 w-12 flex-col justify-between rounded-lg border-2 bg-[#fffdf7] p-1 shadow-md ${
                              SUIT_META[visualGuess.suit].color === 'red'
                                ? 'text-[#b91c1c]'
                                : 'text-[#1c1917]'
                            } ${visualGuess.hit ? 'border-[#d6a23e]' : 'border-[#b52b27]'}`}
                          >
                            <span className="font-display text-[10px] font-extrabold leading-none">
                              {visualGuess.rank}
                            </span>
                            <span className="text-center text-xl leading-none">
                              {SUIT_META[visualGuess.suit].symbol}
                            </span>
                            <span className="font-display rotate-180 self-end text-[10px] font-extrabold leading-none">
                              {visualGuess.rank}
                            </span>
                          </div>
                          <span
                            className={`absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#fffdf7] text-white ${
                              visualGuess.hit ? 'bg-[#1f6b47]' : 'bg-[#b52b27]'
                            }`}
                          >
                            {visualGuess.hit ? (
                              <Check className="h-3 w-3 stroke-[3]" />
                            ) : (
                              <X className="h-3 w-3 stroke-[3]" />
                            )}
                          </span>
                        </div>
                        {visualGuess.quartet && (
                          <span className="rounded-lg bg-[#f6e3b4] px-2.5 py-1 text-xs font-extrabold text-[#5c3a06]">
                            Kwartet {visualGuess.quartet} +1
                          </span>
                        )}
                      </div>
                    )}

                    {!stepDone ? (
                      <>
                        {/* Compact Target + Rank + Suit Form */}
                        <div className="paper-inset rounded-xl border border-[#d6c8ad] px-2.5 py-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] font-extrabold uppercase text-[#6a5c47]">
                              1. Target:
                            </span>
                            {opponents.map((opp) => (
                              <button
                                key={opp.id}
                                type="button"
                                onClick={() => {
                                  setTargetId(opp.id);
                                  setHintFeedback(null);
                                }}
                                className={`cursor-pointer rounded-md border px-2 py-0.5 text-xs font-bold transition ${
                                  targetId === opp.id
                                    ? 'border-[#8e1f1c] bg-[#b52b27] text-white'
                                    : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218] hover:border-[#1f533b]'
                                }`}
                              >
                                {opp.name} ({opp.cards})
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="paper-inset rounded-xl border border-[#d6c8ad] px-2.5 py-2">
                            <p className="mb-1 text-[10px] font-extrabold uppercase text-[#6a5c47]">
                              2. Angka di Tanganmu
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {ownedRanks.map((rank) => (
                                <button
                                  key={rank}
                                  type="button"
                                  onClick={() => handleSelectRank(rank)}
                                  className={`min-w-7 cursor-pointer rounded-md border px-2 py-0.5 font-display text-xs font-extrabold transition ${
                                    selectedRank === rank
                                      ? 'border-[#103121] bg-[#1f533b] text-[#faf5ea]'
                                      : 'border-[#cbbba0] bg-[#fffdf7] text-[#1f1a14] hover:border-[#1f533b]'
                                  }`}
                                >
                                  {rank}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="paper-inset rounded-xl border border-[#d6c8ad] px-2.5 py-2">
                            <p className="mb-1 text-[10px] font-extrabold uppercase text-[#6a5c47]">
                              3. Simbol yang Dicari
                            </p>
                            {!selectedRank ? (
                              <p className="text-xs text-[#7c6f5b]">
                                Pilih angka atau klik kartu di tanganmu.
                              </p>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {missingSuits.map((suit) => {
                                  const meta = SUIT_META[suit];
                                  return (
                                    <button
                                      key={suit}
                                      type="button"
                                      onClick={() => {
                                        setSelectedSuit(suit);
                                        setHintFeedback(null);
                                      }}
                                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-bold transition ${
                                        selectedSuit === suit
                                          ? 'border-[#b52b27] bg-[#fff7eb] text-[#1f1a14] ring-2 ring-[#b52b27]/40'
                                          : 'border-[#cbbba0] bg-[#fffdf7] text-[#2b2218]'
                                      }`}
                                    >
                                      <span
                                        className={
                                          meta.color === 'red'
                                            ? 'text-[#b91c1c]'
                                            : 'text-[#1c1917]'
                                        }
                                      >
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

                        {hintFeedback && (
                          <p className="rounded-lg border border-[#c89635]/60 bg-[#fbf1d6] px-3 py-1.5 text-xs font-bold text-[#6b4608]">
                            {hintFeedback}
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="text-xs text-[#5c503f]">
                            {targetId && selectedRank && selectedSuit ? (
                              <>
                                Tebak ke{' '}
                                <strong className="text-[#b52b27]">
                                  {opponents.find((o) => o.id === targetId)?.name}
                                </strong>
                                :{' '}
                                <strong>{formatCardLabel(selectedRank, selectedSuit)}</strong>
                              </>
                            ) : (
                              'Pilih target, angka, dan simbol sesuai panduan.'
                            )}
                          </span>
                          <button
                            type="button"
                            disabled={!targetId || !selectedRank || !selectedSuit}
                            onClick={handleSubmitTutorialGuess}
                            className="btn-crimson inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>Tebak Kartu</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="rounded-xl border border-[#1f533b]/35 bg-[#e6f3eb] p-3">
                        <p className="text-xs font-semibold text-[#174630] sm:text-sm">
                          {step === 'guess_hit'
                            ? 'Mantap! Tebakan benar membuat 7 Hati ♥ pindah ke tanganmu dan giliranmu tetap berlanjut (Streak)!'
                            : step === 'guess_quartet'
                              ? 'Keren! Keempat kartu As langsung turun jadi 1 Kwartet (+1 poin) dan skor kamu naik jadi 1!'
                              : 'Tepat! Karena Bot Raka tidak punya King Waru ♠, giliran berpindah searah jarum jam ke Bot Dika (pemain berkartu 0 otomatis dilewati).'}
                        </p>
                        <div className="mt-2.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              goToStep(
                                step === 'guess_hit'
                                  ? 'guess_quartet'
                                  : step === 'guess_quartet'
                                    ? 'guess_miss'
                                    : 'complete'
                              )
                            }
                            className="btn-forest inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold sm:text-sm"
                          >
                            <span>
                              {step === 'guess_miss' ? 'Lihat Ringkasan' : 'Langkah Berikutnya'}
                            </span>
                            <ArrowRight className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {step === 'complete' && (
                  <div className="mt-3.5">
                    <div className="grid gap-1.5 rounded-xl border border-[#d6c8ad] bg-[#fffdf7] p-3 text-xs text-[#3f3527] sm:grid-cols-2">
                      {[
                        '52 kartu remi standar dibagi rata (3–7 pemain)',
                        'Hompimpa eliminasi minoritas → Suit saat sisa 2 orang',
                        'Tebak angka di tangan + simbol yang belum dimiliki',
                        'Benar = kartu pindah + lanjut menebak (Streak)',
                        '4 simbol lengkap = 1 Kwartet (+1 poin otomatis)',
                        'Salah = pindah searah jarum jam; 0 kartu dilewati',
                      ].map((item) => (
                        <div key={item} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1f533b]" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={onExit}
                        className="btn-paper inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-bold sm:text-sm"
                      >
                        <span>Kembali ke Beranda</span>
                      </button>
                      <button
                        type="button"
                        onClick={onStartVsBot}
                        className="btn-crimson inline-flex cursor-pointer items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-extrabold sm:text-sm"
                      >
                        <Play className="h-4 w-4 fill-current" />
                        <span>Langsung Main vs AI Bot</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom POV Player Hand */}
            <div className="relative z-10 border-t border-[#d6b368]/20 pt-2.5">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#3a6b51] bg-[#133324]/85 px-2.5 py-1 text-xs font-extrabold text-[#f4ecda]">
                    <User className="h-3.5 w-3.5" />
                    <span>Kursi #1 • Kamu</span>
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg border border-[#c89635]/50 bg-[#271a0a]/75 px-2.5 py-1 text-xs font-extrabold text-[#f3d488]">
                    <Trophy className="h-3.5 w-3.5 text-[#d6a23e]" />
                    <span>{myScore} poin</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setCardsHidden((v) => !v)}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-extrabold transition ${
                      cardsHidden
                        ? 'border-[#e8c673] bg-[#c89635] text-[#211608]'
                        : 'border-[#4a7d63] bg-[#163b2a] text-[#e8dfc8] hover:border-[#c89635]'
                    }`}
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
                </div>

                {myCompleted.length > 0 && (
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] font-semibold text-[#c5d9cb]">
                      Kwartet:
                    </span>
                    {myCompleted.map((r) => (
                      <span
                        key={r}
                        className="rounded border border-[#c89635]/60 bg-[#f6e3b4] px-1.5 py-0.5 font-display text-[10px] font-extrabold text-[#4b3105]"
                      >
                        {r}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Tutorial POV Fan */}
              <div className="custom-scrollbar touch-pan-x overflow-x-auto pt-5 pb-2 md:overflow-x-visible">
                <div className="mx-auto flex w-fit items-end justify-center px-3">
                  {hand.map((card, index) => {
                    const prev = index > 0 ? hand[index - 1] : null;
                    const samePrev = prev?.rank === card.rank;
                    const isSelectedRank =
                      !cardsHidden && isGuessStep && selectedRank === card.rank;
                    const total = hand.length;
                    const t = total <= 1 ? 0 : (index / (total - 1)) * 2 - 1;
                    const angle = isSelectedRank ? 0 : t * 8;
                    const arcDrop = isSelectedRank ? 0 : Math.round(t * t * 9);

                    return (
                      <div
                        key={`${card.rank}-${card.suit}`}
                        className={`relative transition-all duration-200 hover:!z-50 ${
                          index === 0 ? '' : samePrev ? '-ml-7 sm:-ml-8' : '-ml-3 sm:-ml-4'
                        }`}
                        style={{
                          zIndex: isSelectedRank ? 25 + index : index + 1,
                          transform: `translateY(${arcDrop}px) rotate(${angle.toFixed(2)}deg)`,
                          transformOrigin: 'bottom center',
                        }}
                      >
                        <FanPlayingCard
                          rank={card.rank}
                          suit={card.suit}
                          selected={isSelectedRank}
                          hidden={cardsHidden}
                          compactLandscape={compactLandscape}
                          onClick={() => {
                            if (cardsHidden) {
                              setCardsHidden(false);
                              return;
                            }
                            if (isGuessStep && !stepDone) {
                              handleSelectRank(card.rank);
                            }
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
