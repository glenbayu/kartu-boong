import {
  CAPSA_PLAYERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RANKS,
  SUITS,
} from '../../../shared/constants.js';
import type {
  Card,
  GameModeId,
  GuessAction,
  ServerGameState,
} from '../../../shared/types.js';
import { createStandardDeck, hasCard, hasRank } from './deck.js';

export interface GuessValidationResult {
  valid: boolean;
  error?: string;
}

export interface GuessResolution {
  hit: boolean;
  transferCard: boolean;
  keepTurnOnHit: boolean;
}

export interface GameRuleset {
  readonly id: GameModeId;
  readonly name: string;
  readonly minPlayers: number;
  readonly maxPlayers: number;
  createDeck(): Card[];
  validateGuess(
    state: ServerGameState,
    actorId: string,
    action: GuessAction
  ): GuessValidationResult;
  resolveGuess(
    state: ServerGameState,
    actorId: string,
    action: GuessAction
  ): GuessResolution;
}

export class ClassicKartuBoongRuleset implements GameRuleset {
  readonly id: GameModeId = 'classic';
  readonly name = 'Kartu Boong (Klasik)';
  readonly minPlayers = MIN_PLAYERS;
  readonly maxPlayers = MAX_PLAYERS;

  createDeck(): Card[] {
    return createStandardDeck();
  }

  validateGuess(
    state: ServerGameState,
    actorId: string,
    action: GuessAction
  ): GuessValidationResult {
    if (state.phase !== 'playing') {
      return { valid: false, error: 'Permainan belum berada di fase menebak.' };
    }

    if (state.currentTurnPlayerId !== actorId) {
      return { valid: false, error: 'Bukan giliran kamu untuk menebak.' };
    }

    const actor = state.players.find((p) => p.id === actorId);
    if (!actor) {
      return { valid: false, error: 'Pemain aktif tidak ditemukan.' };
    }

    if (actor.hand.length === 0) {
      return { valid: false, error: 'Kartumu sudah habis sehingga tidak bisa menebak.' };
    }

    if (action.targetPlayerId === actorId) {
      return { valid: false, error: 'Tidak bisa menebak kartu milik sendiri.' };
    }

    const target = state.players.find((p) => p.id === action.targetPlayerId);
    if (!target) {
      return { valid: false, error: 'Pemain target tidak ditemukan.' };
    }

    if (target.hand.length === 0) {
      return {
        valid: false,
        error: `${target.name} sudah tidak memiliki kartu di tangan.`,
      };
    }

    if (!(RANKS as readonly string[]).includes(action.rank)) {
      return { valid: false, error: 'Angka kartu tidak valid.' };
    }

    if (!(SUITS as readonly string[]).includes(action.suit)) {
      return { valid: false, error: 'Simbol kartu tidak valid.' };
    }

    if (!hasRank(actor.hand, action.rank)) {
      return {
        valid: false,
        error: `Kamu harus memegang minimal 1 kartu angka ${action.rank} untuk menebaknya.`,
      };
    }

    if (hasCard(actor.hand, action.rank, action.suit)) {
      return {
        valid: false,
        error: 'Kamu sudah memiliki kartu tersebut di tanganmu.',
      };
    }

    return { valid: true };
  }

  resolveGuess(
    state: ServerGameState,
    _actorId: string,
    action: GuessAction
  ): GuessResolution {
    const target = state.players.find((p) => p.id === action.targetPlayerId);
    const hit = target ? hasCard(target.hand, action.rank, action.suit) : false;

    return {
      hit,
      transferCard: hit,
      keepTurnOnHit: true,
    };
  }
}

export class CapsaBantingRuleset implements GameRuleset {
  readonly id: GameModeId = 'capsa_banting';
  readonly name = 'Capsa Banting';
  readonly minPlayers = CAPSA_PLAYERS;
  readonly maxPlayers = CAPSA_PLAYERS;

  createDeck(): Card[] {
    return createStandardDeck();
  }

  validateGuess(): GuessValidationResult {
    return {
      valid: false,
      error: 'Aksi menebak kartu tidak berlaku pada mode Capsa Banting.',
    };
  }

  resolveGuess(): GuessResolution {
    return {
      hit: false,
      transferCard: false,
      keepTurnOnHit: false,
    };
  }
}

const RULESET_REGISTRY: Record<GameModeId, GameRuleset> = {
  classic: new ClassicKartuBoongRuleset(),
  capsa_banting: new CapsaBantingRuleset(),
};

export function getRuleset(mode: GameModeId): GameRuleset {
  const ruleset = RULESET_REGISTRY[mode];
  if (!ruleset) {
    throw new Error(`Mode permainan tidak dikenal: ${mode}`);
  }
  return ruleset;
}
