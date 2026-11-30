import { describe, expect, it } from 'vitest';
import {
  BANNED_PLAYER_NAMES,
  isPlayerNameBanned,
  MAX_PLAYER_NAME_LENGTH,
  sanitizePlayerName,
  validatePlayerName,
} from '../shared/playerName.js';

describe('Aturan Nama Pemain — Nama Terlarang', () => {
  it('menolak semua nama yang ada di daftar terlarang', () => {
    for (const name of BANNED_PLAYER_NAMES) {
      expect(isPlayerNameBanned(name)).toBe(true);
    }
  });

  it('tidak peduli huruf besar/kecil, spasi, dan tanda baca', () => {
    expect(isPlayerNameBanned('BAYU')).toBe(true);
    expect(isPlayerNameBanned('  Glendry  ')).toBe(true);
    expect(isPlayerNameBanned('b_i_m_a')).toBe(true);
    expect(isPlayerNameBanned('Suci!')).toBe(true);
    expect(isPlayerNameBanned('bayu 99')).toBe(true);
    expect(isPlayerNameBanned('Bayu Ganteng')).toBe(true);
  });

  it('tetap menangkap variasi angka (leet) yang meniru nama terlarang', () => {
    expect(isPlayerNameBanned('B4yu')).toBe(true);
    expect(isPlayerNameBanned('b1ma')).toBe(true);
    expect(isPlayerNameBanned('5uci')).toBe(true);
    expect(isPlayerNameBanned('gl3ndry')).toBe(true);
  });

  it('membiarkan nama lain yang hanya mirip', () => {
    expect(isPlayerNameBanned('Sucipto')).toBe(false);
    expect(isPlayerNameBanned('Bayus')).toBe(false);
    expect(isPlayerNameBanned('Bimantara')).toBe(false);
    expect(isPlayerNameBanned('Rina')).toBe(false);
    expect(isPlayerNameBanned('Andi')).toBe(false);
  });
});

describe('Aturan Nama Pemain — Sanitasi & Validasi', () => {
  it('merapikan spasi dan membatasi panjang nama', () => {
    expect(sanitizePlayerName('  Rina   Melati  ')).toBe('Rina Melati');
    expect(sanitizePlayerName('A'.repeat(40))).toHaveLength(MAX_PLAYER_NAME_LENGTH);
  });

  it('menolak nama kosong dengan pesan yang jelas', () => {
    const result = validatePlayerName('   ');
    expect(result.name).toBe('');
    expect(result.error).toBe('Nama pemain wajib diisi.');
  });

  it('menolak nama terlarang dan menyebutkan nama yang dipakai', () => {
    const result = validatePlayerName('Bayu');
    expect(result.name).toBe('Bayu');
    expect(result.error).toContain('"Bayu"');
    expect(result.error).toContain('tidak diizinkan');
  });

  it('meloloskan nama yang sah tanpa error', () => {
    const result = validatePlayerName('  Rina  ');
    expect(result).toEqual({ name: 'Rina', error: null });
  });
});
