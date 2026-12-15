# Zen di iPhone (milestone 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zen bisa di-install ke home screen iPhone, jadwal dan tugas tampil di Kalender Apple (lockscreen) lewat feed `.ics`, dan transaksi bisa dicatat dari widget Shortcuts lewat `/api/catat`.

**Architecture:** Dua Vercel function CommonJS (`api/kalender.js`, `api/catat.js`) yang tipis; semua logika ada di modul murni `api/_lib/` yang dites dengan `node:test`. Function bicara ke Supabase REST/Admin lewat `fetch` dengan secret key; user diidentifikasi lewat token pribadi yang hash SHA-256-nya disimpan di tabel `access_tokens`. Halaman statis baru `iphone.html` membuat token di browser dan menampilkan panduan.

**Tech Stack:** HTML/CSS/JS polos tanpa build step, Node 22 (Vercel Node runtime, CommonJS, `fetch` bawaan), Supabase (Postgres + RLS + Auth Admin API), `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-15-iphone-sync-design.md`

## Global Constraints

- Tanpa npm package dan tanpa `package.json`; tes dijalankan dengan `node --test tests/`.
- Semua file di `api/` dan `api/_lib/` CommonJS (`require` / `module.exports`).
- Zona waktu tetap Asia/Jakarta (UTC+7, tanpa DST); tanggal berformat `YYYY-MM-DD`.
- Env var server: `SUPABASE_SECRET_KEY`. URL Supabase: `https://pbvjxiyijesakcnywgdv.supabase.co` (sama dengan `js/auth.js`).
- Email akun demo: `demo@zendash.com`.
- Scope token: `kalender` dan `catat`.
- Semua teks untuk pengguna dalam bahasa Indonesia santai, gaya yang sama dengan toast yang ada.
- Teks dari data pengguna yang dirender di halaman selalu lewat `esc()` dari `js/common.js`.

## Review Focus

- Kolom `time` jadwal datang sebagai `"12:20:00"`, `"12:20"`, atau `null`: event tetap valid; `null` jadi event jam 00:00.
- Shortcuts mengirim `amount` sebagai string (`"25000"`) atau angka; string berisi titik/koma/huruf (`"25.000"`) ditolak dengan pesan jelas, bukan disimpan salah.
- Judul berisi koma, titik koma, baris baru, emoji, atau huruf Jepang: ICS di-escape dan dilipat per 75 oktet tanpa memotong karakter multi-byte.
- Waktu dekat tengah malam: 00:30 WIB (17:30 UTC hari sebelumnya) harus menghasilkan tanggal WIB, bukan UTC.
- Token yang ditempel dengan spasi/baris baru di ujung, atau header `bearer` huruf kecil: tetap dikenali.

---

### Task 1: Waktu WIB dan pembangun ICS

**Files:**
- Create: `api/_lib/waktu.js`
- Create: `api/_lib/ics.js`
- Test: `tests/waktu.test.js`, `tests/ics.test.js`

**Interfaces:**
- Produces:
  - `todayWib(now?: Date): string` → `'YYYY-MM-DD'` di WIB.
  - `addDays(dateStr: string, n: number): string`.
  - `buildCalendar({ schedules, tasks, now }): string` — `schedules`: `{ id, title, date, time, priority }[]`, `tasks`: `{ id, name, deadline, priority, completed }[]`, `now: Date`. Mengembalikan teks iCalendar lengkap dengan CRLF.
  - `escapeText(s: string): string`, `foldLine(line: string): string` (diekspor untuk tes).

- [ ] **Step 1: Tulis tes yang gagal**

`tests/waktu.test.js`:
- `todayWib(new Date('2026-12-14T17:30:00Z'))` → `'2026-12-15'`.
- `todayWib(new Date('2026-12-15T16:59:00Z'))` → `'2026-12-15'`.
- `addDays('2026-12-31', 1)` → `'2027-01-01'`; `addDays('2026-03-01', -1)` → `'2026-02-28'`.

