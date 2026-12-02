import {
  CAPSA_CARDS_PER_PLAYER,
  CAPSA_PLAYERS,
} from '../../../shared/constants.js';
import {
  CAPSA_STARTING_CARD,
  capsaCardEquals,
  capsaCardKey,
  compareCapsaCards,
  findLowestCapsaCard,
  formatCapsaCardsList,
  getCapsaSuitValue,
  isDragonHand,
  sortCapsaHand,
  validateCapsaMove,
} from '../../../shared/capsa.js';
import type {
  ActionLogEntry,
  CapsaCombo,
  CapsaFinishRecord,
  CapsaState,
  CapsaTablePlay,
  Card,
  Rank,
  ServerGameState,
  ServerPlayer,
} from '../../../shared/types.js';
import { createStandardDeck, shuffleDeck } from './deck.js';
import { GameRuleError, type StartGameOptions } from './gameEngine.js';

const MAX_CAPSA_LOG_ENTRIES = 80;

let capsaSeq = 0;

function nextCapsaId(prefix: string, timestamp: number): string {
  capsaSeq = (capsaSeq + 1) % 1_000_000;
  return `${prefix}_${timestamp}_${capsaSeq}`;
}

function clonePlayers(players: readonly ServerPlayer[]): ServerPlayer[] {
  return players.map((p) => ({
    ...p,
    hand: p.hand.map((c) => ({ ...c })),
    completedRanks: [...p.completedRanks],
  }));
}

function cloneCapsaState(capsa: CapsaState): CapsaState {
  return {
    tablePlay: capsa.tablePlay
      ? {
          ...capsa.tablePlay,
          combo: {
            ...capsa.tablePlay.combo,
            cards: capsa.tablePlay.combo.cards.map((c) => ({ ...c })),
          },
        }
      : null,
    lastPlayPlayerId: capsa.lastPlayPlayerId,
    passedPlayerIds: [...capsa.passedPlayerIds],
    mustIncludeCard: capsa.mustIncludeCard ? { ...capsa.mustIncludeCard } : null,
    trickNumber: capsa.trickNumber,
    finishOrder: capsa.finishOrder.map((rec) => ({
      ...rec,
      ...(rec.remainingCards
        ? { remainingCards: rec.remainingCards.map((c) => ({ ...c })) }
        : {}),
    })),
    dragonPlayerIds: [...capsa.dragonPlayerIds],
    openingThrees: capsa.openingThrees
      ? {
          pendingPlayerIds: [...capsa.openingThrees.pendingPlayerIds],
          drops: capsa.openingThrees.drops.map((d) => ({
            playerId: d.playerId,
            cards: d.cards.map((c) => ({ ...c })),
            timestamp: d.timestamp,
          })),
        }
      : null,
  };
}

function trimCapsaLog(entries: readonly ActionLogEntry[]): ActionLogEntry[] {
  if (entries.length <= MAX_CAPSA_LOG_ENTRIES) return [...entries];
  return entries.slice(entries.length - MAX_CAPSA_LOG_ENTRIES);
}

function findNextActivePlayerClockwise(
  players: readonly ServerPlayer[],
  fromPlayerId: string,
  excludeIds: ReadonlySet<string> = new Set()
): ServerPlayer | null {
  const ordered = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const startIdx = ordered.findIndex((p) => p.id === fromPlayerId);
  if (startIdx === -1) {
    return ordered.find((p) => p.hand.length > 0 && !excludeIds.has(p.id)) ?? null;
  }

  for (let offset = 1; offset <= ordered.length; offset++) {
    const candidate = ordered[(startIdx + offset) % ordered.length];
    if (candidate.hand.length > 0 && !excludeIds.has(candidate.id)) {
      return candidate;
    }
  }
  return null;
}

