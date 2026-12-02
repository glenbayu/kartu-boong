import { useState, type FormEvent, type ReactNode } from 'react';
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Flame,
  GraduationCap,
  Layers,
  LogIn,
  PlusCircle,
  RefreshCw,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  GAME_MODE_META,
  GAME_MODES,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from '@shared/constants';
import { validatePlayerName } from '@shared/playerName';
import type { GameModeId, RoomSummary, ServerUrlsInfo } from '@shared/types';
import { readStoredPlayerName } from '../hooks/useGameSocket';

interface HomeScreenProps {
  connected: boolean;
  rooms: RoomSummary[];
  serverUrls: ServerUrlsInfo;
  compactLandscape?: boolean;
  mobileControls?: ReactNode;
  onCreateRoom: (
    playerName: string,
    initialBots?: number,
    mode?: GameModeId
  ) => Promise<boolean>;
  onJoinRoom: (roomCode: string, playerName: string) => Promise<boolean>;
  onRefreshRooms: () => void;
  onStartTutorial: () => void;
}

const HERO_CARDS = [
  { rank: 'A', suit: '♠', red: false, rotate: '-rotate-12', shift: 'translate-y-2' },
  { rank: 'K', suit: '♥', red: true, rotate: '-rotate-4', shift: '-translate-y-0.5' },
  { rank: 'Q', suit: '♦', red: true, rotate: 'rotate-4', shift: '-translate-y-0.5' },
  { rank: 'J', suit: '♣', red: false, rotate: 'rotate-12', shift: 'translate-y-2' },
] as const;

