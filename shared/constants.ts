import type { BotDifficulty, HompimpaChoice, Rank, Suit, SuitChoice } from './types.js';

export const RANKS = [
  'A',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  'J',
  'Q',
  'K',
] as const;

export const SUITS = ['spades', 'clubs', 'hearts', 'diamonds'] as const;

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 7;
export const TOTAL_CARDS = 52;
export const TOTAL_SETS = 13;
export const CARDS_PER_SET = 4;

/**
 * Only the most recent guess entries stay in the public action log.
 * Older guesses are dropped on the server so nobody can track a full history.
 */
export const MAX_GUESS_LOG_ENTRIES = 5;

/**
 * "Kartu Misterius" — event dadakan: angka kartu dibuka, simbolnya harus ditebak.
 * Peluang diundi di setiap awal giliran baru.
 */
export const MYSTERY_EVENT_CHANCE = 0.12;
export const MYSTERY_EVENT_MIN_TURNS = 2;
export const MYSTERY_EVENT_COOLDOWN_TURNS = 3;
export const MYSTERY_EVENT_MIN_CARDS_REMAINING = 8;
export const MYSTERY_EVENT_TIMEOUT_MS = 30_000;
export const OFFLINE_KICK_AFTER_MS = 60_000;
export const IDLE_TURN_TAKEOVER_MS = 120_000;

export const SUIT_META: Record<
  Suit,
  { name: string; symbol: string; color: 'red' | 'black' }
> = {
  spades: { name: 'Waru', symbol: '♠', color: 'black' },
  clubs: { name: 'Keriting', symbol: '♣', color: 'black' },
  hearts: { name: 'Hati', symbol: '♥', color: 'red' },
  diamonds: { name: 'Wajik', symbol: '♦', color: 'red' },
};

export const RANK_META: Record<Rank, { short: string; name: string; order: number }> = {
  A: { short: 'A', name: 'As', order: 0 },
  '2': { short: '2', name: '2', order: 1 },
  '3': { short: '3', name: '3', order: 2 },
  '4': { short: '4', name: '4', order: 3 },
  '5': { short: '5', name: '5', order: 4 },
  '6': { short: '6', name: '6', order: 5 },
  '7': { short: '7', name: '7', order: 6 },
  '8': { short: '8', name: '8', order: 7 },
  '9': { short: '9', name: '9', order: 8 },
  '10': { short: '10', name: '10', order: 9 },
  J: { short: 'J', name: 'Jack', order: 10 },
  Q: { short: 'Q', name: 'Queen', order: 11 },
  K: { short: 'K', name: 'King', order: 12 },
};

export const HOMPIMPA_CHOICES: readonly HompimpaChoice[] = ['putih', 'hitam'] as const;
export const SUIT_CHOICES: readonly SuitChoice[] = ['batu', 'gunting', 'kertas'] as const;

export const HOMPIMPA_LABELS: Record<HompimpaChoice, string> = {
  putih: 'Putih',
  hitam: 'Hitam',
};

export const SUIT_CHOICE_LABELS: Record<SuitChoice, string> = {
  batu: 'Batu',
  gunting: 'Gunting',
  kertas: 'Kertas',
};

export const BOT_NAME_POOL = [
  'Bot Budi',
  'Bot Sari',
  'Bot Raka',
  'Bot Dewi',
  'Bot Tono',
  'Bot Maya',
  'Bot Dimas',
] as const;

export const BOT_DIFFICULTIES: readonly BotDifficulty[] = [
  'dongo',
  'bego',
  'agak_bego',
  'agak_pinter',
  'pinter_banget',
] as const;

export const DEFAULT_BOT_DIFFICULTY: BotDifficulty = 'agak_bego';

export const BOT_DIFFICULTY_META: Record<
  BotDifficulty,
  { label: string; shortLabel: string; description: string }
> = {
  dongo: {
    label: 'Dongo',
    shortLabel: 'Dongo',
    description: 'Lupa ingatan total, menebak acak tanpa membaca riwayat kartu.',
  },
  bego: {
    label: 'Bego',
    shortLabel: 'Bego',
    description: 'Cuma ingat 2–3 giliran terakhir dan sering salah kira.',
  },
  agak_bego: {
    label: 'Agak Bego',
    shortLabel: 'Agak Bego',
    description: 'Level santai — ingat beberapa tebakan terakhir, masih manusiawi.',
  },
  agak_pinter: {
    label: 'Agak Pinter',
    shortLabel: 'Agak Pinter',
    description: 'Cukup jeli membaca pola kartu & mengejar kwartet, kadang luput.',
  },
  pinter_banget: {
    label: 'Pinter Banget',
    shortLabel: 'Pinter Bgt',
    description: 'Ingatan penuh 100% seluruh ronde + deduksi eliminasi lawan.',
  },
};

export function formatCardLabel(rank: Rank, suit: Suit): string {
  const rankMeta = RANK_META[rank];
  const suitMeta = SUIT_META[suit];
  return `${rankMeta.name} ${suitMeta.name} ${suitMeta.symbol}`;
}

export function formatCardShort(rank: Rank, suit: Suit): string {
  return `${rank}${SUIT_META[suit].symbol}`;
}
