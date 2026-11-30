import { describe, expect, it } from 'vitest';
import { createStandardDeck, shuffleDeck } from '../server/src/engine/deck.js';

describe('Shuffle kartu', () => {
  it('mengacak urutan tanpa menghilangkan atau menggandakan kartu', () => {
    const deck = createStandardDeck();
    const shuffled = shuffleDeck(deck);

    expect(shuffled).toHaveLength(deck.length);
    expect(new Set(shuffled.map((card) => `${card.rank}:${card.suit}`)).size).toBe(52);
    expect(shuffled).toEqual(expect.arrayContaining(deck));
  });

  it('RNG berbeda menghasilkan urutan kartu berbeda', () => {
    const deck = createStandardDeck();
    const shuffleToStart = shuffleDeck(deck, () => 0);
    const shuffleToEnd = shuffleDeck(deck, () => 0.999999);

    expect(shuffleToStart).not.toEqual(shuffleToEnd);
  });
});
