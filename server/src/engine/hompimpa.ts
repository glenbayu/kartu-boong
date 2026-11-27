import {
  HOMPIMPA_CHOICES,
  HOMPIMPA_LABELS,
  SUIT_CHOICE_LABELS,
  SUIT_CHOICES,
} from '../../../shared/constants.js';
import type {
  HompimpaChoice,
  HompimpaMode,
  HompimpaOrSuitChoice,
  HompimpaRoundRecord,
  ServerHompimpaState,
  SuitChoice,
} from '../../../shared/types.js';

export function createHompimpaState(playerIds: readonly string[]): ServerHompimpaState {
  const contenders = [...playerIds];
  if (contenders.length === 1) {
    return {
      roundNumber: 1,
      mode: 'suit',
      contenders,
      eliminatedIds: [],
      pendingChoices: {},
      lastRound: null,
      history: [],
      winnerId: contenders[0],
    };
  }

  return {
    roundNumber: 1,
    mode: contenders.length === 2 ? 'suit' : 'hompimpa',
    contenders,
    eliminatedIds: [],
    pendingChoices: {},
    lastRound: null,
    history: [],
    winnerId: null,
  };
}

export function isValidHompimpaChoice(
  mode: HompimpaMode,
  choice: string
): choice is HompimpaOrSuitChoice {
  if (mode === 'hompimpa') {
    return (HOMPIMPA_CHOICES as readonly string[]).includes(choice);
  }
  return (SUIT_CHOICES as readonly string[]).includes(choice);
}

function suitBeats(a: SuitChoice, b: SuitChoice): boolean {
  return (
    (a === 'batu' && b === 'gunting') ||
    (a === 'gunting' && b === 'kertas') ||
    (a === 'kertas' && b === 'batu')
  );
}

