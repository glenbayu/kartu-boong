import { HOMPIMPA_CHOICES, SUIT_CHOICES, SUITS } from '../../../shared/constants.js';
import type {
  BotActivityStage,
  BotDifficulty,
  ClientGameState,
  GuessAction,
  HompimpaOrSuitChoice,
  Rank,
  Suit,
} from '../../../shared/types.js';
import { getMissingSuitsForRank, getOwnedSuitsForRank } from '../engine/deck.js';

export interface BotPublicMemory {
  knownCardOwners: Map<string, string>;
  knownRankHolders: Map<Rank, Map<string, number>>; // rank -> (playerId -> lastLogIdx)
  knownNotHolding: Map<string, Set<string>>;
}

export type BotConfidence = 'high' | 'medium' | 'low';
export type BotReasonHint =
  | 'known_card'
  | 'eliminated_others'
  | 'rank_clue'
  | 'educated_guess';

export interface BotGuessPlan {
  action: GuessAction;
  confidence: BotConfidence;
  reasonHint: BotReasonHint;
}

interface BotDifficultyProfile {
  memoryWindow: number;
  recallRate: number;
  useElimination: boolean;
  knownCardBonus: number;
  rankClueBonus: number;
  avoidKnownMissPenalty: number;
  ownedCountWeight: number;
  cardCountWeight: number;
  randomNoise: number;
}

export const BOT_DIFFICULTY_PROFILES: Record<BotDifficulty, BotDifficultyProfile> = {
  dongo: {
    memoryWindow: 0,
    recallRate: 0,
    useElimination: false,
    knownCardBonus: 0,
    rankClueBonus: 0,
    avoidKnownMissPenalty: 0,
    ownedCountWeight: 4,
    cardCountWeight: 0,
    randomNoise: 200,
  },
  bego: {
    memoryWindow: 3,
    recallRate: 0.45,
    useElimination: false,
    knownCardBonus: 180,
    rankClueBonus: 45,
    avoidKnownMissPenalty: 160,
    ownedCountWeight: 14,
    cardCountWeight: 1,
    randomNoise: 120,
  },
  agak_bego: {
    memoryWindow: 8,
    recallRate: 0.68,
    useElimination: false,
    knownCardBonus: 420,
    rankClueBonus: 85,
    avoidKnownMissPenalty: 500,
    ownedCountWeight: 28,
    cardCountWeight: 2,
    randomNoise: 55,
  },
  agak_pinter: {
    memoryWindow: 18,
    recallRate: 0.88,
    useElimination: false,
    knownCardBonus: 900,
    rankClueBonus: 125,
    avoidKnownMissPenalty: 1400,
    ownedCountWeight: 40,
    cardCountWeight: 3,
    randomNoise: 24,
  },
  pinter_banget: {
    memoryWindow: Infinity,
    recallRate: 1,
    useElimination: true,
    knownCardBonus: 1200,
    rankClueBonus: 140,
    avoidKnownMissPenalty: 2000,
    ownedCountWeight: 45,
    cardCountWeight: 3,
    randomNoise: 14,
  },
};

function cardKey(rank: Rank, suit: Suit): string {
  return `${rank}:${suit}`;
}