function findOpeningPlayerAndCard(players: readonly ServerPlayer[]): {
  opener: ServerPlayer;
  mustIncludeCard: Card;
} | null {
  const active = players.filter((p) => p.hand.length > 0);
  if (active.length === 0) return null;

  // Prioritas utama: pemegang 3♠
  const threeSpadeOwner = active.find((p) =>
    p.hand.some((c) => capsaCardEquals(c, CAPSA_STARTING_CARD))
  );
  if (threeSpadeOwner) {
    return {
      opener: threeSpadeOwner,
      mustIncludeCard: { ...CAPSA_STARTING_CARD },
    };
  }

  // Fallback jika 3♠ sudah keluar karena pemainnya menang Dragon:
  // pemegang kartu terkecil di antara pemain aktif yang tersisa.
  let bestPlayer: ServerPlayer | null = null;
  let lowestCard: Card | null = null;
  for (const player of active) {
    const candidateCard = findLowestCapsaCard(player.hand);
    if (!candidateCard) continue;
    if (!lowestCard || compareCapsaCards(candidateCard, lowestCard) < 0) {
      lowestCard = candidateCard;
      bestPlayer = player;
    }
  }

  if (!bestPlayer || !lowestCard) return null;
  return { opener: bestPlayer, mustIncludeCard: lowestCard };
}

function buildFinishSummary(
  players: readonly ServerPlayer[],
  finishOrder: readonly CapsaFinishRecord[]
): string {
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? id;
  return finishOrder
    .map((rec) =>
      rec.place === 4
        ? `#4 ${nameOf(rec.playerId)} (Kalah)`
        : `#${rec.place} ${nameOf(rec.playerId)}${rec.reason === 'dragon' ? ' [Dragon]' : ''}`
    )
    .join(' • ');
}

