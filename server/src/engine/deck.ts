import { randomInt } from 'node:crypto';
import { CARDS_PER_SET, RANK_META, RANKS, SUITS } from '../../../shared/constants.js';
import type { Card, Rank, Suit } from '../../../shared/types.js';

const SUIT_ORDER: Record<Suit, number> = {
  spades: 0,
  clubs: 1,
  hearts: 2,
  diamonds: 3,
};

export function createStandardDeck(): Card[] {
  const deck: Card[] = [];
  for (const rank of RANKS) {
    for (const suit of SUITS) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

export function shuffleDeck(cards: readonly Card[], rng?: () => number): Card[] {
  const copy = cards.map((card) => ({ ...card }));
  for (let i = copy.length - 1; i > 0; i--) {
    // Use cryptographic, unbiased indices in actual games. Injectable RNG keeps
    // deterministic engine tests possible.
    const j = rng
      ? Math.min(i, Math.max(0, Math.floor(rng() * (i + 1))))
      : randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(cards: readonly Card[]): Card[] {
  return cards
    .map((c) => ({ ...c }))
    .sort((a, b) => {
      const rankDiff = RANK_META[a.rank].order - RANK_META[b.rank].order;
      if (rankDiff !== 0) return rankDiff;
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    });
}

export function cardEquals(a: Card, b: Card): boolean {
  return a.rank === b.rank && a.suit === b.suit;
}

export function hasCard(hand: readonly Card[], rank: Rank, suit: Suit): boolean {
  return hand.some((card) => card.rank === rank && card.suit === suit);
}

export function hasRank(hand: readonly Card[], rank: Rank): boolean {
  return hand.some((card) => card.rank === rank);
}

export function getOwnedSuitsForRank(hand: readonly Card[], rank: Rank): Suit[] {
  return SUITS.filter((suit) => hasCard(hand, rank, suit));
}

export function getMissingSuitsForRank(hand: readonly Card[], rank: Rank): Suit[] {
  return SUITS.filter((suit) => !hasCard(hand, rank, suit));
}

export function extractCompletedQuartets(hand: readonly Card[]): {
  remainingHand: Card[];
  completedRanks: Rank[];
} {
  const rankCounts = new Map<Rank, Set<Suit>>();
  for (const card of hand) {
    let suits = rankCounts.get(card.rank);
    if (!suits) {
      suits = new Set<Suit>();
      rankCounts.set(card.rank, suits);
    }
    suits.add(card.suit);
  }

  const completedSet = new Set<Rank>();
  for (const [rank, suits] of rankCounts.entries()) {
    if (suits.size === CARDS_PER_SET) {
      completedSet.add(rank);
    }
  }

  const completedRanks = RANKS.filter((rank) => completedSet.has(rank));
  const remainingHand = sortHand(hand.filter((card) => !completedSet.has(card.rank)));

  return { remainingHand, completedRanks };
}