`tests/ics.test.js` (pakai `now = new Date('2026-12-15T03:00:00Z')`):
- Output diawali `BEGIN:VCALENDAR\r\n`, diakhiri `END:VCALENDAR\r\n`, setiap baris diakhiri CRLF, berisi `X-WR-CALNAME:Zen`, `X-WR-TIMEZONE:Asia/Jakarta`, dan blok `BEGIN:VTIMEZONE` dengan `TZID:Asia/Jakarta` dan `TZOFFSETTO:+0700`.
- Jadwal `{ id: 7, title: 'Rapat', date: '2026-12-16', time: '12:20:00', priority: 'High' }` → berisi `UID:schedule-7@zen`, `DTSTART;TZID=Asia/Jakarta:20261216T122000`, `DURATION:PT1H`, `SUMMARY:Rapat`, `DESCRIPTION:Prioritas tinggi`, dan `VALARM` dengan `TRIGGER:-PT15M`.
- `time: '09:05'` → `DTSTART;TZID=Asia/Jakarta:20261216T090500`; `time: null` → `T000000`.
- `priority: 'Aneh'` → `DESCRIPTION:Prioritas sedang`.
- Tugas `{ id: 3, name: 'Laporan', deadline: '2026-12-20', priority: 'Low', completed: false }` → `UID:task-3@zen`, `DTSTART;VALUE=DATE:20261220`, `DTEND;VALUE=DATE:20261221`, `SUMMARY:Tugas · Laporan`, `TRIGGER:PT8H`.
- Tugas dengan `completed: true` tidak muncul.
- Rentang: jadwal tanggal `2026-11-15` (30 hari sebelum) masuk; `2026-11-14` tidak; `2027-06-13` (180 hari sesudah) masuk; `2027-06-14` tidak. Sama untuk deadline tugas.
- `escapeText('a,b;c\\d\ne')` → `'a\\,b\\;c\\\\d\\ne'`.
- `foldLine` pada judul 40 karakter `'祭'` (3 oktet tiap karakter): tiap baris hasil ≤ 75 oktet, lanjutan diawali satu spasi, dan menggabung ulang (hapus `\r\n `) menghasilkan baris asli utuh.
- Ada tepat satu `DTSTAMP:` per VEVENT, berformat `YYYYMMDDTHHMMSSZ` dari `now`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/`
Expected: FAIL, `Cannot find module '../api/_lib/waktu'`.

- [ ] **Step 3: Implementasi `api/_lib/waktu.js`**

`todayWib`: geser `now` +7 jam lalu ambil komponen UTC. `addDays`: hitung lewat `Date.UTC`.

- [ ] **Step 4: Implementasi `api/_lib/ics.js`**

Label prioritas: `High` → `tinggi`, `Medium` → `sedang`, `Low` → `rendah`, lainnya `sedang`. `PRODID:-//Zen//Zen Dashboard//ID`, `VERSION:2.0`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`. VTIMEZONE berisi satu `STANDARD` dengan `DTSTART:19700101T000000`, `TZOFFSETFROM:+0700`, `TZOFFSETTO:+0700`, `TZNAME:WIB`. Alarm memakai `ACTION:DISPLAY` dan `DESCRIPTION` = judul event. Pelipatan dihitung dengan `Buffer.byteLength` per karakter (iterasi `for…of`, bukan indeks string).

- [ ] **Step 5: Jalankan tes, pastikan lulus**

Run: `node --test tests/`
Expected: PASS semua tes di `waktu.test.js` dan `ics.test.js`.

- [ ] **Step 6: Commit**

```bash
git add api/_lib/waktu.js api/_lib/ics.js tests/waktu.test.js tests/ics.test.js
git commit -m "Add WIB date helpers and iCalendar builder"
```

### Task 2: Validasi dan pesan catat

**Files:**
- Create: `api/_lib/catat.js`
- Test: `tests/catat.test.js`

**Interfaces:**
- Produces:
  - `CATEGORIES: { value: string, label: string }[]` — urutan: `Food & Drinks`/`Makan & minum`, `Transport`/`Transport`, `Salary`/`Gaji`, `Entertainment`/`Hiburan`, `Shopping`/`Belanja`, `Other`/`Lainnya`.
  - `walletName(row): string` — `row.nama || row.name || 'Dompet'`.
  - `validateCatat(body, wallets): { ok: true, value: { type, amount, category, wallet_id, description } } | { ok: false, message: string }` — `wallets`: baris dompet milik user (`{ id, nama?, name? }[]`).
  - `formatRupiah(n: number): string` — `25000` → `'Rp25.000'`.
  - `successMessage({ amount, category, wallet }): string` — `'Tersimpan: Rp25.000 · Makan & minum · BCA'`.

