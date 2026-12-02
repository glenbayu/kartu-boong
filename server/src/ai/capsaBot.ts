import {
  capsaCardKey,
  enumerateValidCapsaPlays,
  getCapsaComboStrengthScore,
  getCapsaRankValue,
  isFiveCardComboKind,
  sortCapsaHand,
  violatesCapsaNoLastTwoRule,
} from '../../../shared/capsa.js';
import { CAPSA_RANKS, CAPSA_SUITS } from '../../../shared/constants.js';
import type {
  BotActivityStage,
  BotDifficulty,
  CapsaCombo,
  Card,
  ClientGameState,
  Rank,
} from '../../../shared/types.js';

export type CapsaBotConfidence = 'high' | 'medium' | 'low';

export type CapsaBotMovePlan =
  | {
      type: 'play';
      cards: Card[];
      combo: CapsaCombo;
      confidence: CapsaBotConfidence;
    }
  | {
      type: 'pass';
      confidence: CapsaBotConfidence;
    };

interface CapsaBotProfile {
  preserveStructureWeight: number;
  dumpMultiCardBonus: number;
  saveTwoPenalty: number;
  saveBombPenalty: number;
  passThreshold: number; // minimum score needed to bother playing when following
  randomNoise: number;
  impulsivePassRate: number;
  useCardCounting: boolean;
  blockUrgentOpponents: boolean;
  alwaysTakeWinningMove: boolean;
}

const CAPSA_BOT_PROFILES: Record<BotDifficulty, CapsaBotProfile> = {
  dongo: {
    preserveStructureWeight: 0,
    dumpMultiCardBonus: 5,
    saveTwoPenalty: 0,
    saveBombPenalty: 0,
    passThreshold: -999,
    randomNoise: 240,
    impulsivePassRate: 0.22,
    useCardCounting: false,
    blockUrgentOpponents: false,
    alwaysTakeWinningMove: false,
  },
  bego: {
    preserveStructureWeight: 0.2,
    dumpMultiCardBonus: 18,
    saveTwoPenalty: 25,
    saveBombPenalty: 20,
    passThreshold: -60,
    randomNoise: 95,
    impulsivePassRate: 0.08,
    useCardCounting: false,
    blockUrgentOpponents: false,
    alwaysTakeWinningMove: true,
  },
  agak_bego: {
    preserveStructureWeight: 0.65,
    dumpMultiCardBonus: 42,
    saveTwoPenalty: 65,
    saveBombPenalty: 85,
    passThreshold: -18,
    randomNoise: 40,
    impulsivePassRate: 0.02,
    useCardCounting: false,
    blockUrgentOpponents: false,
    alwaysTakeWinningMove: true,
  },
  agak_pinter: {
    preserveStructureWeight: 1.0,
    dumpMultiCardBonus: 65,
    saveTwoPenalty: 95,
    saveBombPenalty: 135,
    passThreshold: -4,
    randomNoise: 14,
    impulsivePassRate: 0,
    useCardCounting: true,
    blockUrgentOpponents: true,
    alwaysTakeWinningMove: true,
  },
  pinter_banget: {
    preserveStructureWeight: 1.35,
    dumpMultiCardBonus: 80,
    saveTwoPenalty: 115,
    saveBombPenalty: 165,
    passThreshold: 4,
    randomNoise: 4,
    impulsivePassRate: 0,
    useCardCounting: true,
    blockUrgentOpponents: true,
    alwaysTakeWinningMove: true,
  },
};

function collectPublicPlayedCardKeys(state: ClientGameState): Set<string> {
  const seen = new Set<string>();
  for (const entry of state.actionLog) {
    if (
      (entry.type === 'capsa_play' ||
        entry.type === 'capsa_bomb' ||
        entry.type === 'capsa_dragon' ||
        entry.type === 'capsa_discard_threes') &&
      entry.cards
    ) {
      for (const card of entry.cards) {
        seen.add(capsaCardKey(card));
      }
    }
  }
  if (state.capsa?.tablePlay) {
    for (const card of state.capsa.tablePlay.combo.cards) {
      seen.add(capsaCardKey(card));
    }
  }
  return seen;
}

/**
 * Menentukan nilai angka tertinggi yang masih mungkin dipegang lawan.
 * Karena simbol tidak diadu, kartu single dengan angka >= nilai ini tidak bisa ditimpa
 * single mana pun (kecuali Single 2 yang masih bisa dipotong Bom 4 kartu).
 */
