import {
  CAPSA_RANK_ORDER,
  CAPSA_SUIT_ORDER,
  formatCardShort,
  SUIT_META,
} from './constants.js';
import type {
  CapsaCombo,
  CapsaComboKind,
  CapsaState,
  CapsaTablePlay,
  Card,
  Rank,
  Suit,
} from './types.js';

export type CapsaHandSortMode = 'rank' | 'suit';

export const CAPSA_STARTING_CARD: Card = { rank: '3', suit: 'spades' };

const FIVE_CARD_TIER: Record<
  'full_house' | 'four_of_a_kind' | 'straight_flush',
  number
> = {
  full_house: 1,
  four_of_a_kind: 2,
  straight_flush: 3,
};

export function isFiveCardComboKind(
  kind: CapsaComboKind
): kind is 'full_house' | 'four_of_a_kind' | 'straight_flush' {
  return kind in FIVE_CARD_TIER;
}

export function getCapsaRankValue(rank: Rank): number {
  return CAPSA_RANK_ORDER[rank];
}

export function getCapsaSuitValue(suit: Suit): number {
  return CAPSA_SUIT_ORDER[suit];
}

export function capsaCardKey(card: Card): string {
  return `${card.rank}:${card.suit}`;
}

export function capsaCardEquals(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

/**
 * Digunakan untuk mengurutkan kartu di tangan (3♦ paling kiri s/d 2♠ paling kanan)
 * dan menentukan kartu pembuka terendah jika 3♠ sudah keluar lewat Dragon.
 */
export function compareCapsaCards(a: Card, b: Card): number {
  const rankDiff = getCapsaRankValue(a.rank) - getCapsaRankValue(b.rank);
  if (rankDiff !== 0) return rankDiff;
  return getCapsaSuitValue(a.suit) - getCapsaSuitValue(b.suit);
}

export function sortCapsaHand(
  cards: readonly Card[],
  sortBy: CapsaHandSortMode = 'rank'
): Card[] {
  return cards
    .map((c) => ({ ...c }))
    .sort((a, b) => {
      if (sortBy === 'suit') {
        const suitDiff = getCapsaSuitValue(a.suit) - getCapsaSuitValue(b.suit);
        if (suitDiff !== 0) return suitDiff;
        return getCapsaRankValue(a.rank) - getCapsaRankValue(b.rank);
      }
      return compareCapsaCards(a, b);
    });
}

export function findLowestCapsaCard(cards: readonly Card[]): Card | null {
  if (cards.length === 0) return null;
  let lowest = cards[0];
  for (let i = 1; i < cards.length; i++) {
    if (compareCapsaCards(cards[i], lowest) < 0) {
      lowest = cards[i];
    }
  }
  return { ...lowest };
}

/**
 * Dragon: tepat 13 kartu lengkap 3-4-5-6-7-8-9-10-J-Q-K-A-2 (1 kartu per angka).
 */
export function isDragonHand(hand: readonly Card[]): boolean {
  if (hand.length !== 13) return false;
  const ranks = new Set<Rank>();
  for (const card of hand) {
    ranks.add(card.rank);
  }
  return ranks.size === 13;
}

function hasDuplicateCards(cards: readonly Card[]): boolean {
  const seen = new Set<string>();
  for (const card of cards) {
    const key = capsaCardKey(card);
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

/**
 * Mengevaluasi 1–5 kartu menjadi kombo Capsa Banting yang sah:
 * - Single (1), Pair (2), Triple (3)
 * - Bom (4 kartu angka sama murni, khusus potong Single 2 / balas Bom lebih kecil)
 * - 5-kartu: Full House (3+2) < Four of a Kind + 1 < Seri Satu Simbol (Straight Flush 3–A tanpa angka 2)
 *   (Flush acak & Straight campur simbol tidak sah).
 */
export function evaluateCapsaCombo(rawCards: readonly Card[]): CapsaCombo | null {
  const len = rawCards.length;
  if (len < 1 || len > 5) return null;
  if (hasDuplicateCards(rawCards)) return null;

  const cards = sortCapsaHand(rawCards, 'rank');

  if (len === 1) {
    const c = cards[0];
    return {
      kind: 'single',
      cards,
      label: `Single ${formatCardShort(c.rank, c.suit)}`,
      primaryRank: c.rank,
      primarySuit: c.suit,
    };
  }

  if (len === 2) {
    if (cards[0].rank !== cards[1].rank) return null;
    const high = cards[1];
    return {
      kind: 'pair',
      cards,
      label: `Pair ${high.rank}`,
      primaryRank: high.rank,
      primarySuit: high.suit,
    };
  }

  if (len === 3) {
    if (cards[0].rank !== cards[1].rank || cards[1].rank !== cards[2].rank) {
      return null;
    }
    const high = cards[2];
    return {
      kind: 'triple',
      cards,
      label: `Triple ${high.rank}`,
      primaryRank: high.rank,
      primarySuit: high.suit,
    };
  }

  if (len === 4) {
    const rank = cards[0].rank;
    if (!cards.every((c) => c.rank === rank)) return null;
    return {
      kind: 'bomb',
      cards,
      label: `BOM 4×${rank}!`,
      primaryRank: rank,
      primarySuit: cards[3].suit,
    };
  }

  // len === 5
  const byRank = new Map<Rank, Card[]>();
  for (const c of cards) {
    const group = byRank.get(c.rank);
    if (group) group.push(c);
    else byRank.set(c.rank, [c]);
  }

  const groups = [...byRank.entries()].sort((a, b) => {
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    return getCapsaRankValue(b[0]) - getCapsaRankValue(a[0]);
  });

  const isSameSuit = cards.every((c) => c.suit === cards[0].suit);
  // Seri wajib urut 3–A (tanpa angka '2') DAN simbol sama (Straight Flush)
  const hasTwo = cards.some((c) => c.rank === '2');
  const isConsecutive =
    groups.length === 5 &&
    !hasTwo &&
    getCapsaRankValue(cards[4].rank) - getCapsaRankValue(cards[0].rank) === 4;

  if (isConsecutive && isSameSuit) {
    const high = cards[4];
    return {
      kind: 'straight_flush',
      cards,
      label: `Seri ${cards[0].rank}–${high.rank} ${SUIT_META[high.suit].symbol}`,
      primaryRank: high.rank,
      primarySuit: high.suit,
    };
  }

  if (groups[0][1].length === 4) {
    const quadRank = groups[0][0];
    const quadCards = groups[0][1];
    return {
      kind: 'four_of_a_kind',
      cards,
      label: `Four of a Kind (${quadRank})`,
      primaryRank: quadRank,
      primarySuit: quadCards[quadCards.length - 1].suit,
    };
  }

  if (groups[0][1].length === 3 && groups[1]?.[1].length === 2) {
    const tripleRank = groups[0][0];
    const tripleCards = groups[0][1];
    return {
      kind: 'full_house',
      cards,
      label: `Full House (${tripleRank})`,
      primaryRank: tripleRank,
      primarySuit: tripleCards[tripleCards.length - 1].suit,
    };
  }

  return null;
}

export interface CapsaBeatCheck {
  valid: boolean;
  error?: string;
}

/**
 * Memeriksa apakah `candidate` sah untuk dimainkan di atas `currentTablePlay`.
 *
 * Aturan adu nilai: simbol TIDAK pernah diadu untuk menimpa.
 * Angka wajib strictly lebih besar di semua kombo (7 tidak bisa ditimpa 7 lagi,
 * dan Single 2 simbol apa saja hanya bisa dipotong Bom 4 kartu kembar).
 */
export function canBeatCapsaPlay(
  candidate: CapsaCombo,
  currentTablePlay: CapsaTablePlay | null
): CapsaBeatCheck {
  if (!currentTablePlay) {
    if (candidate.kind === 'bomb') {
      return {
        valid: false,
        error:
          'Bom 4 kartu khusus untuk memotong Single 2 atau membalas Bom lebih kecil. Untuk buka putaran, tambahkan 1 kartu (Four of a Kind + 1) atau pilih kombo lain.',
      };
    }
    return { valid: true };
  }

  const target = currentTablePlay.combo;

  // Aturan Bom 4-kartu kembar murni
  if (candidate.kind === 'bomb') {
    if (target.kind === 'single' && target.primaryRank === '2') {
      return { valid: true };
    }
    if (target.kind === 'bomb') {
      if (getCapsaRankValue(candidate.primaryRank) > getCapsaRankValue(target.primaryRank)) {
        return { valid: true };
      }
      return {
        valid: false,
        error: `Bom harus punya angka lebih tinggi dari ${target.label}.`,
      };
    }
    return {
      valid: false,
      error: 'Bom 4 kartu hanya bisa memotong Single 2 atau membalas Bom yang lebih kecil.',
    };
  }

  if (target.kind === 'bomb') {
    return {
      valid: false,
      error: 'Meja sedang dibom! Hanya bisa dibalas dengan Bom 4 kartu yang angkanya lebih besar.',
    };
  }

  // Kombo 5-kartu vs 5-kartu: Full House < Four of a Kind + 1 < Seri Satu Simbol (Straight Flush)
  if (isFiveCardComboKind(target.kind)) {
    if (!isFiveCardComboKind(candidate.kind)) {
      return {
        valid: false,
        error: `Harus membalas dengan kombo 5 kartu yang lebih kuat dari ${target.label}.`,
      };
    }

    const candTier = FIVE_CARD_TIER[candidate.kind];
    const targetTier = FIVE_CARD_TIER[target.kind];
    if (candTier !== targetTier) {
      return candTier > targetTier
        ? { valid: true }
        : {
            valid: false,
            error: `${candidate.label} kalah kuat dari ${target.label}.`,
          };
    }

    // Tier sama -> wajib angka utama strictly lebih tinggi (simbol tidak diadu)
    const rankDiff =
      getCapsaRankValue(candidate.primaryRank) - getCapsaRankValue(target.primaryRank);
    if (rankDiff > 0) {
      return { valid: true };
    }
    if (rankDiff === 0 && candidate.kind === 'straight_flush') {
      return {
        valid: false,
        error: `Seri dengan angka sama tidak bisa menimpa ${target.label}. Harus Seri angka lebih tinggi.`,
      };
    }
    return {
      valid: false,
      error: `${candidate.label} harus punya angka lebih tinggi dari ${target.label}.`,
    };
  }

  // Single / Pair / Triple
  if (candidate.kind !== target.kind) {
    const needLabel =
      target.kind === 'single'
        ? target.primaryRank === '2'
          ? 'Bom 4 kartu kembar (Single 2 tidak bisa ditimpa 2 lagi)'
          : '1 kartu (Single) dengan angka lebih tinggi'
        : target.kind === 'pair'
          ? '2 kartu (Pair) dengan angka lebih tinggi'
          : '3 kartu (Triple) dengan angka lebih tinggi';
    return {
      valid: false,
      error: `Meja sedang ${target.label}. Harus dibalas dengan ${needLabel}.`,
    };
  }

  const rankDiff =
    getCapsaRankValue(candidate.primaryRank) - getCapsaRankValue(target.primaryRank);

  if (candidate.kind === 'single') {
    if (rankDiff > 0) return { valid: true };
    if (rankDiff === 0) {
      if (target.primaryRank === '2') {
        return {
          valid: false,
          error:
            'Single 2 tidak bisa ditimpa Single 2 lagi! Hanya bisa dipotong Bom 4 kartu kembar.',
        };
      }
      return {
        valid: false,
        error: `Angka ${target.primaryRank} tidak bisa ditimpa ${target.primaryRank} lagi. Harus angka lebih tinggi.`,
      };
    }
    return {
      valid: false,
      error: `${candidate.label} masih lebih kecil dari ${target.label}.`,
    };
  }

  if (candidate.kind === 'pair') {
    if (rankDiff > 0) return { valid: true };
    if (rankDiff === 0) {
      return {
        valid: false,
        error: `Pair ${target.primaryRank} tidak bisa ditimpa Pair ${target.primaryRank} lagi. Harus Pair angka lebih tinggi.`,
      };
    }
    return {
      valid: false,
      error: `${candidate.label} kalah dari ${target.label}.`,
    };
  }

  // triple
  return rankDiff > 0
    ? { valid: true }
    : { valid: false, error: `${candidate.label} kalah dari ${target.label}.` };
}

export interface CapsaMoveValidationResult {
  valid: boolean;
  combo?: CapsaCombo;
  error?: string;
}

export function violatesCapsaNoLastTwoRule(
  hand: readonly Card[],
  playedCards: readonly Card[]
): string | null {
  const playedKeys = new Set(playedCards.map(capsaCardKey));
  const remaining = hand.filter((c) => !playedKeys.has(capsaCardKey(c)));

  if (remaining.length > 0 && remaining.every((c) => c.rank === '2')) {
    return 'Tidak boleh menyisakan kartu 2 terakhir di tangan! Keluarkan kartu 2 terlebih dahulu.';
  }

  if (remaining.length === 0 && playedCards.length > 0 && playedCards.every((c) => c.rank === '2')) {
    return 'Tidak boleh menghabiskan kartu terakhir hanya dengan kartu 2!';
  }

  return null;
}

export function validateCapsaMove(
  hand: readonly Card[],
  selectedCards: readonly Card[],
  capsaState: Pick<CapsaState, 'tablePlay' | 'mustIncludeCard'>
): CapsaMoveValidationResult {
  if (selectedCards.length === 0) {
    return { valid: false, error: 'Pilih 1 hingga 5 kartu untuk dibanting.' };
  }

  if (selectedCards.length > 5) {
    return { valid: false, error: 'Maksimal 5 kartu per kombo.' };
  }

  if (hasDuplicateCards(selectedCards)) {
    return { valid: false, error: 'Terdapat kartu duplikat pada pilihanmu.' };
  }

  const handKeys = new Set(hand.map(capsaCardKey));
  for (const card of selectedCards) {
    if (!handKeys.has(capsaCardKey(card))) {
      return { valid: false, error: 'Kartu yang dipilih tidak ada di tanganmu.' };
    }
  }

  const combo = evaluateCapsaCombo(selectedCards);
  if (!combo) {
    const len = selectedCards.length;
    const hint =
      len === 2
        ? '2 kartu harus memiliki angka yang sama (Pair).'
        : len === 3
          ? '3 kartu harus memiliki angka yang sama (Triple).'
          : len === 4
            ? '4 kartu hanya sah sebagai Bom (4 angka sama persis).'
            : '5 kartu harus membentuk Full House (3+2), Four of a Kind + 1, atau Seri Satu Simbol (5 angka urut 3–A tanpa 2 dengan simbol sama).';
    return { valid: false, error: hint };
  }

  if (capsaState.mustIncludeCard) {
    const req = capsaState.mustIncludeCard;
    if (!selectedCards.some((c) => capsaCardEquals(c, req))) {
      return {
        valid: false,
        combo,
        error: `Giliran pembuka wajib menyertakan ${formatCardShort(req.rank, req.suit)}!`,
      };
    }
  }

  const beat = canBeatCapsaPlay(combo, capsaState.tablePlay);
  if (!beat.valid) {
    return { valid: false, combo, error: beat.error };
  }

  const noLastTwoError = violatesCapsaNoLastTwoRule(hand, combo.cards);
  if (noLastTwoError) {
    return { valid: false, combo, error: noLastTwoError };
  }

  return { valid: true, combo };
}

function enumerateFiveCardCombos(sortedHand: readonly Card[]): CapsaCombo[] {
  const n = sortedHand.length;
  if (n < 5) return [];

  const results: CapsaCombo[] = [];
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const combo = evaluateCapsaCombo([
              sortedHand[a],
              sortedHand[b],
              sortedHand[c],
              sortedHand[d],
              sortedHand[e],
            ]);
            if (combo) results.push(combo);
          }
        }
      }
    }
  }
  return results;
}