- [ ] **Step 1: Tulis tes yang gagal**

`tests/catat.test.js` (dompet: `[{ id: 'w1', nama: 'BCA' }]`):
- Body valid `{ type: 'expense', amount: 25000, category: 'Food & Drinks', wallet_id: 'w1', description: 'Bakso' }` → `ok: true`, `value.amount === 25000`, `value.description === 'Bakso'`.
- `amount: '25000'` → `ok: true`, `value.amount === 25000`.
- `amount` `'25.000'`, `'25000.5'`, `0`, `-5`, `'abc'`, `1000000000001` → `ok: false`, `message === 'Nominalnya harus angka bulat lebih dari 0.'`.
- `amount: 1000000000000` → `ok: true`.
- `type: 'transfer'` → `message === 'Jenisnya harus uang masuk atau keluar.'`.
- `category: 'Makan'` → `message === 'Kategorinya nggak dikenal.'`.
- `wallet_id: 'w9'` → `message === 'Dompetnya nggak ketemu.'`.
- `description` kosong/spasi/tidak ada → `value.description === 'Makan & minum'`.
- `description` 250 karakter → panjang `value.description === 200`; diawali/diakhiri spasi → dipangkas.
- `body` `null` atau string → `ok: false`, `message === 'Datanya nggak kebaca.'`.
- `formatRupiah(1500000)` → `'Rp1.500.000'`; `formatRupiah(500)` → `'Rp500'`.
- `successMessage({ amount: 25000, category: 'Food & Drinks', wallet: { id: 'w1', nama: 'BCA' } })` → `'Tersimpan: Rp25.000 · Makan & minum · BCA'`.
- `walletName({ name: 'Cash' })` → `'Cash'`; `walletName({})` → `'Dompet'`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/catat.test.js`
Expected: FAIL, module tidak ditemukan.

- [ ] **Step 3: Implementasi `api/_lib/catat.js`**

`amount` diterima kalau `Number.isInteger` (angka) atau cocok `/^\d+$/` (string), lalu dicek rentang 1..1e12. Pengecekan berurutan: body, type, amount, category, wallet. `formatRupiah` memakai pemisah titik manual (bukan `toLocaleString`, supaya hasil tidak bergantung ICU).

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test tests/catat.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/_lib/catat.js tests/catat.test.js
git commit -m "Add quick-entry validation and messages"
```

### Task 3: Klien Supabase, token, dan SQL

**Files:**
- Create: `api/_lib/supabase.js`
- Create: `api/_lib/token.js`
- Create: `docs/sql/2026-12-15-access-tokens.sql`
- Test: `tests/token.test.js`

**Interfaces:**
- Produces:
  - `createSupabase({ url, key, fetchImpl = fetch }): Db` dengan:
    - `select(table: string, query: string): Promise<object[]>` → `GET {url}/rest/v1/{table}?{query}`.
    - `insert(table: string, row: object): Promise<object>` → `POST` dengan `Prefer: return=representation`, mengembalikan baris pertama.
    - `getUserEmail(userId: string): Promise<string|null>` → `GET {url}/auth/v1/admin/users/{userId}`, mengembalikan `email`.
    - Header semua request: `apikey: key`, `Content-Type: application/json`. Respons non-2xx melempar `SupabaseError` (diekspor) berisi `status`.
  - `supabaseFromEnv(): Db` — memakai URL dari Global Constraints dan `process.env.SUPABASE_SECRET_KEY`; melempar `SupabaseError` (status 503) kalau env kosong.
  - `DEMO_EMAIL = 'demo@zendash.com'`.
  - `hashToken(token: string): string` — SHA-256 hex dari string UTF-8 (`node:crypto`).
  - `resolveToken(db: Db, token: string|undefined, scope: 'kalender'|'catat'): Promise<{ ok: true, userId: string } | { ok: false, status: 401|403, message: string }>`.
  - `bearerToken(headerValue: string|undefined): string|undefined` — ambil token dari `Authorization`, skema tidak peka huruf besar/kecil.

