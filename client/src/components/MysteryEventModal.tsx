import { useEffect, useRef, useState } from 'react';
import { Clock, Sparkles, Target } from 'lucide-react';
import { RANK_META, SUIT_META, SUITS } from '@shared/constants';
import type { ClientGameState, Suit } from '@shared/types';

interface MysteryEventModalProps {
  state: ClientGameState;
  compactLandscape?: boolean;
  onSubmit: (suit: Suit) => Promise<boolean>;
}

export function MysteryEventModal({
  state,
  compactLandscape = false,
  onSubmit,
}: MysteryEventModalProps) {
  const event = state.activeEvent;
  const [submitting, setSubmitting] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Sinkronkan jam client dengan `serverNow` dari setiap state baru,
  // supaya hitung mundur tetap akurat walau jam perangkat berbeda.
  const anchorRef = useRef<{ serverNow: number; clientAt: number } | null>(null);
  if (!anchorRef.current || anchorRef.current.serverNow !== state.serverNow) {
    anchorRef.current = { serverNow: state.serverNow, clientAt: Date.now() };
  }

  const eventId = event?.id ?? null;
  useEffect(() => {
    if (!eventId) return;
    setSubmitting(false);
    const timer = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(timer);
  }, [eventId]);

  if (!event) return null;

  const eventPlayer = state.players.find((p) => p.id === event.eventPlayerId);
  const isMine = state.meId !== null && state.meId === event.eventPlayerId;
  const anchor = anchorRef.current ?? { serverNow: state.serverNow, clientAt: Date.now() };
  const serverNowEstimate = anchor.serverNow + (now - anchor.clientAt);
  const remainingMs = Math.max(0, event.expiresAt - serverNowEstimate);
  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / Math.max(1, event.timeoutMs)));
  const urgent = remainingMs <= 5000;

  const ownedSuits = new Set<Suit>(
    isMine
      ? state.myHand.filter((card) => card.rank === event.rank).map((card) => card.suit)
      : []
  );

  const handlePick = async (suit: Suit) => {
    if (!isMine || submitting) return;
    setSubmitting(true);
    const ok = await onSubmit(suit);
    if (!ok) setSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0b1f16]/80 px-3 py-4 backdrop-blur-sm">
      <div
        className={`relative w-full overflow-hidden rounded-2xl border-2 border-[#c89635] bg-[#fbf6e8] shadow-2xl ${
          compactLandscape ? 'max-w-lg' : 'max-w-md sm:max-w-lg'
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#e2d4b7] bg-[#1f533b] px-3 py-2 text-[#faf5ea]">
          <div className="flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-[#f0cc78]" />
            <span className="font-display text-sm font-extrabold tracking-wide">
              Kartu Misterius
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-extrabold ${
              urgent ? 'bg-[#b52b27] text-[#fff5f4]' : 'bg-[#123123] text-[#cde0d4]'
            }`}
          >
            <Clock className="h-3 w-3" />
            {secondsLeft}s
          </span>
        </div>

        <div className={`px-4 ${compactLandscape ? 'py-2.5' : 'py-4'}`}>
          <p className="text-center text-[11px] font-bold tracking-wider text-[#8a7c65] uppercase">
            {isMine ? 'Kesempatanmu!' : `Kartu untuk ${eventPlayer?.name ?? 'pemain'}`}
          </p>

          <div className="mt-2 flex items-center justify-center gap-4">
            <div
              className={`relative flex shrink-0 flex-col items-center justify-between rounded-xl border-2 border-[#cfc0a2] bg-[#fffdf7] shadow-lg ${
                compactLandscape ? 'h-[104px] w-[72px] p-1.5' : 'h-[136px] w-[94px] p-2'
              }`}
            >
              <span className="self-start font-display text-lg font-extrabold leading-none text-[#1f1a14]">
                {event.rank}
              </span>
              <span
                className={`font-display font-black leading-none text-[#8a7c65] ${
                  compactLandscape ? 'text-3xl' : 'text-4xl'
                }`}
              >
                ?
              </span>
              <span className="rotate-180 self-end font-display text-lg font-extrabold leading-none text-[#1f1a14]">
                {event.rank}
              </span>
              <span className="absolute inset-x-0 bottom-0 h-1 bg-[#c89635]/70" />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-bold text-[#5b5040]">Angka yang terbuka</p>
              <p className="font-display text-2xl font-black text-[#1f1a14]">
                {RANK_META[event.rank].name}
              </p>
              <p className="mt-1 inline-flex items-center gap-1 rounded-md border border-[#d7c9af] bg-[#efe6d2] px-1.5 py-0.5 text-[10px] font-bold text-[#5b5040]">
                <Target className="h-3 w-3" />
                Tebak simbolnya
              </p>
            </div>
          </div>

          <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#e2d4b7]">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ${
                urgent ? 'bg-[#b52b27]' : 'bg-[#c89635]'
              }`}
              style={{ width: `${progress * 100}%` }}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {SUITS.map((suit) => {
              const meta = SUIT_META[suit];
              const isOwned = ownedSuits.has(suit);
              const disabled = !isMine || submitting || isOwned;
              return (
                <button
                  key={suit}
                  type="button"
                  disabled={disabled}
                  onClick={() => void handlePick(suit)}
                  className={`flex items-center justify-between gap-2 rounded-xl border-2 px-2.5 py-2 text-left transition ${
                    disabled
                      ? 'cursor-not-allowed border-[#ddd0b6] bg-[#f2ebda] opacity-70'
                      : 'cursor-pointer border-[#cbb89a] bg-[#fffdf7] hover:border-[#1f533b] hover:bg-white active:scale-[0.98]'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span
                      className={`text-xl leading-none ${
                        meta.color === 'red' ? 'text-[#b91c1c]' : 'text-[#1f1a14]'
                      }`}
                    >
                      {meta.symbol}
                    </span>
                    <span className="text-xs font-extrabold text-[#1f1a14]">{meta.name}</span>
                  </span>
                  {isOwned && isMine && (
                    <span className="text-[9px] font-bold text-[#8a7c65]">kamu pegang</span>
                  )}
                </button>
              );
            })}
          </div>

          <p className="mt-3 text-center text-[10px] font-semibold leading-snug text-[#8a7c65]">
            {isMine
              ? 'Benar = kartu langsung kamu ambil. Salah atau kehabisan waktu = kartu tetap di lawan.'
              : 'Meja ditahan sebentar sampai pemain ini menjawab.'}
          </p>
        </div>
      </div>
    </div>
  );
}