export function startCapsaGame(
  state: ServerGameState,
  options: StartGameOptions = {}
): ServerGameState {
  const now = options.now ?? Date.now;

  if (state.mode !== 'capsa_banting') {
    throw new GameRuleError('Room ini tidak berada pada mode Capsa Banting.');
  }

  if (state.phase !== 'lobby' && state.phase !== 'finished') {
    throw new GameRuleError('Permainan sedang berlangsung.');
  }

  if (state.players.length !== CAPSA_PLAYERS) {
    throw new GameRuleError(
      `Capsa Banting membutuhkan tepat ${CAPSA_PLAYERS} pemain (saat ini ${state.players.length} pemain).`
    );
  }

  const players = clonePlayers(state.players)
    .sort((a, b) => a.seatIndex - b.seatIndex)
    .map((p, index) => ({
      ...p,
      seatIndex: index,
      hand: [] as Card[],
      score: 0,
      completedRanks: [] as Rank[],
    }));

  const deck = options.deck
    ? options.deck.map((c) => ({ ...c }))
    : shuffleDeck(createStandardDeck(), options.rng);

  if (deck.length < CAPSA_PLAYERS * CAPSA_CARDS_PER_PLAYER) {
    throw new GameRuleError('Deck kartu tidak mencukupi untuk 4 pemain Capsa Banting.');
  }

  for (let i = 0; i < CAPSA_PLAYERS * CAPSA_CARDS_PER_PLAYER; i++) {
    players[i % CAPSA_PLAYERS].hand.push(deck[i]);
  }

  for (const player of players) {
    player.hand = sortCapsaHand(player.hand, 'rank');
  }

  const timestamp = now();
  const actionLog: ActionLogEntry[] = [
    {
      id: nextCapsaId('log', timestamp),
      type: 'game_start',
      message: `Permainan Capsa Banting dimulai! 52 kartu dibagi rata (13 kartu per pemain).`,
      timestamp,
    },
  ];

  const finishOrder: CapsaFinishRecord[] = [];
  const dragonPlayerIds: string[] = [];

  // Cek instant-win Dragon (13 kartu lengkap 3..2)
  const dragonHolders = players
    .filter((p) => isDragonHand(p.hand))
    .sort((a, b) => {
      const twoA = a.hand.find((c) => c.rank === '2');
      const twoB = b.hand.find((c) => c.rank === '2');
      const suitDiff =
        (twoB ? getCapsaSuitValue(twoB.suit) : 0) -
        (twoA ? getCapsaSuitValue(twoA.suit) : 0);
      if (suitDiff !== 0) return suitDiff;
      return a.seatIndex - b.seatIndex;
    });

  for (const dragonPlayer of dragonHolders) {
    const place = (finishOrder.length + 1) as 1 | 2 | 3 | 4;
    const dragonCards = sortCapsaHand(dragonPlayer.hand, 'rank');
    dragonPlayer.hand = [];
    dragonPlayerIds.push(dragonPlayer.id);
    finishOrder.push({
      playerId: dragonPlayer.id,
      place,
      reason: 'dragon',
    });
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'capsa_dragon',
      actorId: dragonPlayer.id,
      cards: dragonCards,
      comboLabel: 'DRAGON 3–2!',
      message: `🐉 DRAGON! ${dragonPlayer.name} langsung mendapatkan 13 kartu lengkap 3–2 dan otomatis Juara #${place}!`,
      timestamp,
    });
  }

  const remainingActive = players.filter((p) => p.hand.length > 0);
  if (remainingActive.length <= 1) {
    if (remainingActive.length === 1) {
      const last = remainingActive[0];
      finishOrder.push({
        playerId: last.id,
        place: (finishOrder.length + 1) as 1 | 2 | 3 | 4,
        reason: 'last_standing',
        remainingCards: sortCapsaHand(last.hand, 'rank'),
      });
    }
    const winnerIds = finishOrder[0] ? [finishOrder[0].playerId] : [];
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'game_finished',
      message: `Permainan selesai! ${buildFinishSummary(players, finishOrder)}`,
      timestamp,
    });

    return {
      ...state,
      phase: 'finished',
      players,
      completedSets: [],
      hompimpa: null,
      currentTurnPlayerId: null,
      streakCount: 0,
      lastGuessResult: null,
      winnerIds,
      actionLog: trimCapsaLog(actionLog),
      turnNumber: 1,
      activeEvent: null,
      lastEventTurn: 0,
      capsa: {
        tablePlay: null,
        lastPlayPlayerId: null,
        passedPlayerIds: [],
        mustIncludeCard: null,
        trickNumber: 1,
        finishOrder,
        dragonPlayerIds,
        openingThrees: null,
      },
    };
  }

  const pendingPlayerIds = remainingActive
    .filter((p) => p.hand.some((c) => c.rank === '3'))
    .map((p) => p.id);

  if (pendingPlayerIds.length > 0) {
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'system',
      message:
        'Fase pembukaan: semua pemain yang memegang angka 3 wajib menurunkannya dulu. Pemegang 3♠ (Waru) akan jalan duluan!',
      timestamp,
    });

    return {
      ...state,
      phase: 'playing',
      players,
      completedSets: [],
      hompimpa: null,
      currentTurnPlayerId: null,
      streakCount: 0,
      lastGuessResult: null,
      winnerIds: [],
      actionLog: trimCapsaLog(actionLog),
      turnNumber: 1,
      activeEvent: null,
      lastEventTurn: 0,
      capsa: {
        tablePlay: null,
        lastPlayPlayerId: null,
        passedPlayerIds: [],
        mustIncludeCard: null,
        trickNumber: 1,
        finishOrder,
        dragonPlayerIds,
        openingThrees: {
          pendingPlayerIds,
          drops: [],
        },
      },
    };
  }

  const opening = findOpeningPlayerAndCard(players)!;
  actionLog.push({
    id: nextCapsaId('log', timestamp),
    type: 'system',
    actorId: opening.opener.id,
    message: `${opening.opener.name} membuka Putaran #1 secara bebas.`,
    timestamp,
  });

  return {
    ...state,
    phase: 'playing',
    players,
    completedSets: [],
    hompimpa: null,
    currentTurnPlayerId: opening.opener.id,
    streakCount: 0,
    lastGuessResult: null,
    winnerIds: [],
    actionLog: trimCapsaLog(actionLog),
    turnNumber: 1,
    activeEvent: null,
    lastEventTurn: 0,
    capsa: {
      tablePlay: null,
      lastPlayPlayerId: null,
      passedPlayerIds: [],
      mustIncludeCard: null,
      trickNumber: 1,
      finishOrder,
      dragonPlayerIds,
      openingThrees: null,
    },
  };
}