- [ ] **Step 1: Tulis tes yang gagal**

`tests/token.test.js` dengan `Db` palsu (objek biasa, bukan `fetch`) untuk `resolveToken`, dan `fetchImpl` palsu untuk `createSupabase`:
- `hashToken('abc')` → `'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'`.
- `resolveToken(db, undefined, 'catat')` dan `''` → `{ ok: false, status: 401, message: 'Tokennya nggak valid.' }`, tanpa memanggil `db`.
- Token `'  abc\n'` → `db.select` dipanggil dengan query berisi `token_hash=eq.ba7816bf…` dan `scope=eq.catat`.
- `db.select` mengembalikan `[]` → `401`.
- Baris ditemukan dan `getUserEmail` → `'demo@zendash.com'` → `{ ok: false, status: 403, message: 'Fitur ini cuma buat akun pribadi.' }`.
- Baris ditemukan, email lain → `{ ok: true, userId }`.
- `bearerToken('Bearer xyz')`, `bearerToken('bearer xyz')` → `'xyz'`; `bearerToken(undefined)`, `bearerToken('Basic xyz')` → `undefined`.
- `createSupabase` dengan `fetchImpl` palsu: `select('wallets', 'user_id=eq.u1')` memanggil URL `https://x.supabase.co/rest/v1/wallets?user_id=eq.u1` dengan header `apikey`; respons status 500 → melempar `SupabaseError` dengan `status === 500`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/token.test.js`
Expected: FAIL, module tidak ditemukan.

- [ ] **Step 3: Implementasi `api/_lib/supabase.js` dan `api/_lib/token.js`**

`resolveToken` memangkas token, lalu `db.select('access_tokens', 'select=user_id&token_hash=eq.<hash>&scope=eq.<scope>&limit=1')`. Nilai di query di-`encodeURIComponent`.

- [ ] **Step 4: Tulis `docs/sql/2026-12-15-access-tokens.sql`**

Isi: `create table public.access_tokens` dengan kolom sesuai spec (`user_id` references `auth.users(id) on delete cascade`, default `auth.uid()`; `scope` dengan `check (scope in ('kalender','catat'))`; `token_hash` unique); `unique (user_id, scope)`; `alter table … enable row level security`; policy select dan delete `auth.uid() = user_id`; policy insert `with check (auth.uid() = user_id and coalesce(auth.jwt() ->> 'email', '') <> 'demo@zendash.com')`. Tanpa policy update.

- [ ] **Step 5: Jalankan tes, pastikan lulus**

Run: `node --test tests/`
Expected: PASS semua tes.

- [ ] **Step 6: Commit**

```bash
git add api/_lib/supabase.js api/_lib/token.js docs/sql/2026-12-15-access-tokens.sql tests/token.test.js
git commit -m "Add Supabase REST client, token lookup and access_tokens SQL"
```

### Task 4: Endpoint `/api/kalender`

**Files:**
- Create: `api/kalender.js`
- Test: `tests/kalender-handler.test.js`

**Interfaces:**
- Consumes: `supabaseFromEnv`, `SupabaseError` (Task 3), `resolveToken` (Task 3), `buildCalendar` (Task 1), `todayWib`, `addDays` (Task 1).
- Produces: `module.exports = makeKalenderHandler(supabaseFromEnv)`; `module.exports.makeKalenderHandler(getDb: () => Db): (req, res) => Promise<void>`. `req`: `{ method, query, headers }`; `res`: Vercel/Node response (`res.status(n)`, `res.setHeader`, `res.send`).

- [ ] **Step 1: Tulis tes yang gagal**

Tes memakai `res` palsu yang merekam status, header, dan body, plus `Db` palsu:
- Token valid → status `200`, header `Content-Type: text/calendar; charset=utf-8`, `Cache-Control: private, max-age=300`, body diawali `BEGIN:VCALENDAR`.
- `db.select` dipanggil untuk `schedules` dengan filter `user_id=eq.<id>`, `date=gte.<today-30>`, `date=lte.<today+180>`, dan untuk `tasks` dengan `user_id`, `completed=eq.false`, serta rentang `deadline` yang sama.
- Token tidak ada → `401`, body `Tokennya nggak valid.`.
- Pemilik demo → `403`.
- `db.select` melempar `SupabaseError` → `503`, body `Lagi nggak bisa ambil data, coba lagi nanti.`.
- Method `POST` → `405`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/kalender-handler.test.js`
Expected: FAIL, module tidak ditemukan.