/**
 * Membangkitkan semua kombo legal yang bisa dimainkan dari `hand` pada kondisi meja saat ini.
 */
export function enumerateValidCapsaPlays(
  hand: readonly Card[],
  capsaState: Pick<CapsaState, 'tablePlay' | 'mustIncludeCard'>
): CapsaCombo[] {
  const sorted = sortCapsaHand(hand, 'rank');
  const tableKind = capsaState.tablePlay?.combo.kind ?? null;
  const reqCard = capsaState.mustIncludeCard;
  const candidates: CapsaCombo[] = [];

  const byRank = new Map<Rank, Card[]>();
  for (const card of sorted) {
    const list = byRank.get(card.rank);
    if (list) list.push(card);
    else byRank.set(card.rank, [card]);
  }

  const pushIfValid = (combo: CapsaCombo | null) => {
    if (!combo) return;
    if (reqCard && !combo.cards.some((c) => capsaCardEquals(c, reqCard))) return;
    if (violatesCapsaNoLastTwoRule(hand, combo.cards) !== null) return;
    if (canBeatCapsaPlay(combo, capsaState.tablePlay).valid) {
      candidates.push(combo);
    }
  };

  // Singles
  if (tableKind === null || tableKind === 'single') {
    for (const card of sorted) {
      pushIfValid(evaluateCapsaCombo([card]));
    }
  }

  // Pairs
  if (tableKind === null || tableKind === 'pair') {
    for (const cards of byRank.values()) {
      if (cards.length < 2) continue;
      for (let i = 0; i < cards.length - 1; i++) {
        for (let j = i + 1; j < cards.length; j++) {
          pushIfValid(evaluateCapsaCombo([cards[i], cards[j]]));
        }
      }
    }
  }

  // Triples
  if (tableKind === null || tableKind === 'triple') {
    for (const cards of byRank.values()) {
      if (cards.length < 3) continue;
      for (let i = 0; i < cards.length - 2; i++) {
        for (let j = i + 1; j < cards.length - 1; j++) {
          for (let k = j + 1; k < cards.length; k++) {
            pushIfValid(evaluateCapsaCombo([cards[i], cards[j], cards[k]]));
          }
        }
      }
    }
  }

  // Bombs (hanya sah saat meja Single 2 atau Bomb lebih rendah)
  if (
    (tableKind === 'single' && capsaState.tablePlay?.combo.primaryRank === '2') ||
    tableKind === 'bomb'
  ) {
    for (const cards of byRank.values()) {
      if (cards.length === 4) {
        pushIfValid(evaluateCapsaCombo(cards));
      }
    }
  }

  // 5-card combos (Full House, Four of a Kind + 1, Seri Satu Simbol)
  if (tableKind === null || isFiveCardComboKind(tableKind)) {
    for (const combo of enumerateFiveCardCombos(sorted)) {
      pushIfValid(combo);
    }
  }

  return candidates;
}

/**
 * Mengembalikan bobot numerik terurut berdasarkan angka (simbol tidak diadu).
 */
export function getCapsaComboStrengthScore(combo: CapsaCombo): number {
  const rank = getCapsaRankValue(combo.primaryRank);

  switch (combo.kind) {
    case 'single':
      return rank;
    case 'pair':
      return rank;
    case 'triple':
      return rank;
    case 'bomb':
      return 1000 + rank;
    case 'full_house':
      return 2_000_000 + rank;
    case 'four_of_a_kind':
      return 3_000_000 + rank;
    case 'straight_flush':
      return 4_000_000 + rank;
  }
}

export function formatCapsaCardsList(cards: readonly Card[]): string {
  return sortCapsaHand(cards, 'rank')
    .map((c) => formatCardShort(c.rank, c.suit))
    .join(' ');
}