export function applyCapsaDiscardThrees(
  state: ServerGameState,
  actorId: string,
  now: () => number = Date.now
): { state: ServerGameState; cards: Card[]; allCompleted: boolean } {
  if (state.mode !== 'capsa_banting' || !state.capsa) {
    throw new GameRuleError('Permainan ini bukan mode Capsa Banting.');
  }
  if (state.phase !== 'playing') {
    throw new GameRuleError('Permainan tidak sedang berjalan.');
  }
  if (!state.capsa.openingThrees) {
    throw new GameRuleError('Fase buang kartu 3 sudah selesai.');
  }
  if (!state.capsa.openingThrees.pendingPlayerIds.includes(actorId)) {
    throw new GameRuleError('Kamu sudah menurunkan angka 3 atau tidak memegang angka 3.');
  }

  const players = clonePlayers(state.players);
  const actor = players.find((p) => p.id === actorId);
  if (!actor) {
    throw new GameRuleError('Pemain aktif tidak ditemukan.');
  }

  const threes = sortCapsaHand(
    actor.hand.filter((c) => c.rank === '3'),
    'rank'
  );
  actor.hand = sortCapsaHand(
    actor.hand.filter((c) => c.rank !== '3'),
    'rank'
  );

  const capsa = cloneCapsaState(state.capsa);
  const openingThrees = capsa.openingThrees!;
  const timestamp = now();
  const actionLog: ActionLogEntry[] = [...state.actionLog];

  openingThrees.pendingPlayerIds = openingThrees.pendingPlayerIds.filter(
    (id) => id !== actor.id
  );
  openingThrees.drops.push({
    playerId: actor.id,
    cards: threes,
    timestamp,
  });

  actionLog.push({
    id: nextCapsaId('log', timestamp),
    type: 'capsa_discard_threes',
    actorId: actor.id,
    cards: threes,
    comboLabel: 'Buang 3',
    message: `${actor.name} mengeluarkan angka 3 (${formatCapsaCardsList(threes)}).`,
    timestamp,
  });

  if (openingThrees.pendingPlayerIds.length > 0) {
    return {
      cards: threes,
      allCompleted: false,
      state: {
        ...state,
        players,
        actionLog: trimCapsaLog(actionLog),
        capsa,
      },
    };
  }

  const threeSpadesDrop = openingThrees.drops.find((d) =>
    d.cards.some((c) => capsaCardEquals(c, CAPSA_STARTING_CARD))
  );
  const threeSpadesOwner = threeSpadesDrop
    ? players.find((p) => p.id === threeSpadesDrop.playerId && p.hand.length > 0) ?? null
    : null;

  let opener = threeSpadesOwner;
  const openedByThreeSpades = Boolean(opener);
  if (!opener) {
    opener = findOpeningPlayerAndCard(players)?.opener ?? null;
  }

  capsa.openingThrees = null;
  capsa.mustIncludeCard = null;

  if (opener) {
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'system',
      actorId: opener.id,
      message: openedByThreeSpades
        ? `${opener.name} memegang 3♠ (Waru) dan membuka Putaran #1 secara bebas!`
        : `Semua angka 3 telah turun! ${opener.name} membuka Putaran #1 secara bebas.`,
      timestamp,
    });
  }

  return {
    cards: threes,
    allCompleted: true,
    state: {
      ...state,
      players,
      currentTurnPlayerId: opener?.id ?? null,
      actionLog: trimCapsaLog(actionLog),
      capsa,
    },
  };
}