- [ ] **Step 3: Implementasi `api/kalender.js`**

Respons error berupa teks polos (`text/plain; charset=utf-8`). `getDb()` dipanggil di dalam `try` supaya env kosong juga jadi `503`.

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test tests/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/kalender.js tests/kalender-handler.test.js
git commit -m "Add calendar feed endpoint"
```

### Task 5: Endpoint `/api/catat`

**Files:**
- Create: `api/catat.js`
- Test: `tests/catat-handler.test.js`

**Interfaces:**
- Consumes: `supabaseFromEnv`, `SupabaseError`, `resolveToken`, `bearerToken` (Task 3); `CATEGORIES`, `walletName`, `validateCatat`, `successMessage` (Task 2); `todayWib` (Task 1).
- Produces: `module.exports = makeCatatHandler(supabaseFromEnv)`; `module.exports.makeCatatHandler(getDb: () => Db)`. Semua respons JSON `{ message }` kecuali GET sukses.

- [ ] **Step 1: Tulis tes yang gagal**

- GET dengan `Authorization: Bearer <token>` valid → `200`, body `{ wallets: [{ id: 'w1', name: 'BCA' }], categories: CATEGORIES }`; `select` ke `wallets` memakai `user_id=eq.<id>`.
- POST valid → `db.insert('transactions', row)` dengan `row` persis `{ type: 'expense', description: 'Bakso', amount: 25000, date: todayWib(), category: 'Food & Drinks', wallet_id: 'w1', note: '', user_id: '<id>' }`; status `201`, body `{ message: 'Tersimpan: Rp25.000 · Makan & minum · BCA' }`.
- POST dengan body string JSON (Vercel bisa memberi string kalau header Content-Type tidak tepat) → tetap di-parse.
- POST dompet milik orang lain (tidak ada di hasil `select` user) → `400`, `{ message: 'Dompetnya nggak ketemu.' }`, `insert` tidak dipanggil.
- Tanpa header → `401`; pemilik demo → `403`; `insert` melempar `SupabaseError` → `503` dengan `{ message: 'Lagi nggak bisa nyimpen, coba lagi nanti.' }`; method `PUT` → `405`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/catat-handler.test.js`
Expected: FAIL, module tidak ditemukan.

- [ ] **Step 3: Implementasi `api/catat.js`**

Body string di-`JSON.parse` di dalam `try`; gagal parse → teruskan `null` ke `validateCatat` (hasilnya `Datanya nggak kebaca.`).

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test tests/`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add api/catat.js tests/catat-handler.test.js
git commit -m "Add quick-entry endpoint"
```

### Task 6: Halaman "Sambungkan iPhone"

**Files:**
- Create: `js/token-util.js`, `js/iphone.js`, `iphone.html`
- Modify: `img/icons.svg` (symbol baru `id="denwa"`)
- Modify: rail dan tabbar di `index.html`, `schedule.html`, `wishlist.html`, `hobbies.html`, `dumpspaces.html`, `minigames.html`
- Modify: `css/zen.css` (`.tabbar` 7 kolom; gaya kartu langkah dan kotak token)
- Test: `tests/token-util.test.js`

**Interfaces:**
- Consumes: hash harus sama dengan `hashToken` (Task 3). Dari halaman: `requireAuth`, `getCurrentUser`, `supabaseClient` (`js/auth.js`); `esc`, `showToast`, `customConfirm`, `showLoading` (`js/common.js`).
- Produces (`js/token-util.js`, global browser dan `module.exports` kalau `module` ada):
  - `generateToken(): string` — 32 byte dari `crypto.getRandomValues`, base64url tanpa padding (43 karakter).
  - `sha256Hex(text: string): Promise<string>` — `crypto.subtle.digest('SHA-256', …)` → hex huruf kecil.
  - `calendarUrl(host: string, token: string): string` → `` `webcal://${host}/api/kalender?token=${encodeURIComponent(token)}` ``.

- [ ] **Step 1: Tulis tes yang gagal**