export function resolveHompimpaRound(
  hompimpa: ServerHompimpaState,
  playerNames: ReadonlyMap<string, string>
): { state: ServerHompimpaState; roundRecord: HompimpaRoundRecord } {
  const nameOf = (id: string) => playerNames.get(id) ?? id;
  const choices: Record<string, HompimpaOrSuitChoice> = {};
  for (const id of hompimpa.contenders) {
    const choice = hompimpa.pendingChoices[id];
    if (!choice) {
      throw new Error(`Pilihan pemain ${nameOf(id)} belum lengkap.`);
    }
    choices[id] = choice;
  }

  if (hompimpa.mode === 'hompimpa') {
    const putihIds = hompimpa.contenders.filter((id) => (choices[id] as HompimpaChoice) === 'putih');
    const hitamIds = hompimpa.contenders.filter((id) => (choices[id] as HompimpaChoice) === 'hitam');

    const isTie =
      putihIds.length === 0 ||
      hitamIds.length === 0 ||
      putihIds.length === hitamIds.length;

    if (isTie) {
      let summary: string;
      if (putihIds.length === 0) {
        summary = `Ronde ${hompimpa.roundNumber} (Hompimpa): Semua memilih ${HOMPIMPA_LABELS.hitam} — seri, ulangi!`;
      } else if (hitamIds.length === 0) {
        summary = `Ronde ${hompimpa.roundNumber} (Hompimpa): Semua memilih ${HOMPIMPA_LABELS.putih} — seri, ulangi!`;
      } else {
        summary = `Ronde ${hompimpa.roundNumber} (Hompimpa): Seri (${putihIds.length} ${HOMPIMPA_LABELS.putih} vs ${hitamIds.length} ${HOMPIMPA_LABELS.hitam}) — ulangi!`;
      }

      const roundRecord: HompimpaRoundRecord = {
        roundNumber: hompimpa.roundNumber,
        mode: 'hompimpa',
        contenders: [...hompimpa.contenders],
        choices,
        outcome: 'tie',
        eliminatedIds: [],
        survivingIds: [...hompimpa.contenders],
        summary,
      };

      return {
        roundRecord,
        state: {
          ...hompimpa,
          roundNumber: hompimpa.roundNumber + 1,
          pendingChoices: {},
          lastRound: roundRecord,
          history: [...hompimpa.history, roundRecord],
        },
      };
    }

    const minorityIds = putihIds.length < hitamIds.length ? putihIds : hitamIds;
    const majorityIds = putihIds.length < hitamIds.length ? hitamIds : putihIds;
    const minorityLabel =
      putihIds.length < hitamIds.length ? HOMPIMPA_LABELS.putih : HOMPIMPA_LABELS.hitam;
    const eliminatedNames = minorityIds.map(nameOf).join(', ');

    if (majorityIds.length === 1) {
      const winnerId = majorityIds[0];
      const roundRecord: HompimpaRoundRecord = {
        roundNumber: hompimpa.roundNumber,
        mode: 'hompimpa',
        contenders: [...hompimpa.contenders],
        choices,
        outcome: 'winner',
        eliminatedIds: [...minorityIds],
        survivingIds: [...majorityIds],
        winnerId,
        summary: `Ronde ${hompimpa.roundNumber} (Hompimpa): Minoritas (${minorityLabel}: ${eliminatedNames}) tereliminasi. ${nameOf(winnerId)} menjadi pemain pertama!`,
      };

      return {
        roundRecord,
        state: {
          ...hompimpa,
          contenders: [...majorityIds],
          eliminatedIds: [...hompimpa.eliminatedIds, ...minorityIds],
          pendingChoices: {},
          lastRound: roundRecord,
          history: [...hompimpa.history, roundRecord],
          winnerId,
        },
      };
    }

    const nextMode: HompimpaMode = majorityIds.length === 2 ? 'suit' : 'hompimpa';
    const nextHint =
      nextMode === 'suit'
        ? 'Tersisa 2 pemain — lanjut ke Suit (Batu/Gunting/Kertas)!'
        : `Tersisa ${majorityIds.length} pemain.`;

    const roundRecord: HompimpaRoundRecord = {
      roundNumber: hompimpa.roundNumber,
      mode: 'hompimpa',
      contenders: [...hompimpa.contenders],
      choices,
      outcome: 'eliminated',
      eliminatedIds: [...minorityIds],
      survivingIds: [...majorityIds],
      summary: `Ronde ${hompimpa.roundNumber} (Hompimpa): ${putihIds.length} ${HOMPIMPA_LABELS.putih} vs ${hitamIds.length} ${HOMPIMPA_LABELS.hitam}. Minoritas (${minorityLabel}) tereliminasi: ${eliminatedNames}. ${nextHint}`,
    };

    return {
      roundRecord,
      state: {
        ...hompimpa,
        roundNumber: hompimpa.roundNumber + 1,
        mode: nextMode,
        contenders: [...majorityIds],
        eliminatedIds: [...hompimpa.eliminatedIds, ...minorityIds],
        pendingChoices: {},
        lastRound: roundRecord,
        history: [...hompimpa.history, roundRecord],
      },
    };
  }

  // Suit mode (2 contenders)
  const [p1, p2] = hompimpa.contenders;
  const c1 = choices[p1] as SuitChoice;
  const c2 = choices[p2] as SuitChoice;

  if (c1 === c2) {
    const roundRecord: HompimpaRoundRecord = {
      roundNumber: hompimpa.roundNumber,
      mode: 'suit',
      contenders: [p1, p2],
      choices,
      outcome: 'tie',
      eliminatedIds: [],
      survivingIds: [p1, p2],
      summary: `Ronde ${hompimpa.roundNumber} (Suit): Seri! ${nameOf(p1)} dan ${nameOf(p2)} sama-sama memilih ${SUIT_CHOICE_LABELS[c1]} — ulangi Suit!`,
    };

    return {
      roundRecord,
      state: {
        ...hompimpa,
        roundNumber: hompimpa.roundNumber + 1,
        mode: 'suit',
        pendingChoices: {},
        lastRound: roundRecord,
        history: [...hompimpa.history, roundRecord],
      },
    };
  }

  const p1Wins = suitBeats(c1, c2);
  const winnerId = p1Wins ? p1 : p2;
  const loserId = p1Wins ? p2 : p1;
  const winnerChoice = p1Wins ? c1 : c2;
  const loserChoice = p1Wins ? c2 : c1;

  const roundRecord: HompimpaRoundRecord = {
    roundNumber: hompimpa.roundNumber,
    mode: 'suit',
    contenders: [p1, p2],
    choices,
    outcome: 'winner',
    eliminatedIds: [loserId],
    survivingIds: [winnerId],
    winnerId,
    summary: `Ronde ${hompimpa.roundNumber} (Suit): ${nameOf(winnerId)} (${SUIT_CHOICE_LABELS[winnerChoice]}) mengalahkan ${nameOf(loserId)} (${SUIT_CHOICE_LABELS[loserChoice]}). ${nameOf(winnerId)} menjadi pemain pertama!`,
  };

  return {
    roundRecord,
    state: {
      ...hompimpa,
      contenders: [winnerId],
      eliminatedIds: [...hompimpa.eliminatedIds, loserId],
      pendingChoices: {},
      lastRound: roundRecord,
      history: [...hompimpa.history, roundRecord],
      winnerId,
    },
  };
}
