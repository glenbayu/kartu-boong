# Kartu Boong

Web app game kartu kwartet **Kartu Boong** (3–7 pemain, 52 kartu remi standar tanpa Joker) dengan dukungan **LAN Multiplayer** (satu jaringan Wi-Fi/lokal yang sama) dan mode **1 Player vs AI Bot**.

## Fitur Utama

- **52 Kartu Remi Standar**: Dibagi rata ke 3–7 pemain (selisih maksimal 1 kartu). Kwartet lengkap saat pembagian langsung dihitung +1 poin.
- **Fase Hompimpa & Suit Interaktif**: Eliminasi minoritas (Putih / Hitam) hingga tersisa 2 pemain, lalu penentuan pemain pertama dengan Suit (Batu / Gunting / Kertas).
- **Server-Authoritative & Anti-Cheat**: Semua validasi aturan berjalan di server; setiap client hanya menerima kartu miliknya sendiri dan data publik pemain lain.
- **AI Bot Adil**: Bot hanya memanfaatkan informasi publik dari riwayat tebakan dan perpindahan kartu dengan jeda natural ~1–1,5 detik per aksi.
- **Auto-Reconnect**: Token sesi disimpan di `localStorage` sehingga pemain otomatis kembali ke kursinya jika browser di-refresh.

---

## Cara Install

Pastikan **Node.js** (disarankan v20+ / v24) dan **npm** sudah terpasang.

```powershell
cd C:\Users\Magang-IT\kartu-boong
npm install
```

---

## Cara Menjalankan Server (LAN Multiplayer)

### 1. Mode Development (`npm run dev`)

```powershell
npm run dev
```

### 2. Mode Production (`npm run build` & `npm run start`)

Di mode production, satu server Express melayani frontend static build sekaligus API & Socket.IO:

```powershell
npm run build
npm run start
```

Saat server berjalan, terminal otomatis mendeteksi IP LAN dan mencetak alamat akses lokal + LAN, misalnya:

```text
============================================================
  KARTU BOONG SERVER (PRODUCTION)
============================================================
  Port   : 3000 (bind 0.0.0.0)
  Lokal  : http://localhost:3000
  LAN    : http://192.168.1.15:3000
------------------------------------------------------------
  Buka alamat LAN di atas dari HP/laptop lain di Wi-Fi sama.
============================================================
```

- **Host** membuka `http://localhost:3000` (atau URL LAN), masukkan nama, lalu klik **Buat Room LAN**.
- **Pemain lain** (HP/laptop di Wi-Fi yang sama) cukup membuka alamat **LAN** (`http://192.168.x.x:3000`) di browser, masukkan nama, lalu klik **Gabung** pada room aktif (atau masukkan kode room 4 huruf).

#### Mengubah Port (Opsional)

Default port adalah `3000` (bind `0.0.0.0`). Untuk mengubah port di Windows:

- **PowerShell:**
  ```powershell
  $env:PORT=4000; npm run start
  ```
- **CMD:**
  ```cmd
  set PORT=4000 && npm run start
  ```

### Catatan Windows Firewall (Jika Perangkat Lain Tidak Bisa Akses)

Jika HP atau laptop lain di jaringan Wi-Fi yang sama tidak bisa membuka `http://192.168.x.x:3000`, biasanya **Windows Defender Firewall** memblokir koneksi masuk pada port `3000`:

1. Pastikan jaringan Wi-Fi di Windows diatur ke profil **Private (Pribadi)** bukan Public.
2. Saat pertama kali menjalankan Node.js, izinkan akses jaringan jika muncul pop-up **Windows Security Alert** (centang *Private networks* lalu klik *Allow access*).
3. Atau buka **PowerShell sebagai Administrator** dan tambahkan aturan firewall untuk port `3000`:

```powershell
New-NetFirewallRule -DisplayName "Kartu Boong LAN (Port 3000)" -Direction Inbound -Protocol TCP -LocalPort 3000 -Action Allow -Profile Private
```

---

## Cara Main Mode 1 Player vs AI Bot

1. Jalankan server (`npm run dev` atau `npm run start`) lalu buka `http://localhost:3000`.
2. Masukkan **Nama Pemain**, lalu klik **Main vs AI Bot**.
3. Room otomatis dibuat berisi **1 Pemain Manusia + 3 AI Bot** (total 4 pemain).
4. Di Lobby, host bisa klik **Tambah AI Bot** (hingga maksimal 7 pemain) atau menghapus bot dengan tombol tempat sampah.
5. Klik **Mulai Permainan** untuk langsung bermain mulai dari fase Hompimpa!

---

## Testing & Verifikasi

Jalankan seluruh unit test (Vitest) untuk game engine, state sanitizer, dan AI bot:

```powershell
npm test
```

Cek tipe TypeScript & build penuh:

```powershell
npm run typecheck
npm run build
```