function findHighestUnseenOpponentRank(
  myHand: readonly Card[],
  playedKeys: ReadonlySet<string>
): number | null {
  const known = new Set<string>(playedKeys);
  for (const card of myHand) known.add(capsaCardKey(card));

  for (let r = CAPSA_RANKS.length - 1; r >= 0; r--) {
    const rank = CAPSA_RANKS[r];
    for (let s = CAPSA_SUITS.length - 1; s >= 0; s--) {
      const suit = CAPSA_SUITS[s];
      if (!known.has(capsaCardKey({ rank, suit }))) {
        return r;
      }
    }
  }
  return null;
}

/**
 * Menilai kualitas struktur kartu yang tersisa setelah sebuah langkah diambil.
 * Semakin tinggi nilainya, semakin rapi dan sedikit jumlah giliran yang tersisa.
 */
function evaluateRemainingHandQuality(
  remaining: readonly Card[],
  highestOpponentRank: number | null
): number {
  if (remaining.length === 0) return 500;

  const rankCounts = new Map<Rank, number>();
  const ranksBySuit = new Map<string, Set<number>>();
  for (const card of remaining) {
    rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
    const rv = getCapsaRankValue(card.rank);
    let set = ranksBySuit.get(card.suit);
    if (!set) {
      set = new Set<number>();
      ranksBySuit.set(card.suit, set);
    }
    set.add(rv);
  }

  let score = 0;
  const nonTwoCount = remaining.filter((c) => c.rank !== '2').length;

  // Bonus untuk kartu pasangan/triple/bom yang utuh & penalti single rendah terisolasi
  for (const [rank, count] of rankCounts.entries()) {
    const rv = getCapsaRankValue(rank);
    if (count === 4) {
      score += 78; // Bom / Four of a Kind utuh sangat bernilai
    } else if (count === 3) {
      score += 38;
    } else if (count === 2) {
      score += 18;
    } else {
      if (rank === '2') {
        score += nonTwoCount <= 1 ? -15 : nonTwoCount === 2 ? 5 : 32; // Hindari menyisakan 2 di akhir
      } else if (rv >= 10) score += 8; // K, A
      else score -= 14 - rv; // kartu kecil terisolasi adalah beban
    }
  }

  // Bonus potensi Seri Satu Simbol (5 angka berurutan non-2 dengan simbol sama)
  for (const suitRanks of ranksBySuit.values()) {
    let run = 0;
    for (let r = 0; r < 12; r++) {
      if (suitRanks.has(r)) {
        run++;
        if (run >= 5) score += 45;
      } else {
        run = 0;
      }
    }
  }

  // Bonus untuk kartu "boss" (tidak ada angka lebih tinggi yang masih tersisa di tangan lawan)
  if (highestOpponentRank !== null) {
    for (const card of remaining) {
      if (getCapsaRankValue(card.rank) >= highestOpponentRank) {
        score += 22;
      }
    }
  }

  return score;
}

function getRemainingHand(hand: readonly Card[], played: readonly Card[]): Card[] {
  const playedKeys = new Set(played.map(capsaCardKey));
  return hand.filter((c) => !playedKeys.has(capsaCardKey(c)));
}

function countTwos(cards: readonly Card[]): number {
  return cards.filter((c) => c.rank === '2').length;
}