export function applyCapsaPlay(
  state: ServerGameState,
  actorId: string,
  rawCards: readonly Card[],
  now: () => number = Date.now
): { state: ServerGameState; combo: CapsaCombo } {
  if (state.mode !== 'capsa_banting' || !state.capsa) {
    throw new GameRuleError('Permainan ini bukan mode Capsa Banting.');
  }
  if (state.phase !== 'playing') {
    throw new GameRuleError('Permainan tidak sedang berjalan.');
  }
  if (state.capsa.openingThrees !== null) {
    throw new GameRuleError('Tunggu semua pemain mengeluarkan kartu angka 3 terlebih dahulu.');
  }
  if (state.currentTurnPlayerId !== actorId) {
    throw new GameRuleError('Bukan giliran kamu untuk membanting kartu.');
  }

  const players = clonePlayers(state.players);
  const actor = players.find((p) => p.id === actorId);
  if (!actor || actor.hand.length === 0) {
    throw new GameRuleError('Pemain aktif tidak valid atau kartunya sudah habis.');
  }

  const capsa = cloneCapsaState(state.capsa);
  const validation = validateCapsaMove(actor.hand, rawCards, capsa);
  if (!validation.valid || !validation.combo) {
    throw new GameRuleError(validation.error ?? 'Kombinasi kartu tidak valid.');
  }

  const combo = validation.combo;
  const timestamp = now();
  const actionLog: ActionLogEntry[] = [...state.actionLog];

  // Hapus kartu yang dibanting dari tangan pemain
  const playedKeys = new Set(combo.cards.map(capsaCardKey));
  actor.hand = sortCapsaHand(
    actor.hand.filter((card) => !playedKeys.has(capsaCardKey(card))),
    'rank'
  );

  const tablePlay: CapsaTablePlay = {
    id: nextCapsaId('capsa_play', timestamp),
    playerId: actor.id,
    combo,
    timestamp,
  };
  capsa.tablePlay = tablePlay;
  capsa.lastPlayPlayerId = actor.id;
  capsa.mustIncludeCard = null;

  const cardsText = formatCapsaCardsList(combo.cards);
  if (combo.kind === 'bomb') {
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'capsa_bomb',
      actorId: actor.id,
      cards: combo.cards,
      comboLabel: combo.label,
      message: `💣 ${actor.name} MENGEBOM meja dengan ${combo.label} (${cardsText})!`,
      timestamp,
    });
  } else {
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'capsa_play',
      actorId: actor.id,
      cards: combo.cards,
      comboLabel: combo.label,
      message: `${actor.name} membanting ${combo.label} (${cardsText}).`,
      timestamp,
    });
  }

  // Cek apakah pemain baru saja menghabiskan seluruh kartunya
  if (actor.hand.length === 0) {
    const place = (capsa.finishOrder.length + 1) as 1 | 2 | 3 | 4;
    capsa.finishOrder.push({
      playerId: actor.id,
      place,
      reason: 'empty_hand',
    });
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'capsa_finish',
      actorId: actor.id,
      message: `🏆 ${actor.name} menghabiskan semua kartu dan meraih Juara #${place}!`,
      timestamp,
    });
  }

  // Cek apakah tersisa <= 1 pemain aktif -> game selesai!
  const remainingActive = players.filter((p) => p.hand.length > 0);
  if (remainingActive.length <= 1) {
    if (remainingActive.length === 1) {
      const loser = remainingActive[0];
      capsa.finishOrder.push({
        playerId: loser.id,
        place: (capsa.finishOrder.length + 1) as 1 | 2 | 3 | 4,
        reason: 'last_standing',
        remainingCards: sortCapsaHand(loser.hand, 'rank'),
      });
    }

    const winnerIds = capsa.finishOrder[0] ? [capsa.finishOrder[0].playerId] : [];
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'game_finished',
      message: `Permainan selesai! ${buildFinishSummary(players, capsa.finishOrder)}`,
      timestamp,
    });

    return {
      combo,
      state: {
        ...state,
        phase: 'finished',
        players,
        currentTurnPlayerId: null,
        winnerIds,
        actionLog: trimCapsaLog(actionLog),
        turnNumber: state.turnNumber + 1,
        capsa,
      },
    };
  }

  // Cari pemain aktif berikutnya searah jarum jam yang belum Pass pada putaran ini
  const excluded = new Set<string>([...capsa.passedPlayerIds, actor.id]);
  const nextEligible = findNextActivePlayerClockwise(players, actor.id, excluded);

  let nextTurnPlayerId: string | null;
  if (nextEligible) {
    nextTurnPlayerId = nextEligible.id;
  } else {
    // Tidak ada lawan aktif lain yang belum Pass -> putaran langsung reset!
    capsa.tablePlay = null;
    capsa.passedPlayerIds = [];
    capsa.lastPlayPlayerId = null;
    capsa.trickNumber += 1;

    const controller =
      actor.hand.length > 0
        ? actor
        : findNextActivePlayerClockwise(players, actor.id);
    nextTurnPlayerId = controller?.id ?? null;

    if (controller) {
      actionLog.push({
        id: nextCapsaId('log', timestamp),
        type: 'capsa_trick_reset',
        actorId: controller.id,
        message: `Putaran selesai! ${controller.name} bebas membuka kombo baru.`,
        timestamp,
      });
    }
  }

  return {
    combo,
    state: {
      ...state,
      players,
      currentTurnPlayerId: nextTurnPlayerId,
      actionLog: trimCapsaLog(actionLog),
      turnNumber: state.turnNumber + 1,
      capsa,
    },
  };
}