export function buildBotPublicMemory(
  state: ClientGameState,
  memoryWindow = Infinity
): BotPublicMemory {
  const knownCardOwners = new Map<string, string>();
  const knownRankHolders = new Map<Rank, Map<string, number>>();
  const knownNotHolding = new Map<string, Set<string>>();

  if (memoryWindow <= 0) {
    return { knownCardOwners, knownRankHolders, knownNotHolding };
  }

  const relevantLog = state.actionLog.filter(
    (entry) =>
      entry.type === 'guess_hit' ||
      entry.type === 'guess_miss' ||
      entry.type === 'quartet_completed' ||
      entry.type === 'deal_quartet'
  );
  const windowedLog = Number.isFinite(memoryWindow)
    ? relevantLog.slice(-memoryWindow)
    : relevantLog;

  const markRankHolder = (rank: Rank, playerId: string, logIndex: number) => {
    let map = knownRankHolders.get(rank);
    if (!map) {
      map = new Map<string, number>();
      knownRankHolders.set(rank, map);
    }
    map.set(playerId, logIndex);
  };

  const markNotHolding = (rank: Rank, suit: Suit, playerId: string) => {
    const key = cardKey(rank, suit);
    let set = knownNotHolding.get(key);
    if (!set) {
      set = new Set<string>();
      knownNotHolding.set(key, set);
    }
    set.add(playerId);
  };

  const clearRank = (rank: Rank) => {
    knownRankHolders.delete(rank);
    for (const suit of SUITS) {
      const key = cardKey(rank, suit);
      knownCardOwners.delete(key);
      knownNotHolding.delete(key);
    }
  };

  windowedLog.forEach((entry, logIndex) => {
    if (entry.type === 'deal_quartet' || entry.type === 'quartet_completed') {
      if (entry.rank) {
        clearRank(entry.rank);
      }
      return;
    }

    if (
      entry.type === 'guess_hit' &&
      entry.actorId &&
      entry.targetId &&
      entry.rank &&
      entry.suit
    ) {
      const key = cardKey(entry.rank, entry.suit);
      knownCardOwners.set(key, entry.actorId);
      knownNotHolding.get(key)?.delete(entry.actorId);
      markNotHolding(entry.rank, entry.suit, entry.targetId);
      markRankHolder(entry.rank, entry.actorId, logIndex);
      return;
    }

    if (
      entry.type === 'guess_miss' &&
      entry.actorId &&
      entry.targetId &&
      entry.rank &&
      entry.suit
    ) {
      markNotHolding(entry.rank, entry.suit, entry.targetId);
      markRankHolder(entry.rank, entry.actorId, logIndex);
    }
  });

  // Always clear already-completed ranks from memory
  for (const completed of state.completedSets) {
    clearRank(completed.rank);
  }

  // Reconcile with currently active card counts (0-card players cannot hold anything)
  const emptyPlayerIds = new Set(
    state.players.filter((p) => p.cardCount === 0).map((p) => p.id)
  );
  for (const [key, ownerId] of knownCardOwners.entries()) {
    if (emptyPlayerIds.has(ownerId)) {
      knownCardOwners.delete(key);
    }
  }
  for (const holders of knownRankHolders.values()) {
    for (const emptyId of emptyPlayerIds) {
      holders.delete(emptyId);
    }
  }

  return {
    knownCardOwners,
    knownRankHolders,
    knownNotHolding,
  };
}

export function chooseBotHompimpa(
  state: ClientGameState,
  rng: () => number = Math.random
): HompimpaOrSuitChoice {
  const mode = state.hompimpa?.mode ?? 'hompimpa';
  if (mode === 'hompimpa') {
    const idx = Math.floor(rng() * HOMPIMPA_CHOICES.length);
    return HOMPIMPA_CHOICES[Math.min(idx, HOMPIMPA_CHOICES.length - 1)];
  }
  const idx = Math.floor(rng() * SUIT_CHOICES.length);
  return SUIT_CHOICES[Math.min(idx, SUIT_CHOICES.length - 1)];
}

export function planBotGuess(
  state: ClientGameState,
  rng: () => number = Math.random,
  difficulty: BotDifficulty = 'pinter_banget'
): BotGuessPlan {
  const botId = state.meId;
  if (!botId) {
    throw new Error('State bot tidak memiliki meId.');
  }

  const validTargets = state.players.filter(
    (p) => p.id !== botId && p.cardCount > 0
  );
  if (validTargets.length === 0) {
    throw new Error('Tidak ada pemain target yang memiliki kartu.');
  }

  const ownedRanks = Array.from(new Set(state.myHand.map((card) => card.rank)));
  if (ownedRanks.length === 0) {
    throw new Error('Bot tidak memiliki kartu di tangan.');
  }

  const profile = BOT_DIFFICULTY_PROFILES[difficulty] ?? BOT_DIFFICULTY_PROFILES.agak_bego;
  const memory = buildBotPublicMemory(state, profile.memoryWindow);
  const totalLogLen = Math.max(1, state.actionLog.length);

  const remembers = () =>
    profile.recallRate >= 1 ? true : profile.recallRate > 0 && rng() < profile.recallRate;

  let bestCandidate: {
    action: GuessAction;
    score: number;
    confidence: BotConfidence;
    reasonHint: BotReasonHint;
  } | null = null;

  for (const rank of ownedRanks) {
    const ownedCount = getOwnedSuitsForRank(state.myHand, rank).length;
    const missingSuits = getMissingSuitsForRank(state.myHand, rank);

    for (const suit of missingSuits) {
      const key = cardKey(rank, suit);
      const knownOwner = memory.knownCardOwners.get(key);
      const notHolding = memory.knownNotHolding.get(key);
      const rankHolders = memory.knownRankHolders.get(rank);

      // Process of elimination (only enabled for highest difficulty)
      let deducedSoleHolderId: string | null = null;
      if (profile.useElimination) {
        const possibleHolders = validTargets.filter((t) => !notHolding?.has(t.id));
        if (possibleHolders.length === 1) {
          deducedSoleHolderId = possibleHolders[0].id;
        }
      }

      for (const target of validTargets) {
        let score =
          ownedCount * profile.ownedCountWeight +
          target.cardCount * profile.cardCountWeight +
          rng() * profile.randomNoise;
        let confidence: BotConfidence = 'low';
        let reasonHint: BotReasonHint = 'educated_guess';

        if (knownOwner === target.id && remembers()) {
          score += profile.knownCardBonus;
          confidence = 'high';
          reasonHint = 'known_card';
        } else if (
          knownOwner &&
          knownOwner !== target.id &&
          knownOwner !== botId &&
          remembers()
        ) {
          score -= profile.knownCardBonus;
        } else if (deducedSoleHolderId === target.id && remembers()) {
          score += Math.round(profile.knownCardBonus * 0.82);
          confidence = 'high';
          reasonHint = 'eliminated_others';
        }

        if (notHolding?.has(target.id) && remembers()) {
          score -= profile.avoidKnownMissPenalty;
        }

        const lastRankSeenIdx = rankHolders?.get(target.id);
        if (lastRankSeenIdx !== undefined && remembers()) {
          const recencyBonus = Math.round(((lastRankSeenIdx + 1) / totalLogLen) * 40);
          score += profile.rankClueBonus + recencyBonus;
          if (confidence === 'low') {
            confidence = 'medium';
            reasonHint = 'rank_clue';
          }
        }

        if (!bestCandidate || score > bestCandidate.score) {
          bestCandidate = {
            action: {
              targetPlayerId: target.id,
              rank,
              suit,
            },
            score,
            confidence,
            reasonHint,
          };
        }
      }
    }
  }

  if (!bestCandidate) {
    throw new Error('Bot gagal menyusun tebakan yang valid.');
  }

  return {
    action: bestCandidate.action,
    confidence: bestCandidate.confidence,
    reasonHint: bestCandidate.reasonHint,
  };
}