export function planCapsaBotMove(
  state: ClientGameState,
  rng: () => number = Math.random,
  difficulty: BotDifficulty = 'agak_bego'
): CapsaBotMovePlan {
  const capsa = state.capsa;
  const hand = sortCapsaHand(state.myHand, 'rank');

  if (!capsa || hand.length === 0) {
    return { type: 'pass', confidence: 'high' };
  }

  const profile = CAPSA_BOT_PROFILES[difficulty];
  const validPlays = enumerateValidCapsaPlays(hand, capsa);

  if (validPlays.length === 0) {
    if (!capsa.tablePlay) {
      // Fallback defensif saat meja kosong (seharusnya tidak pernah terjadi)
      const fallbackCard =
        capsa.mustIncludeCard ??
        hand.find((c) => violatesCapsaNoLastTwoRule(hand, [c]) === null) ??
        hand[0];
      return {
        type: 'play',
        cards: [fallbackCard],
        combo: {
          kind: 'single',
          cards: [fallbackCard],
          label: `Single ${fallbackCard.rank}`,
          primaryRank: fallbackCard.rank,
          primarySuit: fallbackCard.suit,
        },
        confidence: 'low',
      };
    }
    return { type: 'pass', confidence: 'high' };
  }

  // Shortcut: kalau ada langkah yang langsung menghabiskan seluruh tangan, ambil!
  const winningMove = validPlays.find((combo) => combo.cards.length === hand.length);
  if (winningMove && (profile.alwaysTakeWinningMove || rng() < 0.72)) {
    return {
      type: 'play',
      cards: winningMove.cards,
      combo: winningMove,
      confidence: 'high',
    };
  }

  const isLeading = capsa.tablePlay === null;

  // Dongo / Bego kadang impulsif Pass saat tidak memegang kontrol
  if (!isLeading && profile.impulsivePassRate > 0 && rng() < profile.impulsivePassRate) {
    return { type: 'pass', confidence: 'low' };
  }

  const playedKeys = profile.useCardCounting
    ? collectPublicPlayedCardKeys(state)
    : new Set<string>();
  const highestOpponentRank = profile.useCardCounting
    ? findHighestUnseenOpponentRank(hand, playedKeys)
    : null;

  const opponents = state.players.filter(
    (p) => p.id !== state.meId && p.cardCount > 0
  );
  const minOpponentCards =
    opponents.length > 0 ? Math.min(...opponents.map((p) => p.cardCount)) : 13;
  const opponentAlmostOut = profile.blockUrgentOpponents && minOpponentCards <= 2;
  const opponentLastCard = profile.blockUrgentOpponents && minOpponentCards === 1;

  // Cari apakah kita punya kartu boss (single tertinggi tak terkalahkan)
  const baseHandQuality = evaluateRemainingHandQuality(hand, highestOpponentRank);

  let bestCombo = validPlays[0];
  let bestScore = -Infinity;

  // Normalisasi kekuatan kandidat agar skor konsisten antar tipe
  const sortedByStrength = [...validPlays].sort(
    (a, b) => getCapsaComboStrengthScore(a) - getCapsaComboStrengthScore(b)
  );
  const strengthRankMap = new Map<CapsaCombo, number>();
  sortedByStrength.forEach((combo, idx) => strengthRankMap.set(combo, idx));
  const maxRankIdx = Math.max(1, sortedByStrength.length - 1);

  for (const combo of validPlays) {
    const remaining = getRemainingHand(hand, combo.cards);
    const remainingQuality = evaluateRemainingHandQuality(
      remaining,
      highestOpponentRank
    );
    const structureDelta =
      (remainingQuality - baseHandQuality) * profile.preserveStructureWeight;

    const normalizedStrength = (strengthRankMap.get(combo) ?? 0) / maxRankIdx;
    const twosSpent = countTwos(combo.cards);
    let score = structureDelta;

    if (isLeading) {
      // Saat pegang kontrol: dorong buang kombo multi-kartu rendah lebih dulu!
      if (isFiveCardComboKind(combo.kind)) {
        score += profile.dumpMultiCardBonus * 1.45;
      } else if (combo.kind === 'triple') {
        score += profile.dumpMultiCardBonus * 1.05;
      } else if (combo.kind === 'pair') {
        score += profile.dumpMultiCardBonus * 0.7;
      } else {
        score += 10;
      }

      // Lebih suka buang kombo bernilai rendah di awal
      score -= normalizedStrength * (opponentLastCard ? 10 : 52);

      // Jangan buang angka 2 saat buka putaran kecuali sisa non-2 tinggal sedikit (wajib habiskan 2 dulu)
      const nonTwoCountAfter = remaining.filter((c) => c.rank !== '2').length;
      if (twosSpent > 0) {
        if (nonTwoCountAfter <= 2 || hand.filter((c) => c.rank !== '2').length <= 2) {
          score += twosSpent * 75;
        } else if (hand.length > 4) {
          score -= twosSpent * profile.saveTwoPenalty;
        }
      }

      // Jika lawan tinggal 1 kartu, hindari buka single kecil!
      if (opponentLastCard && combo.kind === 'single') {
        const rv = getCapsaRankValue(combo.primaryRank);
        if (rv < 10) {
          score -= 85;
        } else {
          score += 20;
        }
      }

      // Kalau setelah langkah ini tinggal 1 kombo boss / langsung menang di putaran berikutnya
      if (
        profile.useCardCounting &&
        remaining.length === 1 &&
        highestOpponentRank !== null &&
        getCapsaRankValue(remaining[0].rank) >= highestOpponentRank
      ) {
        score += 120;
      }
    } else {
      // Saat menimpa meja: ingin menang dengan pengorbanan sekecil mungkin
      score += 24 - normalizedStrength * 42;

      if (combo.kind === 'bomb') {
        // Bom sangat berharga — simpan kecuali lawan hampir habis atau tangan kita sudah tipis!
        const bombUrgencyBonus =
          opponentAlmostOut
            ? 170
            : hand.length <= 6
              ? 145
              : hand.length <= 9
                ? 70
                : 0;
        score += bombUrgencyBonus - profile.saveBombPenalty;
      } else if (twosSpent > 0) {
        const twoUrgencyBonus =
          opponentAlmostOut ? 110 : hand.length <= 5 ? 85 : 15;
        score += twoUrgencyBonus - twosSpent * profile.saveTwoPenalty;
      }

      // Blokir lawan yang hampir habis
      if (opponentAlmostOut) {
        score += 55;
        if (opponentLastCard && combo.kind === 'single') {
          // Keluarkan kartu tinggi agar lawan tidak bisa menimpa dan menang!
          score += normalizedStrength * 55;
        }
      }

      // Jika kartu yang kita mainkan adalah kartu boss (pasti rebut kontrol) dan tangan kita tinggal 1 kombo lagi
      if (
        profile.useCardCounting &&
        combo.kind === 'single' &&
        highestOpponentRank !== null &&
        getCapsaRankValue(combo.cards[0].rank) >= highestOpponentRank &&
        remaining.length <= 5
      ) {
        score += 45;
      }
    }

    // Tambahkan noise sesuai level kesulitan
    score += (rng() - 0.5) * 2 * profile.randomNoise;

    if (score > bestScore) {
      bestScore = score;
      bestCombo = combo;
    }
  }

  // Keputusan strategis untuk Pass ketika tidak memegang kontrol dan semua opsi terlalu mahal
  if (!isLeading && !opponentAlmostOut && bestScore < profile.passThreshold) {
    return { type: 'pass', confidence: 'medium' };
  }

  const confidence: CapsaBotConfidence =
    bestCombo.kind === 'bomb' || bestCombo.cards.length === hand.length
      ? 'high'
      : bestScore > 25
        ? 'high'
        : bestScore > -10
          ? 'medium'
          : 'low';

  return {
    type: 'play',
    cards: bestCombo.cards,
    combo: bestCombo,
    confidence,
  };
}