export function applyCapsaPass(
  state: ServerGameState,
  actorId: string,
  now: () => number = Date.now
): { state: ServerGameState; trickReset: boolean } {
  if (state.mode !== 'capsa_banting' || !state.capsa) {
    throw new GameRuleError('Permainan ini bukan mode Capsa Banting.');
  }
  if (state.phase !== 'playing') {
    throw new GameRuleError('Permainan tidak sedang berjalan.');
  }
  if (state.capsa.openingThrees !== null) {
    throw new GameRuleError('Tunggu semua pemain mengeluarkan kartu angka 3 terlebih dahulu.');
  }
  if (state.currentTurnPlayerId !== actorId) {
    throw new GameRuleError('Bukan giliran kamu.');
  }
  if (!state.capsa.tablePlay) {
    throw new GameRuleError(
      'Meja sedang kosong. Kamu memegang kontrol dan wajib mengeluarkan kartu.'
    );
  }
  if (state.capsa.passedPlayerIds.includes(actorId)) {
    throw new GameRuleError('Kamu sudah Pass pada putaran ini.');
  }

  const players = clonePlayers(state.players);
  const actor = players.find((p) => p.id === actorId);
  if (!actor || actor.hand.length === 0) {
    throw new GameRuleError('Pemain aktif tidak valid.');
  }

  const capsa = cloneCapsaState(state.capsa);
  const timestamp = now();
  const actionLog: ActionLogEntry[] = [...state.actionLog];

  capsa.passedPlayerIds.push(actor.id);
  actionLog.push({
    id: nextCapsaId('log', timestamp),
    type: 'capsa_pass',
    actorId: actor.id,
    message: `${actor.name} memilih Pass.`,
    timestamp,
  });

  const lastPlayerId = capsa.lastPlayPlayerId;
  const excluded = new Set<string>(capsa.passedPlayerIds);
  if (lastPlayerId) excluded.add(lastPlayerId);

  const nextEligible = findNextActivePlayerClockwise(players, actor.id, excluded);
  if (nextEligible) {
    return {
      trickReset: false,
      state: {
        ...state,
        players,
        currentTurnPlayerId: nextEligible.id,
        actionLog: trimCapsaLog(actionLog),
        turnNumber: state.turnNumber + 1,
        capsa,
      },
    };
  }

  // Semua pemain aktif selain lastPlayPlayerId sudah Pass -> putaran reset!
  const lastOwner = lastPlayerId
    ? players.find((p) => p.id === lastPlayerId) ?? null
    : null;
  const controller =
    lastOwner && lastOwner.hand.length > 0
      ? lastOwner
      : lastPlayerId
        ? findNextActivePlayerClockwise(players, lastPlayerId)
        : findNextActivePlayerClockwise(players, actor.id);

  capsa.tablePlay = null;
  capsa.passedPlayerIds = [];
  capsa.lastPlayPlayerId = null;
  capsa.trickNumber += 1;

  if (controller) {
    actionLog.push({
      id: nextCapsaId('log', timestamp),
      type: 'capsa_trick_reset',
      actorId: controller.id,
      message:
        lastOwner && lastOwner.id === controller.id
          ? `Semua lawan Pass! ${controller.name} menang putaran dan bebas buka kombo baru.`
          : `Semua pemain Pass! Kontrol berpindah ke ${controller.name} untuk buka kombo baru.`,
      timestamp,
    });
  }

  return {
    trickReset: true,
    state: {
      ...state,
      players,
      currentTurnPlayerId: controller?.id ?? null,
      actionLog: trimCapsaLog(actionLog),
      turnNumber: state.turnNumber + 1,
      capsa,
    },
  };
}