export function HomeScreen({
  connected,
  rooms,
  serverUrls,
  compactLandscape = false,
  mobileControls,
  onCreateRoom,
  onJoinRoom,
  onRefreshRooms,
  onStartTutorial,
}: HomeScreenProps) {
  const [playerName, setPlayerName] = useState(() => readStoredPlayerName());
  const [selectedMode, setSelectedMode] = useState<GameModeId>('classic');
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);

  const openLobbyRooms = rooms.filter((r) => r.phase === 'lobby');
  const modeMeta = GAME_MODE_META[selectedMode];

  const validateName = (): string | null => {
    const trimmed = playerName.trim();
    if (!trimmed) {
      setLocalError('Tulis nama pemainmu dulu sebelum duduk di meja.');
      return null;
    }
    const { name, error } = validatePlayerName(trimmed);
    if (error) {
      setLocalError(error);
      return null;
    }
    setLocalError(null);
    return name;
  };

  const handleCreateLan = async () => {
    const name = validateName();
    if (!name) return;
    setBusy(true);
    await onCreateRoom(name, 0, selectedMode);
    setBusy(false);
  };

  const handleQuickBot = async () => {
    const name = validateName();
    if (!name) return;
    setBusy(true);
    await onCreateRoom(name, 3, selectedMode);
    setBusy(false);
  };

  const handleJoinByCode = async (e: FormEvent) => {
    e.preventDefault();
    const name = validateName();
    if (!name) return;
    const code = roomCode.trim().toUpperCase();
    if (!code) {
      setLocalError('Masukkan kode room yang ingin dimasuki.');
      return;
    }
    setBusy(true);
    await onJoinRoom(code, name);
    setBusy(false);
  };

  const handleQuickJoin = async (code: string) => {
    const name = validateName();
    if (!name) return;
    setBusy(true);
    await onJoinRoom(code, name);
    setBusy(false);
  };

  return (
    <div className={`flex flex-col overflow-x-hidden ${compactLandscape ? 'min-h-full' : 'min-h-[100dvh]'}`}>
      {/* Top Wooden Table Rail */}
      <div className="wood-rail border-b-2 border-[#b89352]/65 px-3 py-1.5 shadow-md sm:px-4 sm:py-2.5">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 text-xs text-[#efe4cc]">
          <div className="flex items-center gap-2 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              {connected ? (
                <Wifi className="h-3.5 w-3.5 text-[#a7dfbe]" />
              ) : (
                <WifiOff className="h-3.5 w-3.5 text-[#f4b183]" />
              )}
              <span>
                {connected ? 'Server LAN Aktif' : 'Menyambungkan...'}
              </span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {serverUrls.lan.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                <span className="hidden text-[#cbb998] sm:inline">LAN:</span>
                {serverUrls.lan.slice(0, compactLandscape ? 1 : 3).map((url) => (
                  <code
                    key={url}
                    className="rounded border border-[#b89352]/40 bg-[#29170d] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f3d99d] sm:text-[11px]"
                  >
                    {url}
                  </code>
                ))}
              </div>
            )}
            {mobileControls}
          </div>
        </div>
      </div>

      {/* Main Felt Stage */}
      <div
        className={`mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center ${
          compactLandscape ? 'px-3 py-3' : 'px-3 py-6 sm:px-4 sm:py-10'
        }`}
      >
        {/* Hero Title + Fanned Mini Cards */}
        <div className={`text-center ${compactLandscape ? 'mb-3' : 'mb-6 sm:mb-8'}`}>
          {!compactLandscape && (
            <div className="mb-3 flex items-end justify-center -space-x-2 sm:mb-4">
              {HERO_CARDS.map((c) => (
                <div
                  key={c.rank}
                  className={`relative flex h-14 w-10 flex-col justify-between rounded-lg border border-[#cfc1a5] bg-[#fffdf7] p-1 shadow-[0_6px_12px_rgba(6,18,12,0.45)] select-none sm:h-16 sm:w-12 sm:p-1.5 ${c.rotate} ${c.shift} ${
                    c.red ? 'text-[#b91c1c]' : 'text-[#1c1917]'
                  }`}
                >
                  <span className="font-display text-left text-[11px] font-extrabold leading-none sm:text-xs">
                    {c.rank}
                  </span>
                  <span className="text-center text-base leading-none sm:text-lg">{c.suit}</span>
                  <span className="font-display rotate-180 text-left text-[9px] font-extrabold leading-none sm:text-[10px]">
                    {c.rank}
                  </span>
                </div>
              ))}
            </div>
          )}

          <h1
            className={`font-display font-extrabold tracking-tight text-[#faf5ea] drop-shadow-[0_2px_0_rgba(10,28,19,0.75)] ${
              compactLandscape ? 'text-2xl' : 'text-3xl sm:text-5xl'
            }`}
          >
            ♠ Kartu Boong ♥
          </h1>

          <div className="mx-auto mt-1 flex items-center justify-center gap-2.5 sm:mt-2.5 sm:gap-3">
            <span className="h-px w-8 bg-[#c8a560]/60 sm:w-10" />
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#dfc382] sm:text-xs sm:tracking-[0.2em]">
              {modeMeta.name} • {modeMeta.tagline}
            </p>
            <span className="h-px w-8 bg-[#c8a560]/60 sm:w-10" />
          </div>
        </div>

        {/* Two-Column Tabletop Cards */}
        <div
          className={`grid items-start ${
            compactLandscape
              ? 'grid-cols-12 gap-3'
              : 'gap-4 sm:gap-6 md:grid-cols-12'
          }`}
        >
          {/* Left: Player Seat Registration Card */}
          <div
            className={`paper-sheet relative min-w-0 rounded-2xl border border-[#c8b89a] ${
              compactLandscape
                ? 'col-span-7 p-3.5'
                : 'p-4 sm:p-6 md:col-span-7'
            }`}
          >
            <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#dfd3bc]" />

            <div className="relative">
              <div className="mb-4 flex items-center justify-between border-b border-[#dfd3bc] pb-3">
                <div>
                  <h2 className="font-display text-xl font-bold text-[#1f1a14]">
                    Duduk di Meja
                  </h2>
                  <p className="text-xs text-[#6a5e4b]">
                    Tulis namamu lalu pilih mode latihan lawan bot atau buat meja LAN.
                  </p>
                </div>
                <span className="hidden text-lg tracking-widest text-[#8f7f65] sm:inline">
                  ♠<span className="text-[#b91c1c]">♥</span>
                </span>
              </div>

              <label
                htmlFor="player-name"
                className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5b4f3d]"
              >
                Nama Pemain
              </label>
              <input
                id="player-name"
                type="text"
                maxLength={24}
                value={playerName}
                onChange={(e) => {
                  setPlayerName(e.target.value);
                  if (localError) setLocalError(null);
                }}
                placeholder="Misalnya: Rina, Andi, atau Sari"
                className="w-full rounded-xl border-2 border-[#cbbba0] bg-[#fffdf7] px-4 py-3 text-base font-semibold text-[#1f1a14] placeholder-[#9e907a] outline-none transition focus:border-[#1f533b] focus:bg-white"
              />
              {localError && (
                <p className="mt-2 text-xs font-semibold text-[#b52b27]">
                  {localError}
                </p>
              )}

              {/* Game Mode Selector */}
              <div className="mt-4">
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#5b4f3d]">
                  Pilih Mode Permainan
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {GAME_MODES.map((modeId) => {
                    const meta = GAME_MODE_META[modeId];
                    const active = selectedMode === modeId;
                    const isCapsa = modeId === 'capsa_banting';
                    return (
                      <button
                        key={modeId}
                        type="button"
                        onClick={() => setSelectedMode(modeId)}
                        className={`cursor-pointer rounded-xl border-2 px-3 py-2.5 text-left transition ${
                          active
                            ? isCapsa
                              ? 'border-[#b52b27] bg-[#fff5f2] shadow-[0_2px_0_#8e1f1c]'
                              : 'border-[#1f533b] bg-[#eef7f1] shadow-[0_2px_0_#103121]'
                            : 'border-[#d6c8ad] bg-[#fffdf7] hover:border-[#b89352]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-[#1f1a14]">
                            {isCapsa ? (
                              <Flame className="h-3.5 w-3.5 text-[#b52b27]" />
                            ) : (
                              <Layers className="h-3.5 w-3.5 text-[#1f533b]" />
                            )}
                            <span>{meta.name}</span>
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${
                              active
                                ? isCapsa
                                  ? 'bg-[#b52b27] text-[#fffaf0]'
                                  : 'bg-[#1f533b] text-[#faf5ea]'
                                : 'bg-[#ede3ce] text-[#6a5c47]'
                            }`}
                          >
                            {meta.minPlayers === meta.maxPlayers
                              ? `${meta.maxPlayers} Pemain`
                              : `${meta.minPlayers}–${meta.maxPlayers} Pemain`}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-snug text-[#6a5e4b]">
                          {isCapsa
                            ? '13 kartu, kombo 5-kartu & Bom 4 kembar.'
                            : 'Tebak kartu lawan & kumpulkan kwartet.'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary Mode Buttons */}
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={!connected || busy}
                  onClick={handleQuickBot}
                  className="btn-crimson flex flex-col items-start gap-1 rounded-xl px-4 py-3.5 text-left disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-sm font-extrabold">
                    <Bot className="h-4 w-4" />
                    <span>Main vs AI Bot</span>
                  </div>
                  <p className="text-xs leading-snug text-[#fde8e4]/90">
                    {selectedMode === 'capsa_banting'
                      ? 'Langsung mulai meja Capsa Banting 1 lawan 3 AI Bot (4 pemain).'
                      : 'Langsung mulai meja 1 lawan 3 AI Bot. Jumlah bot tetap bisa diubah di lobby.'}
                  </p>
                </button>

                <button
                  type="button"
                  disabled={!connected || busy}
                  onClick={handleCreateLan}
                  className="btn-forest flex flex-col items-start gap-1 rounded-xl px-4 py-3.5 text-left disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <div className="flex items-center gap-2 text-sm font-extrabold">
                    <PlusCircle className="h-4 w-4" />
                    <span>Buat Meja LAN</span>
                  </div>
                  <p className="text-xs leading-snug text-[#d9efe2]/90">
                    {selectedMode === 'capsa_banting'
                      ? 'Buka room Capsa Banting (4 pemain) di Wi-Fi yang sama, bisa dicampur bot.'
                      : 'Buka room baru untuk teman di Wi-Fi yang sama (bisa dicampur bot).'}
                  </p>
                </button>
              </div>

              {/* Interactive Playable Tutorial CTA */}
              <button
                type="button"
                onClick={onStartTutorial}
                className="btn-brass mt-3 flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl px-4 py-2.5 text-left"
              >
                <div className="flex items-center gap-2.5">
                  <GraduationCap className="h-5 w-5 shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold leading-tight">
                      Mode Tutorial Interaktif (Kartu Boong)
                    </p>
                    <p className="text-[11px] font-medium opacity-85">
                      Baru pertama main Kartu Boong? Latihan langsung Hompimpa, tebak kartu, hingga cetak Kwartet!
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md bg-[#211608]/15 px-2 py-1 text-[11px] font-extrabold">
                  Coba →
                </span>
              </button>

              {/* Join by Room Code */}
              <form
                onSubmit={handleJoinByCode}
                className="mt-5 border-t border-dashed border-[#cfc0a4] pt-4"
              >
                <label
                  htmlFor="room-code"
                  className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#5b4f3d]"
                >
                  Sudah Punya Kode Room?
                </label>
                <div className="flex gap-2">
                  <input
                    id="room-code"
                    type="text"
                    maxLength={6}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="KODE (mis. A7K2)"
                    className="w-full rounded-xl border-2 border-[#cbbba0] bg-[#fffdf7] px-3.5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-[#1f1a14] placeholder-[#9e907a] outline-none transition focus:border-[#1f533b]"
                  />
                  <button
                    type="submit"
                    disabled={!connected || busy}
                    className="btn-paper inline-flex shrink-0 items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <LogIn className="h-4 w-4" />
                    <span>Gabung</span>
                  </button>
                </div>
              </form>
            </div>
          </div>

          {/* Right: Open LAN Tables Ledger */}
          <div
            className={`paper-sheet relative min-w-0 rounded-2xl border border-[#c8b89a] ${
              compactLandscape
                ? 'col-span-5 p-3.5'
                : 'p-4 sm:p-6 md:col-span-5'
            }`}
          >
            <div className="pointer-events-none absolute inset-2 rounded-xl border border-[#dfd3bc]" />

            <div className="relative flex flex-col">
              <div className="mb-4 flex items-center justify-between border-b border-[#dfd3bc] pb-3">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-[#1f533b]" />
                  <h2 className="font-display text-lg font-bold text-[#1f1a14]">
                    Meja Terbuka di LAN
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="rounded-lg p-1.5 text-[#6a5e4b] transition hover:bg-[#e8dec9] hover:text-[#1f1a14]"
                  title="Muat ulang daftar meja"
                >
                  <RefreshCw className="h-4 w-4" />
                </button>
              </div>

              {openLobbyRooms.length === 0 ? (
                <div className="paper-inset flex min-h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#c7b799] p-6 text-center">
                  <p className="text-sm font-bold text-[#4d4232]">
                    Belum ada meja yang dibuka
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#766954]">
                    Klik <strong>Buat Meja LAN</strong> untuk main bareng teman di Wi-Fi sama,
                    atau langsung coba <strong>Main vs AI Bot</strong>.
                  </p>
                </div>
              ) : (
                <div className="custom-scrollbar flex max-h-60 flex-col gap-2.5 overflow-y-auto pr-1">
                  {openLobbyRooms.map((room) => (
                    <div
                      key={room.roomId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[#d6c8ad] bg-[#fffdf7] p-3 shadow-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded border border-[#b89352] bg-[#f4e8cc] px-2 py-0.5 font-mono text-xs font-extrabold text-[#5c3d0c]">
                            {room.roomCode}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold uppercase ${
                              room.mode === 'capsa_banting'
                                ? 'bg-[#b52b27] text-[#fffaf0]'
                                : 'bg-[#1f533b] text-[#faf5ea]'
                            }`}
                          >
                            {GAME_MODE_META[room.mode ?? 'classic'].shortName}
                          </span>
                          <span className="truncate text-sm font-bold text-[#1f1a14]">
                            {room.hostName}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-[#6a5e4b]">
                          {room.playerCount}/{room.maxPlayers} kursi terisi
                          {room.botCount > 0 ? ` (${room.botCount} bot)` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!connected || busy || room.playerCount >= room.maxPlayers}
                        onClick={() => handleQuickJoin(room.roomCode)}
                        className="btn-forest shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Gabung
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {rooms.length > openLobbyRooms.length && (
                <p className="mt-3 text-xs font-medium text-[#766954]">
                  +{rooms.length - openLobbyRooms.length} meja sedang bermain.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Compact Rules Slip on Felt */}
        <div className="mt-6 rounded-xl border border-[#3a6b51] bg-[#143426]/80 px-4 py-3 text-[#e8dfc8]">
          <button
            type="button"
            onClick={() => setShowRules((v) => !v)}
            className="flex w-full items-center justify-between text-left text-sm font-semibold hover:text-white"
          >
            <span>Ringkasan Aturan {modeMeta.name}</span>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#dfc382]">
              {showRules ? (
                <>
                  Tutup <ChevronUp className="h-4 w-4" />
                </>
              ) : (
                <>
                  Lihat Aturan <ChevronDown className="h-4 w-4" />
                </>
              )}
            </span>
          </button>

          {showRules &&
            (selectedMode === 'capsa_banting' ? (
              <div className="mt-3 grid gap-3 border-t border-[#2e5a44] pt-3 text-xs leading-relaxed text-[#d7e5dc] sm:grid-cols-2">
                <p>
                  <strong className="text-[#f5eedc]">1. 4 Pemain &amp; Urutan Angka:</strong>{' '}
                  52 kartu dibagi habis (13 kartu/orang). Angka: 3 &lt; 4 &lt; … &lt; A &lt; 2.
                  Simbol tidak diadu — untuk menimpa wajib pakai angka yang lebih tinggi (7 tidak bisa ditimpa 7 lagi).
                </p>
                <p>
                  <strong className="text-[#f5eedc]">2. Buang Kartu 3, 3♠ Waru &amp; Dragon:</strong>{' '}
                  Di awal main semua pemain wajib mengeluarkan semua kartu angka 3 lebih dulu, lalu
                  pemilik <strong>3♠ (Waru)</strong> bebas jalan duluan. Jika langsung dapat 13 angka
                  lengkap 3–2 (<strong>Dragon</strong>), otomatis langsung Juara #1!
                </p>
                <p>
                  <strong className="text-[#f5eedc]">3. Kombo &amp; 5-Kartu:</strong>{' '}
                  Boleh main Single, Pair, Triple, atau 5-kartu (<strong>Full House &lt; Four of a Kind + 1 &lt; Seri Satu Simbol</strong> 5 angka urut 3–A tanpa 2). Flush acak &amp; Straight campur simbol tidak sah.
                </p>
                <p>
                  <strong className="text-[#f5eedc]">4. Bom, Kartu 2 &amp; Peringkat 1–4:</strong>{' '}
                  Single 2 simbol apa saja <strong>hanya bisa dipotong Bom 4 kartu kembar</strong>.
                  Pemain <strong>dilarang menyisakan kartu 2 terakhir</strong> atau habis hanya dengan
                  kartu 2 (kombo 5-kartu penutup yang mengandung 2 tetap boleh). Main lanjut sampai tersisa 1 pemain (#1 s/d #4).
                </p>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 border-t border-[#2e5a44] pt-3 text-xs leading-relaxed text-[#d7e5dc] sm:grid-cols-2">
                <p>
                  <strong className="text-[#f5eedc]">1. Pembagian 52 Kartu:</strong> Semua kartu remi
                  (tanpa Joker) dibagi rata ke {MIN_PLAYERS}–{MAX_PLAYERS} pemain. Jika langsung dapat
                  4 simbol lengkap untuk 1 angka, langsung tercatat +1 poin.
                </p>
                <p>
                  <strong className="text-[#f5eedc]">2. Hompimpa &amp; Suit:</strong> Pilih Putih atau
                  Hitam untuk eliminasi minoritas. Saat tersisa 2 pemain, lakukan Suit (Batu/Gunting/Kertas)
                  untuk menentukan pemain pertama.
                </p>
                <p>
                  <strong className="text-[#f5eedc]">3. Menebak Kartu:</strong> Pilih lawan yang masih
                  pegang kartu, sebut angka yang ada di tanganmu dan 1 simbol yang belum kamu miliki.
                </p>
                <p>
                  <strong className="text-[#f5eedc]">4. Streak &amp; Menang:</strong> Tebakan benar mengambil
                  kartu lawan dan lanjut menebak lagi. Lengkapi 4 simbol = 1 poin. Poin terbanyak dari 13 set menang.
                </p>
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}