`tests/token-util.test.js`:
- `generateToken()` cocok `/^[A-Za-z0-9_-]{43}$/` dan dua panggilan berbeda.
- `await sha256Hex('abc') === hashToken('abc')` (impor `hashToken` dari `api/_lib/token.js`); juga untuk satu token hasil `generateToken()`.
- `calendarUrl('zenmanager-hazel.vercel.app', 'a+b')` → `'webcal://zenmanager-hazel.vercel.app/api/kalender?token=a%2Bb'`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test tests/token-util.test.js`
Expected: FAIL, module tidak ditemukan.

- [ ] **Step 3: Implementasi `js/token-util.js`**

Pakai `globalThis.crypto` (ada di browser dan Node 22).

- [ ] **Step 4: Jalankan tes, pastikan lulus**

Run: `node --test tests/`
Expected: PASS.

- [ ] **Step 5: Ikon dan navigasi**

Symbol `denwa` (HP dengan gelombang sinyal kecil) di `img/icons.svg`, mengikuti pola symbol lain: `viewBox="0 0 24 24"`, `<title>Telepon</title>`, garis `stroke="currentColor"` lebar 1.6–1.8, tanpa isi warna lain. Di keenam halaman: tambahkan `rail-link` ke `iphone.html` setelah Sudoku (`aria-label` dan `data-tip` "Sambungkan iPhone") dan `tab` dengan label `iPhone`. `.tabbar` jadi `repeat(7, 1fr)`.

- [ ] **Step 6: `iphone.html` dan `js/iphone.js`**

Kerangka halaman disalin dari `schedule.html` (head, rail, mobile bar, tabbar, script umum), `aria-current="page"` pada link iPhone, watermark `繋`, judul "Sambungkan iPhone". Isi tiga kartu dan perilakunya sesuai spec bagian 4. Detail yang diputuskan di sini:
- Status token dibaca dengan `supabaseClient.from('access_tokens').select('scope, created_at')`; tanggal ditampilkan `toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })`.
- Buat token: `generateToken` → `sha256Hex` → `delete` scope itu → `insert({ scope, token_hash })`. Gagal insert → toast `Gagal bikin token. Coba lagi bentar.`.
- Token baru ditampilkan di `<code>` dengan tombol "Salin" (`navigator.clipboard.writeText`, toast `Token disalin.`) dan teks "Token ini cuma muncul sekali. Simpan sekarang."; untuk scope kalender juga tombol link `calendarUrl(location.host, token)` berlabel "Langganan di Kalender Apple".
- Reset memakai `customConfirm('Token lama langsung nggak berlaku. Lanjut?', …)`.
- Akun demo dikenali dari `user.email === 'demo@zendash.com'`; kartu 2 dan 3 diganti `Fitur ini cuma buat akun pribadi.`.
- Panduan shortcut menulis URL lengkap `https://<location.host>/api/catat` dan header `Authorization` = `Bearer <token>`, mengikuti langkah 1–7 di spec bagian 3, lalu langkah pasang widget Shortcuts ukuran kecil.
- Panduan kalender: matikan "Remove Alerts" waktu subscribe; Settings → Calendar → Accounts → Fetch → setiap 15 menit; pasang widget Up Next di lockscreen.

- [ ] **Step 7: Cek tampilan**

Jalankan `npx serve .`, login dengan akun pribadi, buka `/iphone.html` di viewport 375×812 dan desktop, tema washi dan sumi. Pastikan: tabbar 7 kolom tidak terpotong atau tumpang tindih label; tombol ≥ 44px; token panjang tidak membuat halaman melebar (pakai `overflow-wrap: anywhere`); tidak ada error di console. Endpoint belum jalan di `serve`, jadi cukup cek pembuatan, tampilan, salin, dan reset token.

- [ ] **Step 8: Commit**

```bash
git add js/token-util.js js/iphone.js iphone.html img/icons.svg css/zen.css index.html schedule.html wishlist.html hobbies.html dumpspaces.html minigames.html tests/token-util.test.js
git commit -m "Add Connect iPhone page with personal tokens"
```

### Task 7: PWA dasar