export function pickCapsaBotThoughtMessage(
  stage: BotActivityStage,
  plan: CapsaBotMovePlan,
  isLeading: boolean,
  rng: () => number = Math.random,
  difficulty: BotDifficulty = 'agak_bego'
): string {
  const pick = (options: readonly string[]) =>
    options[Math.floor(rng() * options.length)] ?? options[0];

  if (stage === 'reading') {
    if (difficulty === 'dongo') {
      return pick([
        'Kartunya banyak bener ya...',
        'Ini mana yang paling gede sih?',
        'Liat kartu dulu bentar...',
      ]);
    }
    return isLeading
      ? pick([
          'Pegang kontrol, enaknya buka apa ya...',
          'Cek susunan kartu dulu...',
          'Cari kombo pembuka yang enak...',
        ])
      : pick([
          'Cek kartu di meja dulu...',
          'Bisa ditimpa nggak ya ini...',
          'Bentar, hitung kartu di tangan...',
        ]);
  }

  if (stage === 'thinking') {
    if (plan.type === 'pass') {
      return pick([
        'Hmm, berat nih di meja...',
        'Kayaknya mending simpan kartu dulu...',
        'Nggak masuk deh, tahan dulu...',
      ]);
    }
    if (plan.combo.kind === 'bomb') {
      return pick([
        'Wah keluar 2 nih... siapin kejutan!',
        'Saatnya keluarin jurus pamungkas...',
        'Heh, 2 masih bisa dipotong lho!',
      ]);
    }
    if (isFiveCardComboKind(plan.combo.kind)) {
      return pick([
        'Lumayan nih ada kombo 5 kartu...',
        'Bisa buang banyak kartu sekaligus nih...',
        'Susun kombo 5 kartu dulu...',
      ]);
    }
    return pick([
      'Pertimbangin naik apa tahan dulu...',
      'Cari kartu yang paling pas...',
      'Oke, kelihatannya bisa naik...',
    ]);
  }

  // deciding
  if (plan.type === 'pass') {
    return pick(['Pass dulu deh.', 'Lewat dulu ya!', 'Saya Pass!']);
  }
  if (plan.combo.kind === 'bomb') {
    return pick(['BOM! Rasain nih!', 'Potong pakai BOM!', 'Banting BOM!']);
  }
  return pick(['Banting ini aja!', 'Turun kartu!', 'Oke, ini dia!']);
}
