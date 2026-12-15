# Zen di iPhone: catat cepat dan jadwal di lockscreen (milestone 1)

Tanggal: 2026-12-15
Status: disetujui di chat, menunggu review spec

## Tujuan

Zen gampang dipakai dari iPhone 11 (iOS 17):

- Nyatat uang masuk/keluar dari home screen dalam kurang dari ~10 detik, tanpa buka Zen.
- Jadwal dan deadline tugas Zen kelihatan di lockscreen tanpa buka Zen.

Pengguna memakai Kalender Apple. Back Tap sengaja tidak dipakai karena rawan kepencet.

## Di luar cakupan milestone ini

- App native, widget Zen custom, Live Activities (butuh Mac + akun Apple Developer berbayar).
- Service worker dan web push notification.
- Form catat cepat versi PWA dan widget Scriptable (milestone berikutnya).
- Sinkron dua arah (perubahan di Kalender Apple tidak kembali ke Zen).

## Gambaran arsitektur

```
iPhone Kalender ──GET /api/kalender?token=…──┐
                                              ├─► Vercel function ──(secret key)──► Supabase REST
Widget Shortcuts ─GET/POST /api/catat────────┘      (Authorization: Bearer <token>)
Zen web (login biasa) ─► Supabase langsung, seperti sekarang
```

- Vercel function Node tanpa npm package; ke Supabase lewat `fetch` bawaan ke REST API. Tetap tanpa build step.
- Environment variable baru di Vercel: `SUPABASE_SECRET_KEY` (diisi pemilik proyek lewat dashboard Vercel, tidak pernah masuk repo). URL Supabase sama dengan yang ada di `js/auth.js`.
- Semua tanggal dan jam memakai zona Asia/Jakarta (WIB).
- Semua komponen gratis: Kalender Apple, Shortcuts, Vercel Hobby, Supabase free tier.

## 1. Token pribadi

### Tabel `access_tokens`

| kolom | tipe | keterangan |
|---|---|---|
| `id` | uuid, default `gen_random_uuid()` | primary key |
| `user_id` | uuid, not null | `auth.users.id`, default `auth.uid()` |
| `scope` | text, not null | `kalender` atau `catat` |
| `token_hash` | text, not null, unique | SHA-256 hex dari token |
| `created_at` | timestamptz, default `now()` | |

- Unik per `(user_id, scope)`: satu user punya paling banyak satu token per scope.
- `kalender` hanya bisa membaca jadwal dan tugas. `catat` hanya bisa membaca daftar dompet dan menambah transaksi. Dipisah supaya URL kalender yang bocor tidak bisa dipakai menulis transaksi.

### RLS

- select, delete: `auth.uid() = user_id`.
- insert: `auth.uid() = user_id` dan `auth.jwt() ->> 'email' <> 'demo@zendash.com'`.
- Tidak ada update. Reset = hapus lalu insert baru.
- SQL lengkap (tabel, index unik, policy) disimpan di `docs/sql/2026-12-15-access-tokens.sql`, dijalankan sekali oleh pemilik proyek di SQL Editor Supabase.

### Pembuatan token (di browser)

1. Browser membuat 32 byte acak dengan `crypto.getRandomValues`, dikodekan base64url → token.
2. Hash SHA-256 dihitung dengan `crypto.subtle.digest`, lalu disimpan ke `access_tokens` lewat client Supabase yang sudah login.
3. Token asli ditampilkan sekali saja. Token asli tidak pernah disimpan di mana pun.

### Pengecekan token (di server)

- Hash token yang masuk, cari baris dengan `token_hash` + `scope` yang cocok.
- Tidak ketemu, scope salah, atau token kosong → `401` dengan pesan umum.
- Pemilik token adalah akun demo (cek email lewat Supabase Admin API `auth/v1/admin/users/<id>`) → `403`. Lapis kedua di samping RLS.

## 2. Feed kalender: `GET /api/kalender?token=<token>`

- Token lewat query string karena Kalender iOS tidak bisa mengirim header.
- Respons `text/calendar; charset=utf-8`, iCalendar (RFC 5545), `X-WR-CALNAME:Zen`, `X-WR-TIMEZONE:Asia/Jakarta`, dengan `VTIMEZONE` Asia/Jakarta (UTC+7, tanpa DST).
- Rentang: 30 hari ke belakang sampai 180 hari ke depan dari hari ini (WIB).