**Files:**
- Create: `manifest.webmanifest`, `scripts/make-icons.js`, `img/apple-touch-icon.png`, `img/icon-192.png`, `img/icon-512.png`
- Modify: `<head>` di `index.html`, `schedule.html`, `wishlist.html`, `hobbies.html`, `dumpspaces.html`, `minigames.html`, `login.html`, `iphone.html`
- Modify: `css/zen.css` (`.mobile-bar` safe-area)

**Interfaces:**
- Consumes: warna `--paper: #F2F0EA` dan `--hanko: #B23A2E` dari `css/zen.css`.

- [ ] **Step 1: `scripts/make-icons.js`**

Script Node tanpa dependency (`node:zlib` untuk PNG) yang menggambar latar `#F2F0EA` penuh, kotak membulat `#B23A2E` selebar 68% di tengah, dan di dalamnya bingkai persegi `#F2F0EA` selebar 30% dengan tebal 5% (bentuk koin mon dari ikon `money`). Menulis tiga file di 180, 192, dan 512 px.

- [ ] **Step 2: Jalankan dan periksa**

Run: `node scripts/make-icons.js`
Expected: tiga PNG terbentuk; buka `img/icon-512.png` dan pastikan bentuknya sesuai.

- [ ] **Step 3: Manifest dan head**

`manifest.webmanifest`: `name` "Zen マネージャー", `short_name` "Zen", `lang` "id", `start_url` "/index.html", `scope` "/", `display` "standalone", `background_color` dan `theme_color` "#F2F0EA", ikon 192 dan 512 (`purpose: "any"`). Di setiap head: `<link rel="manifest" href="manifest.webmanifest">`, `<link rel="apple-touch-icon" href="img/apple-touch-icon.png">`, `<meta name="apple-mobile-web-app-capable" content="yes">`, `<meta name="apple-mobile-web-app-status-bar-style" content="default">`, `<meta name="apple-mobile-web-app-title" content="Zen">`, dan `viewport` ditambah `viewport-fit=cover`. `.mobile-bar` diberi `padding-top: calc(8px + env(safe-area-inset-top))`.

- [ ] **Step 4: Cek**

Run: `node -e "JSON.parse(require('fs').readFileSync('manifest.webmanifest','utf8'))"`
Expected: tanpa error. Lalu `npx serve .`, buka DevTools → Application → Manifest: nama, ikon, dan display terbaca tanpa peringatan; viewport 375×812 tetap rapi.

- [ ] **Step 5: Commit**

```bash
git add manifest.webmanifest scripts/make-icons.js img/apple-touch-icon.png img/icon-192.png img/icon-512.png css/zen.css *.html
git commit -m "Make Zen installable on the iPhone home screen"
```

### Task 8: Deploy dan uji di iPhone

**Files:**
- Modify: `README.md` (baris halaman "Sambungkan iPhone" di tabel, `api/` dan `tests/` di struktur, `node --test tests/` di cara menjalankan, `access_tokens` di daftar tabel RLS)

- [ ] **Step 1: README, lalu commit**

```bash
git add README.md
git commit -m "Document iPhone sync in README"
```

- [ ] **Step 2: Langkah pemilik proyek**

Pemilik proyek menjalankan `docs/sql/2026-12-15-access-tokens.sql` di SQL Editor Supabase dan mengisi `SUPABASE_SECRET_KEY` di Vercel untuk environment Preview dan Production. Implementer tidak pernah menerima atau menyimpan key ini.

- [ ] **Step 3: Push dan cek preview**

Push branch `iphone-sync`; Vercel membuat preview deploy. Di preview:
- `GET /api/kalender` tanpa token → `401`.
- Dengan token dari `iphone.html` → teks diawali `BEGIN:VCALENDAR` dan memuat jadwal akun.
- `GET /api/catat` dengan header Bearer → daftar dompet dan kategori.
- `POST /api/catat` → `201`, transaksi tampil di halaman Keuangan dan saldo berubah.
- Login akun demo → `iphone.html` menampilkan pesan akun pribadi; insert token langsung lewat client juga ditolak RLS.

- [ ] **Step 4: Uji di iPhone 11**

Install PWA dari Safari, login, subscribe kalender, buat dua shortcut, pasang widget Shortcuts dan Up Next. Tanda berhasil: catat satu pengeluaran dari widget < 10 detik dan muncul di Zen; jadwal hari ini terlihat di lockscreen setelah refresh Kalender.