export function chooseBotGuess(
  state: ClientGameState,
  rng: () => number = Math.random,
  difficulty: BotDifficulty = 'pinter_banget'
): GuessAction {
  return planBotGuess(state, rng, difficulty).action;
}

const READING_STREAK_PHRASES = [
  'Kena! Sebentar, cek kartu lagi...',
  'Lanjut giliran, lihat tangan dulu...',
  'Masih lanjut nih, tunggu mikir sebentar...',
];

const READING_FRESH_PHRASES = [
  'Sebentar, cek kartu di tangan dulu...',
  'Hmm, giliranku ya... lihat kartu dulu...',
  'Oke, coba perhatikan kartu yang ada...',
];

const CLUELESS_THINKING_PHRASES = [
  'Eh tadi kartunya pindah ke mana ya, lupa...',
  'Bingung nih, tebak-tebak berhadiah aja deh...',
  'Aduh lupa catatan tadi, asal pilih aja ya...',
  'Hmm, cap cip cup kembang kuncup...',
];

const THINKING_PHRASES: Record<BotConfidence, readonly string[]> = {
  high: [
    'Kayaknya ingat tadi kartu itu pindah ke mana...',
    'Oh iya, barusan sempat terlihat di catatan meja...',
    'Sepertinya sudah kebaca posisinya...',
  ],
  medium: [
    'Tadi ada yang sempat cari angka ini...',
    'Lagi mengingat tebakan ronde sebelumnya...',
    'Mengecek petunjuk dari tebakan tadi...',
  ],
  low: [
    'Hmm, kira-kira siapa ya yang pegang...',
    'Lagi menimbang-nimbang mau tanya ke siapa...',
    'Agak ragu nih, mikir sebentar ya...',
  ],
};

const DECIDING_PHRASES = [
  'Oke, coba tebak yang ini deh...',
  'Sudah ketemu, coba tanya sekarang...',
  'Hmm, sepertinya pilihan ini paling masuk akal...',
];

export function pickBotThoughtMessage(
  stage: BotActivityStage,
  confidence: BotConfidence,
  streakCount: number,
  rng: () => number = Math.random,
  difficulty: BotDifficulty = 'agak_bego'
): string {
  const pool =
    stage === 'reading'
      ? streakCount > 0
        ? READING_STREAK_PHRASES
        : READING_FRESH_PHRASES
      : stage === 'thinking'
        ? difficulty === 'dongo' || (difficulty === 'bego' && confidence === 'low')
          ? CLUELESS_THINKING_PHRASES
          : THINKING_PHRASES[confidence]
        : DECIDING_PHRASES;

  const idx = Math.floor(rng() * pool.length);
  return pool[Math.min(idx, pool.length - 1)];
}
