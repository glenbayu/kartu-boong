import { useState } from 'react';
import { CheckCircle2, Clock, FileText, Hand, Scissors, Shield } from 'lucide-react';
import { HOMPIMPA_LABELS, SUIT_CHOICE_LABELS } from '@shared/constants';
import type {
  ClientGameState,
  HompimpaChoice,
  HompimpaOrSuitChoice,
  SuitChoice,
} from '@shared/types';

interface HompimpaModalProps {
  state: ClientGameState;
  compactLandscape?: boolean;
  onSubmitChoice: (choice: HompimpaOrSuitChoice) => Promise<boolean>;
}

function formatChoiceLabel(choice: HompimpaOrSuitChoice): string {
  if (choice === 'putih' || choice === 'hitam') {
    return HOMPIMPA_LABELS[choice];
  }
  return SUIT_CHOICE_LABELS[choice];
}

export function HompimpaModal({
  state,
  compactLandscape = false,
  onSubmitChoice,
}: HompimpaModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const hompimpa = state.hompimpa;
  if (!hompimpa) return null;

  const isContender = state.meId ? hompimpa.contenders.includes(state.meId) : false;
  const hasSubmitted = Boolean(hompimpa.myChoice);
  const nameOf = (id: string) =>
    state.players.find((p) => p.id === id)?.name ?? id;

  const handlePick = async (choice: HompimpaOrSuitChoice) => {
    if (submitting || hasSubmitted || !isContender) return;
    setSubmitting(true);
    await onSubmitChoice(choice);
    setSubmitting(false);
  };

  const suitOptions: Array<{
    id: SuitChoice;
    label: string;
    hint: string;
    icon: typeof Shield;
  }> = [
    { id: 'batu', label: 'Batu', hint: 'Kalahkan Gunting', icon: Shield },
    { id: 'gunting', label: 'Gunting', hint: 'Kalahkan Kertas', icon: Scissors },
    { id: 'kertas', label: 'Kertas', hint: 'Kalahkan Batu', icon: FileText },
  ];

  const hompimpaOptions: Array<{
    id: HompimpaChoice;
    label: string;
    hint: string;
    style: string;
  }> = [
    {
      id: 'putih',
      label: 'Putih',
      hint: 'Telapak Tangan',
      style:
        'border-[#c4b498] bg-[#fffdf7] text-[#1f1a14] shadow-[0_4px_0_#bdb096] hover:bg-white active:translate-y-0.5 active:shadow-[0_1px_0_#bdb096]',
    },
    {
      id: 'hitam',
      label: 'Hitam',
      hint: 'Punggung Tangan',
      style:
        'border-[#14110e] bg-[#29231e] text-[#faf5ea] shadow-[0_4px_0_#120f0c] hover:bg-[#362e27] active:translate-y-0.5 active:shadow-[0_1px_0_#120f0c]',
    },
  ];

  if (compactLandscape) {
    return (
      <section className="paper-sheet flex min-w-0 items-center justify-between gap-3 rounded-xl border-2 border-[#c89635] px-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded border border-[#c89635]/60 bg-[#f6e5bc] px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-[#6e4909]">
              {hompimpa.mode === 'hompimpa'
                ? `Hompimpa R${hompimpa.roundNumber}`
                : `Suit R${hompimpa.roundNumber}`}
            </span>
            <h2 className="font-display text-xs font-extrabold text-[#1f1a14]">
              {hompimpa.mode === 'hompimpa' ? 'Pilih Putih / Hitam' : 'Suit Penentuan'}
            </h2>
          </div>

          <div className="mt-1 flex flex-wrap gap-1">
            {hompimpa.contenders.map((id) => {
              const submitted = hompimpa.submittedPlayerIds.includes(id);
              return (
                <span
                  key={id}
                  className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
                    submitted
                      ? 'border-[#1f533b]/40 bg-[#e2f2e9] text-[#174630]'
                      : 'border-[#d3c4a7] bg-[#fffdf7] text-[#4b4030]'
                  }`}
                >
                  {submitted ? '✓' : '…'} {nameOf(id)}
                </span>
              );
            })}
          </div>

          {hompimpa.lastRound && (
            <p className="mt-1 truncate text-[10px] font-medium text-[#5c503f]">
              {hompimpa.lastRound.summary}
            </p>
          )}
        </div>

        <div className="shrink-0">
          {isContender ? (
            hasSubmitted ? (
              <div className="rounded-lg border border-[#1f533b]/35 bg-[#e6f3eb] px-3 py-2 text-center text-[11px] font-bold text-[#174630]">
                Terkunci: {hompimpa.myChoice ? formatChoiceLabel(hompimpa.myChoice) : ''}
              </div>
            ) : hompimpa.mode === 'hompimpa' ? (
              <div className="flex gap-2">
                {hompimpaOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handlePick(opt.id)}
                    className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 px-4 py-2 transition disabled:opacity-50 ${opt.style}`}
                  >
                    <Hand className="h-4 w-4" />
                    <span className="font-display text-xs font-extrabold">{opt.label}</span>
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex gap-1.5">
                {suitOptions.map((opt) => {
                  const Icon = opt.icon;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => handlePick(opt.id)}
                      className="btn-paper flex cursor-pointer flex-col items-center justify-center rounded-lg px-2.5 py-2 disabled:opacity-50"
                    >
                      <Icon className="h-4 w-4 text-[#b52b27]" />
                      <span className="font-display text-[11px] font-extrabold text-[#1f1a14]">
                        {opt.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <span className="rounded-lg bg-[#ebe2ce] px-2.5 py-1.5 text-[10px] font-semibold text-[#5c503f]">
              Gugur • Menunggu...
            </span>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      className="paper-sheet relative rounded-2xl border-2 border-[#c89635] p-3.5 sm:p-4"
    >
      <div className="pointer-events-none absolute inset-1.5 rounded-xl border border-[#dfd3bc]" />

      <div className="relative">
        <div
          className={`flex flex-wrap items-center justify-between gap-1 border-b border-[#dfd3bc] ${
            compactLandscape ? 'mb-2 pb-1.5' : 'mb-2.5 pb-2'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-block rounded border border-[#c89635]/60 bg-[#f6e5bc] px-1.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#6e4909]">
              {hompimpa.mode === 'hompimpa'
                ? `Hompimpa R${hompimpa.roundNumber}`
                : `Suit R${hompimpa.roundNumber}`}
            </span>
            <h2
              className={`font-display font-extrabold text-[#1f1a14] ${
                compactLandscape ? 'text-sm' : 'text-base sm:text-xl'
              }`}
            >
              {hompimpa.mode === 'hompimpa'
                ? 'Hompimpa Alaium Gambreng!'
                : 'Suit Pemain Pertama'}
            </h2>
          </div>
          {!compactLandscape && (
            <p className="w-full text-[11px] text-[#6a5e4b]">
              {hompimpa.mode === 'hompimpa'
                ? 'Pilih Putih atau Hitam. Kelompok minoritas tereliminasi sampai tersisa 2 pemain.'
                : 'Tersisa 2 pemain. Pilih Batu, Gunting, atau Kertas untuk menentukan siapa menebak pertama.'}
            </p>
          )}
        </div>

        {/* Contender Status Chips */}
        <div className={`flex flex-wrap gap-1.5 ${compactLandscape ? 'mb-2' : 'mb-2.5'}`}>
          {hompimpa.contenders.map((id) => {
            const submitted = hompimpa.submittedPlayerIds.includes(id);
            const isMe = id === state.meId;
            return (
              <div
                key={id}
                className={`inline-flex items-center gap-1 rounded-md border font-bold ${
                  compactLandscape ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
                } ${
                  submitted
                    ? 'border-[#1f533b]/40 bg-[#e2f2e9] text-[#174630]'
                    : 'border-[#d3c4a7] bg-[#fffdf7] text-[#4b4030]'
                }`}
              >
                {submitted ? (
                  <CheckCircle2 className="h-3 w-3 text-[#1f533b]" />
                ) : (
                  <Clock className="h-3 w-3 animate-pulse text-[#b47c18]" />
                )}
                <span>
                  {nameOf(id)}
                  {isMe ? ' (Kamu)' : ''}
                </span>
              </div>
            );
          })}

          {hompimpa.eliminatedIds.map((id) => (
            <div
              key={id}
              className={`inline-flex items-center rounded-md border border-[#ddd0b8] bg-[#ebe2ce] font-medium text-[#8a7d69] line-through ${
                compactLandscape ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
              }`}
            >
              {nameOf(id)}
            </div>
          ))}
        </div>

        {/* Choice Buttons */}
        {isContender ? (
          hasSubmitted ? (
            <div
              className={`rounded-xl border border-[#1f533b]/35 bg-[#e6f3eb] text-center ${
                compactLandscape ? 'p-2' : 'p-3'
              }`}
            >
              <p className={`font-bold text-[#174630] ${compactLandscape ? 'text-xs' : 'text-sm'}`}>
                Pilihanmu terkunci:{' '}
                <span className="rounded bg-[#1f533b] px-2 py-0.5 text-[#faf5ea]">
                  {hompimpa.myChoice ? formatChoiceLabel(hompimpa.myChoice) : ''}
                </span>
              </p>
              <p className="mt-0.5 text-[11px] text-[#4a6656]">
                Menunggu peserta lain membuka pilihannya...
              </p>
            </div>
          ) : hompimpa.mode === 'hompimpa' ? (
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {hompimpaOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePick(opt.id)}
                  className={`flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 transition disabled:opacity-50 ${
                    compactLandscape ? 'px-2.5 py-2' : 'px-3 py-3 sm:py-3.5'
                  } ${opt.style}`}
                >
                  <Hand className={compactLandscape ? 'h-4 w-4' : 'h-5 w-5'} />
                  <span
                    className={`font-display font-extrabold ${
                      compactLandscape ? 'text-sm' : 'text-lg'
                    }`}
                  >
                    {opt.label}
                  </span>
                  <span className="text-[10px] opacity-75 sm:text-[11px]">{opt.hint}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
              {suitOptions.map((opt) => {
                const Icon = opt.icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => handlePick(opt.id)}
                    className={`btn-paper flex cursor-pointer flex-col items-center justify-center rounded-xl disabled:opacity-50 ${
                      compactLandscape ? 'gap-0.5 px-2 py-2' : 'gap-1 px-2 py-3 sm:py-3.5'
                    }`}
                  >
                    <Icon className={compactLandscape ? 'h-4 w-4 text-[#b52b27]' : 'h-5 w-5 text-[#b52b27]'} />
                    <span
                      className={`font-display font-extrabold text-[#1f1a14] ${
                        compactLandscape ? 'text-xs' : 'text-sm sm:text-base'
                      }`}
                    >
                      {opt.label}
                    </span>
                    {!compactLandscape && (
                      <span className="text-[10px] text-[#6a5e4b]">{opt.hint}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )
        ) : (
          <div className="paper-inset rounded-xl border border-[#d6c8ad] p-2.5 text-center text-xs font-medium text-[#5c503f]">
            Kamu gugur di ronde sebelumnya. Menunggu pemenang Hompimpa...
          </div>
        )}

        {/* Last Round Tally Slip */}
        {hompimpa.lastRound && (
          <div
            className={`paper-inset rounded-xl border border-[#d6c8ad] ${
              compactLandscape ? 'mt-2 p-2' : 'mt-2.5 px-3 py-2'
            }`}
          >
            <p className={`font-semibold text-[#1f1a14] ${compactLandscape ? 'text-[11px]' : 'text-xs'}`}>
              {hompimpa.lastRound.summary}
            </p>
            {!compactLandscape && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {hompimpa.lastRound.contenders.map((id) => {
                  const choice = hompimpa.lastRound!.choices[id];
                  const wasEliminated = hompimpa.lastRound!.eliminatedIds.includes(id);
                  return (
                    <span
                      key={id}
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] ${
                        wasEliminated
                          ? 'border-[#b52b27]/40 bg-[#fae8e6] text-[#8a1c19]'
                          : 'border-[#d0c1a4] bg-[#fffdf7] text-[#2b2218]'
                      }`}
                    >
                      <span className="font-semibold">{nameOf(id)}:</span>
                      <span className="font-extrabold">
                        {choice ? formatChoiceLabel(choice) : '-'}
                      </span>
                      {wasEliminated && (
                        <span className="text-[9px] font-bold uppercase">(Gugur)</span>
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