### Jadwal (`schedules`: `id`, `title`, `date`, `time`, `priority`)

- Satu `VEVENT` per baris: `DTSTART;TZID=Asia/Jakarta` dari `date` + `time`, durasi 1 jam.
- `SUMMARY` = judul. `DESCRIPTION` = `Prioritas tinggi|sedang|rendah` (nilai tidak dikenal dianggap sedang, sama seperti `prio()` di `js/schedule.js`).
- `UID` = `schedule-<id>@zen`.
- `VALARM` 15 menit sebelum mulai.

### Tugas (`tasks`: `id`, `name`, `deadline`, `priority`, `completed`)

- Hanya tugas dengan `completed = false`.
- `VEVENT` all-day: `DTSTART;VALUE=DATE` = deadline, `DTEND` = hari berikutnya.
- `SUMMARY` = `Tugas · <nama>`. `DESCRIPTION` = prioritas. `UID` = `task-<id>@zen`.
- `VALARM` jam 08.00 WIB di hari deadline (trigger relatif `PT8H` dari awal hari).

### Detail format

- Escape teks sesuai RFC 5545 (`\`, `;`, `,`, baris baru). Baris dilipat di 75 oktet. Akhir baris CRLF.
- `DTSTAMP` = waktu respons dibuat (UTC).
- Header `Cache-Control: private, max-age=300`.

### Error

- Token salah → `401`. Supabase gagal → `503`. iOS tetap menampilkan data terakhir yang berhasil ditarik.

## 3. Catat uang: `/api/catat`

Token dikirim lewat header `Authorization: Bearer <token>` dengan scope `catat`. Semua respons JSON dengan pesan berbahasa Indonesia.

### `GET /api/catat`

```json
{
  "wallets": [{ "id": "…", "name": "BCA" }],
  "categories": [{ "value": "Food & Drinks", "label": "Makan & minum" }, …]
}
```

- Nama dompet dari kolom `nama` (fallback `name`, lalu `Dompet`), sama dengan `fetchCloudData()` di `js/api.js`.
- Kategori sama dengan opsi `tx-category` di `index.html`: `Food & Drinks` (Makan & minum), `Transport`, `Salary` (Gaji), `Entertainment` (Hiburan), `Shopping` (Belanja), `Other` (Lainnya).

### `POST /api/catat`

Body: `{ "type": "expense" | "income", "amount": 25000, "category": "Food & Drinks", "wallet_id": "…", "description": "opsional" }`

Validasi:

- `type` harus `expense` atau `income`.
- `amount` bilangan bulat, 1 sampai 1.000.000.000.000. String angka dari Shortcuts ikut diterima.
- `category` harus salah satu `value` di atas.
- `wallet_id` harus dompet milik pemilik token.
- `description` dipangkas, maksimal 200 karakter. Kosong → label kategori.

Insert ke `transactions`: `type`, `description`, `amount`, `date` (hari ini WIB, `YYYY-MM-DD`), `category`, `wallet_id`, `note: ''`, `user_id`. Saldo di Zen dihitung ulang dari riwayat, jadi tidak ada kolom lain yang diubah.

Respons berhasil `201`: `{ "message": "Tersimpan: Rp25.000 · Makan & minum · BCA" }`.
Respons gagal: `400` (validasi, pesan menyebut kolom yang salah), `401`/`403` (token), `503` (Supabase), selalu `{ "message": "…" }`.

### Shortcut "Uang Keluar" / "Uang Masuk"

Dua shortcut yang sama, beda nilai `type`. Langkah:

1. `Get Contents of URL` GET `/api/catat` dengan header Authorization.
2. `Ask for Input` angka: nominal.
3. `Choose from List` kategori (tampilkan `label`, kirim `value`).
4. `Choose from List` dompet. Dilewati kalau dompet cuma satu.
5. `Ask for Input` teks: keterangan (boleh kosong).
6. `Get Contents of URL` POST JSON.
7. `Show Notification` berisi `message` dari respons. Kalau request gagal: "Gagal nyimpen, coba lagi".

Lalu dipasang sebagai widget Shortcuts ukuran kecil berisi dua tombol di home screen.

## 4. PWA dan halaman "Sambungkan iPhone"

### PWA dasar

- `manifest.webmanifest`: `name` "Zen マネージャー", `short_name` "Zen", `start_url` `index.html`, `display` `standalone`, `background_color`/`theme_color` dari token washi di `css/zen.css`, ikon 192 dan 512 PNG.
- `img/apple-touch-icon.png` 180px. Semua ikon berupa stempel hanko merah di latar washi, sesuai gaya Zen.
- Di `<head>` semua halaman: link manifest, `apple-touch-icon`, `apple-mobile-web-app-capable`, `apple-mobile-web-app-status-bar-style`, `apple-mobile-web-app-title`, dan `viewport-fit=cover`.
- CSS: padding `env(safe-area-inset-*)` untuk header mobile dan konten.
- Tanpa service worker.
- Catatan di panduan: Zen versi home screen punya penyimpanan terpisah dari Safari, jadi perlu login sekali lagi.

### Halaman `iphone.html`

- Masuk lewat rail dengan ikon baru di `img/icons.svg`, digambar sesuai gaya sprite yang ada. Script halaman: `js/iphone.js`.
- Tiga kartu:
  1. **Pasang Zen di home screen.** Langkah Share → Add to Home Screen.
  2. **Jadwal di lockscreen.** Status token kalender, tombol "Buat token kalender", tombol "Langganan di Kalender Apple" (link `webcal://<host>/api/kalender?token=…`, hanya tersedia tepat setelah token dibuat karena token asli tidak disimpan), langkah mematikan "Remove Alerts", mengatur Fetch, dan memasang widget Up Next.
  3. **Catat uang dari widget.** Status token catat, tombol "Buat token catat", token tampil sekali dengan tombol Salin, panduan langkah demi langkah membuat dua shortcut (lengkap dengan URL endpoint), dan memasang widget Shortcuts.
- Status token: "Aktif sejak <tanggal>" atau "Belum ada". Tombol Reset memakai `customConfirm` dari `js/common.js`, lalu hapus dan buat token baru.
- Akun demo: kartu 2 dan 3 diganti pesan "Fitur ini cuma buat akun pribadi."
- Mengikuti pola yang ada: `requireAuth`, `esc()`, `showToast`, state loading/error, tema washi/sumi.

## Struktur file

```
api/kalender.js              handler feed kalender
api/catat.js                 handler GET/POST catat
api/_lib/supabase.js         fetch ke Supabase REST/Admin dengan secret key
api/_lib/token.js            hash token, cari pemilik, tolak demo
api/_lib/ics.js              bangun teks iCalendar (fungsi murni)
api/_lib/catat.js            validasi body dan format pesan (fungsi murni)
api/_lib/waktu.js            tanggal hari ini WIB
tests/*.test.js              node:test, tanpa dependency
docs/sql/2026-12-15-access-tokens.sql
manifest.webmanifest
img/apple-touch-icon.png, img/icon-192.png, img/icon-512.png
iphone.html, js/iphone.js
```

File di `api/_lib/` berawalan `_` sehingga Vercel tidak men-deploy-nya sebagai endpoint.

## Pengujian

- `node --test tests/`:
  - ICS: escape teks, pelipatan baris, CRLF, zona WIB, UID stabil, tugas selesai tidak masuk, alarm benar, rentang tanggal.
  - Catat: validasi tiap kolom, string angka diterima, keterangan kosong jadi label kategori, format rupiah di pesan.
  - Token: hash konsisten, token kosong/salah ditolak, pemilik demo ditolak (Supabase di-mock lewat `fetch` tiruan).
- Cek tampilan `iphone.html` dan safe-area di viewport 375×812, tema washi dan sumi.
- Tes akhir di iPhone pengguna: install PWA, subscribe kalender, jadwal muncul di Up Next, dua shortcut menyimpan transaksi dan saldo di Zen ikut berubah.

## Langkah manual pemilik proyek

1. Jalankan `docs/sql/2026-12-15-access-tokens.sql` di SQL Editor Supabase.
2. Isi `SUPABASE_SECRET_KEY` di Vercel → Project → Settings → Environment Variables, lalu redeploy.
3. Ikuti halaman "Sambungkan iPhone" di HP.
