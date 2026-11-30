/**
 * Aturan nama pemain — dipakai bersama oleh server (validasi final) dan
 * client (validasi awal supaya pemain langsung dapat feedback).
 */

export const MAX_PLAYER_NAME_LENGTH = 24;

/**
 * Nama yang tidak boleh dipakai. Pencocokan dilakukan case-insensitive,
 * mengabaikan spasi/tanda baca, dan tetap menangkap variasi angka
 * (mis. "B4yu", "b_a_y_u", "BAYU 99").
 */
export const BANNED_PLAYER_NAMES: readonly string[] = [
  'glendry',
  'bayu',
  'bima',
  'suci',
];

const LEET_SUBSTITUTIONS: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

export interface PlayerNameValidation {
  name: string;
  error: string | null;
}

/** Rapikan nama: trim, spasi berlebih dirapatkan, dan batasi panjangnya. */
export function sanitizePlayerName(raw: string): string {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, MAX_PLAYER_NAME_LENGTH);
}

/**
 * Bentuk pembanding nama: huruf kecil tanpa aksen/tanda baca/angka.
 * Contoh: "B4yu!" -> "bayu", "Suci" -> "suci", "Sucipto" -> "sucipto".
 */
export function normalizePlayerName(raw: string): string {
  return (raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[013457@$]/g, (ch) => LEET_SUBSTITUTIONS[ch] ?? ch)
    .replace(/[^a-z]/g, '');
}

/**
 * True bila nama (atau salah satu katanya) termasuk nama yang dilarang.
 * "Bayu", "bayu 99", dan "B4yu Ganteng" ditolak, sedangkan "Sucipto"
 * dan "Bayus" tetap boleh.
 */
export function isPlayerNameBanned(raw: string): boolean {
  const wholeName = normalizePlayerName(raw);
  if (wholeName && BANNED_PLAYER_NAMES.includes(wholeName)) return true;

  const words = (raw ?? '')
    .toLowerCase()
    .split(/[^a-z0-9@$]+/)
    .filter(Boolean);

  return words.some((word) => BANNED_PLAYER_NAMES.includes(normalizePlayerName(word)));
}

/** Validasi lengkap untuk input pemain: nama bersih + pesan error (jika ada). */
export function validatePlayerName(raw: string): PlayerNameValidation {
  const name = sanitizePlayerName(raw);

  if (!name) {
    return { name, error: 'Nama pemain wajib diisi.' };
  }

  if (isPlayerNameBanned(name)) {
    return {
      name,
      error: `Nama "${name}" tidak diizinkan. Silakan gunakan nama lain.`,
    };
  }

  return { name, error: null };
}
