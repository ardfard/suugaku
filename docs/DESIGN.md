# Suugaku — Dokumen Keputusan Desain

> Situs latihan olimpiade matematika berbahasa Indonesia untuk satu anak, dari **kelas 1 SD sampai kelas 12 SMA**.
> Saat ini anak berusia 7 tahun (kelas 1–2), jadi konten awal paling lengkap di tahap itu, tetapi struktur, UX, dan data dirancang untuk 12 tingkat kelas.
> Istilah teknis tetap dalam bahasa Inggris.

Status: v0.2 (MVP), 29 November 2026.

---

## 1. Tujuan & Pengguna

**Pengguna utama:** siswa. Kebutuhannya berubah drastis selama 12 tahun:

| Tahap | Kelas | Usia | Karakter | Kompetisi acuan |
|---|---|---|---|---|
| **SD Awal** | 1–3 | 6–9 | Membaca masih pelan, belum lancar mengetik, fokus 10–15 menit | Kangaroo (Pre-Ecolier/Ecolier), KMNR, SASMO, HKIMO |
| **SD Akhir** | 4–6 | 9–12 | Membaca lancar, mulai berpikir abstrak | **OSN SD**, KMNR, IMSO, SASMO, Kangaroo (Ecolier/Benjamin) |
| **SMP** | 7–9 | 12–15 | Aljabar, mulai pembuktian sederhana | **OSN SMP**, AMC 8, Kangaroo (Benjamin/Cadet), SEAMO |
| **SMA** | 10–12 | 15–18 | Pembuktian penuh, sesi panjang | **OSN SMA**, AMC 10/12, AIME, seleksi IMO (TST) |

**Pengguna kedua:** orang tua. Mendampingi di awal, memantau kemajuan, dan mengatur profil. Peran orang tua mengecil seiring anak tumbuh.

**Ukuran keberhasilan:**
1. Siswa mau kembali besok (sesi teratur lebih penting daripada sesi panjang).
2. Penguasaan per topik naik dan terlihat di peta keterampilan.
3. Orang tua tahu topik yang lemah dalam waktu kurang dari 1 menit.
4. Struktur tetap bisa dipakai 10 tahun lagi: konten bertambah tanpa desain ulang.

## 2. Prinsip Pedagogi

| Keputusan | Alasan |
|---|---|
| **Konkret → Gambar → Abstrak (CPA)** di tahap SD | Anak kecil belajar dari benda/gambar dulu. Di SMP/SMA, visual tetap dipakai untuk geometri dan intuisi. |
| **Pelajaran pendek + latihan** di semua tahap | Pelajaran berisi 3–8 langkah. Panjang latihan menyesuaikan tahap (SD Awal 8–10 soal, SMA 5–8 soal yang lebih dalam). |
| **Contoh berpandu sebelum latihan** | Efek *worked example*: paling efektif untuk pemula di topik apa pun, berapa pun usianya. |
| **Cek pemahaman di dalam pelajaran** | Latihan mengingat kembali (*retrieval practice*). |
| **Petunjuk bertingkat (maks. 3)** | Siswa tidak buntu. Pemakaian petunjuk tercatat dan memengaruhi bintang. |
| **Penjelasan setelah salah** | Satu kesempatan mencoba lagi, lalu muncul penjelasan. |
| **Ulangan berjarak (kotak Leitner)** | Soal yang salah muncul lagi 1, 3, 7, lalu 14 hari kemudian di "Latihan Harian". |
| **Timer opsional, hanya di mode Tantangan/Simulasi** | Timer memicu kecemasan pada anak kecil. Siswa SMP/SMA butuh latihan manajemen waktu untuk lomba. |
| **Bintang per pelajaran (0–3), tanpa papan peringkat** | Motivasi tanpa perbandingan sosial. |
| **Pujian untuk usaha** | Pola pikir bertumbuh. |
| **Tingkat kesulitan 1–3 di setiap pelajaran** | Setara poin Kangaroo 3/4/5. Kesulitan absolut ditentukan oleh **level** pelajaran (lihat §3). |
| **Pembuktian dengan penilaian mandiri (SMP/SMA)** | Server tidak bisa menilai bukti tulisan. Siswa menulis di kertas, lalu membandingkan dengan solusi model dan rubrik poin (gaya OSN uraian). |
| **Boleh maju melampaui kelas** | Anak olimpiade sering belajar di atas kelasnya. Kelas di profil hanya untuk **rekomendasi**, bukan kunci. |

## 3. Struktur Kurikulum: Bidang × Level

Kurikulum berbentuk **matriks dua sumbu**, bukan daftar per kelas:

- **Bidang (domain)**: tetap sepanjang 12 tahun. Olimpiade memakai 4 bidang besar: Aljabar, Geometri, Teori Bilangan, Kombinatorika. Di SD Awal, bidang ini muncul dalam bentuk awalnya.
- **Level**: 1–12, setara kelas. Level menyatakan kesulitan absolut materi.

| Bidang (id, warna) | SD Awal (L1–3) | SD Akhir (L4–6) | SMP (L7–9) | SMA (L10–12) |
|---|---|---|---|---|
| **Bilangan** (`bilangan`, sky) → Teori Bilangan | Membilang, nilai tempat, genap/ganjil | Faktor, kelipatan, KPK/FPB, bilangan prima, pecahan | Keterbagian, sisa bagi, digit | Modular, Diophantine, FPB/Euclid, ordo |
| **Berhitung & Aljabar** (`aljabar`, coral) | Jumlah/kurang cerdas, soal cerita | Operasi campuran, pecahan, desimal, persamaan sederhana | Persamaan & SPL, eksponen, pemfaktoran, fungsi | Polinomial, ketaksamaan (AM-GM), barisan, persamaan fungsi |
| **Pola & Barisan** (`pola`, violet) | Pola gambar & bilangan | Barisan aritmetika, pola bangun | Barisan & deret, rekursi sederhana | Deret, rekursi, induksi |
| **Geometri** (`geometri`, teal) | Bangun datar/ruang, simetri, menghitung bangun | Keliling, luas, sudut, kubus | Pythagoras, kesebangunan, lingkaran, luas lanjut | Geometri Euclid (titik istimewa, kuasa titik), trigonometri, koordinat |
| **Kombinatorika** (`kombinatorika`, amber) | Membilang cermat, kemungkinan kecil | Aturan perkalian, membilang sistematis | Permutasi, kombinasi, peluang | Prinsip sarang merpati, inklusi-eksklusi, rekursi, invarian, graf |
| **Logika & Teka-teki** (`logika`, pink) | Urutan, timbangan, sudoku mini | Logika, benar–bohong, teka-teki kisi | Logika & strategi permainan | Invarian, monovarian, strategi (melebur ke Kombinatorika) |
| **Pengukuran** (`pengukuran`, lime) | Waktu, uang, panjang/berat | Satuan, kecepatan, jarak, waktu | (melebur ke Aljabar/Geometri) | — |

Hierarki konten: **Bidang → Unit (satu bidang, satu level) → Pelajaran → Langkah + Latihan**. Selain itu ada **Tantangan** (paket soal campuran gaya lomba, per unit atau per level) dan nantinya **Simulasi Lomba** (paket soal lomba asli/serupa dengan timer).

**Tahap (stage)** diturunkan dari level: `sd-awal` (1–3), `sd-akhir` (4–6), `smp` (7–9), `sma` (10–12). Tahap menentukan tema UX (lihat §4).

**Profil** menyimpan `grade` (kelas saat ini, 1–12). Beranda merekomendasikan unit dengan level = kelas (dan satu di atasnya), tetapi **Peta Kurikulum** menampilkan semua level, dan semua bisa dibuka.

**Latihan Harian:** 10 soal (5 di SMA) = soal ulangan jatuh tempo + soal baru dari pelajaran yang sudah dimulai. Ini tombol utama di beranda.

**Peta Keterampilan:** setiap pelajaran punya `skills`. Laporan menampilkan penguasaan per bidang per level (kisi bidang × level, berwarna menurut penguasaan).

**Rencana konten:** v0.1 lengkap untuk **level 1–2** (karena anak berusia 7 tahun), ditambah contoh unit di level 4, 7, dan 10 untuk menguji bahwa format dan UX bekerja di tahap lanjut. Level lain menyusul bertahap mengikuti umur anak (perkiraan: satu level di depan kelas anak).

## 4. Keputusan UX

**Desain dibuat di pen.dev:** `design/suugaku.pen` adalah acuan visual implementasi.

### Satu sistem desain, dua kepadatan
Kebutuhan anak 7 tahun dan remaja 16 tahun bertentangan (besar & ramah vs padat & serius). Solusinya satu sistem desain dengan **token per tahap**, bukan dua aplikasi:

| Token | SD Awal | SD Akhir | SMP / SMA |
|---|---|---|---|
| Ukuran teks soal | 28px | 22px | 18–20px |
| Target sentuh tombol jawaban | ≥ 64px | ≥ 56px | ≥ 48px |
| Font judul | Fredoka | Fredoka | Inter / Fredoka lebih tipis |
| Font isi | Andika | Andika | Inter |
| Tombol 🔊 bacakan | selalu tampil | tampil | disembunyikan (bisa diaktifkan di pengaturan) |
| Jawaban angka | papan angka di layar | papan angka + keyboard | kolom isian (keyboard) |
| Ilustrasi/emoji | banyak | sedang | minimal; visual matematis saja |
| Notasi | teks + emoji | teks + simbol sederhana | **KaTeX** penuh |

Tema mengikuti **level unit yang sedang dibuka**. Anak 7 tahun yang mencoba unit level 4 akan mendapat tampilan SD Akhir. Halaman navigasi (Beranda, Peta) mengikuti tahap profil.

### Keputusan umum
| Keputusan | Alasan |
|---|---|
| **Tablet dulu, responsif ke desktop & ponsel** | Anak kecil paling sering memakai tablet. Siswa SMA cenderung memakai laptop. |
| **Satu soal per layar, satu aksi utama** | Mengurangi beban kognitif di semua usia. |
| **Bacakan (Web Speech API `id-ID`)** | Untuk pembaca pemula. Disembunyikan jika suara tidak tersedia. |
| **Matematika dengan KaTeX (`$...$` di teks konten)** | Standar notasi; ringan dan cepat. |
| **Warna per bidang, konsisten 12 tahun** | Siswa mengenali bidang dari warnanya. Latar netral hangat; kontras WCAG AA. |
| **Umpan balik: warna + ikon + teks** | Tidak bergantung pada warna saja. |
| **Tanpa iklan, tautan keluar, atau chat** | Keamanan anak. |
| **Area orang tua dikunci PIN 4 digit** | Gerbang orang tua, bukan keamanan tinggi. |
| **Profil tanpa kata sandi (pilih avatar)** | Dipakai di rumah (self-hosted). |
| **Navigasi dangkal** | Beranda → Unit → Pelajaran/Latihan; maksimal 2 ketukan ke latihan. |
| **`prefers-reduced-motion` dihormati** | Aksesibilitas. |

### Token desain (dari `design/suugaku.pen`)
- Netral: `bg #FBF7F0`, `surface #FFFFFF`, `surface-2 #F4EEE3`, `line #E8DFD0`, `ink #1E2742`, `ink-2 #5A6378`, `ink-3 #8C93A3`. Aksi utama = `ink` (navy), teks putih.
- Status: `success #1F9D55 / tint #E3F6EA`, `warn #D9731A / tint #FFF0E0`, `star #F5B301`.
- Bidang (warna / tint): coral `#E8604F/#FDE9E5`, amber `#E39B12/#FDF1D9`, lime `#5FA82E/#EAF5DF`, teal `#12948F/#DDF3F1`, sky `#2F86D8/#E1EFFC`, violet `#7A5BE0/#EEE9FC`, pink `#D9518F/#FBE6F0`.
- Tema `stage`: `sd` (Fredoka/Andika, soal 30px, tombol jawaban 96px, radius 20) dan `remaja` (Inter, soal 20px, tombol 56px, radius 12). Notasi matematika: KaTeX (desain memakai STIX Two sebagai pengganti).
- Layar: `design/screens/*.png`; referensi HTML+Tailwind hasil ekspor: `design/reference/*.html`.
- Latar belakang tidak putih murni dan warna aksi utama tidak mencolok: anak fokus pada soal, warna dipakai untuk bidang dan umpan balik.

### Layar MVP
1. **Pilih Profil**: avatar + nama + kelas.
2. **Beranda**: sapaan, kartu "Latihan Harian", *streak*, "Untukmu" (unit rekomendasi sesuai kelas), lanjutkan pelajaran terakhir.
3. **Peta Kurikulum**: kisi bidang × level (tahap sebagai kelompok kolom); sel = unit dengan progres. Di ponsel/tablet tegak tampil per tahap dengan tab.
4. **Unit**: jalur pelajaran berurutan dengan bintang, plus tombol Tantangan.
5. **Pemutar Pelajaran**: langkah penjelasan/contoh/cek, bilah progres.
6. **Soal**: pilihan ganda, isian angka/jawaban singkat, atau pembuktian (penilaian mandiri).
7. **Umpan Balik**: panel bawah hijau (benar) / oranye (coba lagi) + penjelasan.
8. **Hasil Sesi**: bintang, jumlah benar, pujian usaha.
9. **Area Orang Tua**: ringkasan per profil, peta keterampilan (bidang × level), soal yang sering salah, kelola profil (nama, avatar, kelas).

## 5. Format Konten

JSON di `content/`, divalidasi saat server mulai (gagal cepat) dan oleh tes, lalu di-*embed* ke biner. Alasannya: konten ditulis agen/manusia lewat review kode, mudah di-*diff*, tidak butuh admin UI.

```
content/
  curriculum.json            # bidang + daftar unit (urutan)
  units/<unit_id>.json       # metadata unit + urutan pelajaran + tantangan
  lessons/<lesson_id>.json   # satu pelajaran + latihannya
  challenges/<id>.json       # paket tantangan
```

### curriculum.json
```json
{
  "domains": [
    { "id": "pola", "title": "Pola & Barisan", "color": "violet", "icon": "🔷",
      "description": "Temukan aturan tersembunyi." }
  ],
  "units": ["pola-l1-pola-gambar", "pola-l2-barisan-bilangan"]
}
```
`color` ∈ `coral | amber | lime | teal | sky | violet | pink`.

### units/<id>.json
```json
{
  "id": "pola-l1-pola-gambar",
  "domain": "pola",
  "level": 1,
  "title": "Pola Gambar",
  "description": "Menemukan gambar berikutnya dalam pola berulang.",
  "competitions": ["kangaroo-pre-ecolier", "kmnr"],
  "lessons": ["pola-gambar-berulang", "pola-gambar-tumbuh"],
  "challenges": ["tantangan-pola-l1"]
}
```
Konvensi id unit: `<domain>-l<level>-<slug>`. Nilai `competitions` yang dikenal: `kangaroo-pre-ecolier, kangaroo-ecolier, kangaroo-benjamin, kangaroo-cadet, kangaroo-junior, kangaroo-student, kmnr, sasmo, hkimo, seamo, imso, osn-sd, osn-smp, osn-sma, amc8, amc10, amc12, aime, imo`.

### lessons/<id>.json
```json
{
  "id": "pola-gambar-berulang",
  "unit": "pola-l1-pola-gambar",
  "title": "Pola Berulang",
  "summary": "Gambar yang muncul lagi dan lagi.",
  "skills": ["pola-berulang"],
  "steps": [
    { "type": "explain", "text": "Lihat! Gambarnya berulang.", "visual": { "kind": "emoji_row", "items": ["🍎","🍌","🍎","🍌"] } },
    { "type": "example", "problem": "Apa berikutnya? 🍎🍌🍎🍌🍎 ...", "visual": null,
      "solution": ["Polanya 🍎 lalu 🍌.", "Setelah 🍎 datang 🍌."] },
    { "type": "check", "problem": { "...": "Problem" } }
  ],
  "practice": [ { "...": "Problem" } ]
}
```

### Problem
```json
{
  "id": "pola-gambar-berulang-p01",
  "prompt": "Gambar apa yang berikutnya?",
  "visual": { "kind": "emoji_row", "items": ["🍎","🍌","🍎","🍌","🍎","❓"] },
  "answer": { "type": "choice", "options": ["🍎","🍌","🍇","🍊"], "correct": 1 },
  "hints": ["Lihat dua gambar pertama.", "Setelah 🍎 selalu ada ..."],
  "explanation": "Polanya 🍎🍌 berulang. Setelah 🍎 datang 🍌.",
  "difficulty": 1,
  "source": null
}
```
- Semua teks (`prompt`, `text`, `options`, `hints`, `explanation`, `solution`) boleh berisi KaTeX inline `$...$` atau blok `$$...$$`. Di level 1–3, hindari KaTeX kecuali benar-benar perlu.
- `source` (opsional): asal soal jika terinspirasi soal lomba, misal `"Terinspirasi OSN SD 2019"`. Jangan menyalin soal berhak cipta kata per kata.

Jenis jawaban (`answer.type`):
- `choice`: `options: [string]`, `correct: index` (2–5 pilihan; tantangan gaya Kangaroo/AMC memakai 5)
- `choice_visual`: `options: [Visual]`, `correct: index`
- `number`: `value: number` (bilangan bulat atau desimal). Opsional: `unit: string` untuk ditampilkan, misal "cm".
- `fraction`: `numerator`, `denominator` (diterima dalam bentuk ekuivalen; disederhanakan saat membandingkan)
- `text`: `accept: [string]` (jawaban singkat; dibandingkan tanpa memperhatikan huruf besar/kecil dan spasi; untuk ekspresi seperti `2^{10}`, hindari bila bisa diganti `number`)
- `proof`: `solution: [string]` (solusi model per langkah), `rubric: [{ "points": int, "criterion": string }]`. Siswa menilai sendiri ("Sudah", "Sebagian", "Belum"). Tidak dihitung salah/benar otomatis.

Jenis visual (`visual.kind`), digambar oleh frontend:
- `emoji_row`: `items: [string]`
- `emoji_grid`: `rows: [[string]]`
- `dots`: `groups: [int]`
- `ten_frame`: `filled: int`, `total: 10|20`
- `number_line`: `from`, `to`, `marks: [int]`, `jumps: [[from,to]]`
- `base_ten`: `hundreds?: int`, `tens: int`, `ones: int`
- `balance`: `left: [string]`, `right: [string]`, `tilt: "left"|"right"|"even"`
- `clock`: `hour`, `minute`
- `coins`: `items: [int]` (rupiah)
- `table`: `header: [string]`, `rows: [[string]]`
- `svg`: `svg: string` (SVG inline, wajib `viewBox`, tanpa `<script>`/event handler; gunakan `currentColor` agar ikut tema)

**Aturan bahasa:** bahasa Indonesia baku yang ramah. Level 1–3: kalimat ≤ 15 kata, nama lokal (Budi, Siti, Dewi, Andi, Rina), konteks lokal (rupiah, pasar, rambutan). Level 7+: istilah matematika baku sesuai buku OSN ("bilangan bulat positif", "buktikan bahwa"). Setiap soal wajib punya `explanation` (kecuali `proof`, yang memakai `solution`) dan minimal 1 `hints`.

## 6. Arsitektur Teknis

Mengikuti stack yang biasa dipakai: **satu biner Rust** dengan frontend ter-*embed*.

| Lapisan | Pilihan | Alasan |
|---|---|---|
| Server | **Axum 0.8 + Tokio** | Stack standar. |
| DB | **PostgreSQL + sqlx 0.8**, migrasi di `migrations/` | Riwayat jawaban 12 tahun butuh query laporan yang baik. |
| Konten | JSON di `content/`, `rust-embed`, divalidasi saat mulai | §5. |
| Frontend | **React 19 + TypeScript + Vite + Tailwind v4**, build dengan **bun** | Stack standar. |
| Routing | `react-router` | URL bisa di-*bookmark*. |
| Matematika | **KaTeX** | Ringan dan cepat. |
| Aset | `frontend/dist` di-*embed*, *fallback* SPA | Deploy = satu file. |
| Sesi | Cookie `suugaku_profile` (HttpOnly, SameSite=Lax). Cookie `suugaku_parent` bertanda tangan HMAC setelah PIN benar (12 jam). | Tidak perlu akun email. |
| PIN | Hash argon2 di `settings` | |
| Tes | `cargo test` (integrasi API dengan `TEST_DATABASE_URL`), validasi konten | Konten rusak gagal di tes, bukan di depan anak. |

**Penilaian jawaban di klien:** kunci jawaban dikirim bersama soal agar umpan balik instan. Klien mengirim hasil ke server untuk progres. Mode Simulasi Lomba nanti bisa memakai penilaian server.

### Model data
```
profiles(id uuid pk, name text, avatar text, grade int 1..12, created_at)
attempts(id bigserial, profile_id, problem_id text, lesson_id text null, unit_id text null,
         source text  -- 'lesson'|'practice'|'daily'|'challenge',
         result text  -- 'correct'|'incorrect'|'self_full'|'self_partial'|'self_none',
         first_try bool, hints_used int, duration_ms int, created_at)
lesson_progress(profile_id, lesson_id, unit_id, stars int, best_correct int, total int, completed_at, pk(profile_id, lesson_id))
challenge_progress(profile_id, challenge_id, stars, best_score, max_score, completed_at, pk)
review_items(profile_id, problem_id, lesson_id, box int, due_on date, pk(profile_id, problem_id))
activity_days(profile_id, day date, pk(profile_id, day))
settings(key text pk, value text)   -- parent_pin_hash, hmac_secret
```
Leitner: salah → box 1, jatuh tempo besok. Benar saat ulangan → box+1, interval [1, 3, 7, 14] hari; lewat box 4 = keluar. Bintang: ≥90% benar di percobaan pertama = 3, ≥70% = 2, selesai = 1. Penguasaan unit = rata-rata (bintang/3) pelajaran di unit itu.

### API (JSON, prefix `/api`)
```
GET    /healthz
GET    /api/profiles                        -> [{id,name,avatar,grade}]
POST   /api/profiles {name,avatar,grade}    -> profile   (butuh sesi orang tua jika PIN sudah diatur)
PATCH  /api/profiles/:id {name?,avatar?,grade?}          (orang tua)
DELETE /api/profiles/:id                                  (orang tua)
POST   /api/session {profile_id}            -> set cookie profil
DELETE /api/session
GET    /api/me                              -> {profile, stage, streak, stars_total, due_reviews, last_lesson?}
GET    /api/curriculum                      -> {domains, units:[{id,domain,level,stage,title,description,competitions,lesson_count,challenge_count,mastery,stars}]}
GET    /api/units/:id                       -> unit + [{lesson summary + stars}] + [{challenge summary + stars}]
GET    /api/lessons/:id                     -> pelajaran lengkap + level + stage
GET    /api/challenges/:id                  -> tantangan lengkap
GET    /api/daily                           -> {problems:[Problem + lesson_id + level]}
POST   /api/attempts {problem_id, lesson_id?, unit_id?, source, result, first_try, hints_used, duration_ms}
POST   /api/lessons/:id/complete {correct, total}            -> {stars}
POST   /api/challenges/:id/complete {score, max_score}       -> {stars}
GET    /api/parent/status                   -> {pin_set, unlocked}
POST   /api/parent/pin {pin, current_pin?}
POST   /api/parent/unlock {pin}
POST   /api/parent/lock
GET    /api/parent/report/:profile_id       -> {profile, skill_map:[{domain,level,mastery,attempts}], weak_problems, recent_days, lessons}
```
Endpoint siswa mengembalikan 401 `{"error": "..."}` jika belum memilih profil.

### Tantangan (challenges/<id>.json)
```json
{ "id": "tantangan-pola-l1", "unit": "pola-l1-pola-gambar", "level": 1, "title": "Tantangan Pola",
  "time_limit_minutes": null,
  "problems": [ { "...": "Problem", "points": 3 } ] }
```
`points` mengikuti gaya lomba: 3/4/5 (Kangaroo) atau 1 (OSN isian).

### Struktur repo
```
Cargo.toml, src/, migrations/, content/, frontend/, design/suugaku.pen, docs/DESIGN.md, Makefile
```
`make dev`: server (8080) + vite (5173, proxy `/api`). `make release`: satu biner.

## 6b. Akun & Deploy (v0.3)

Situs akan di-*deploy* ke server **dalang** (publik lewat tunnel Cloudflare), jadi butuh akun. Versi ini hanya **email + kata sandi**.

### Model
**Akun = keluarga (orang tua).** Satu akun memiliki banyak profil anak. Anak tidak punya akun sendiri; mereka tetap memilih avatar seperti sebelumnya.

| Keputusan | Alasan |
|---|---|
| Akun milik orang tua, profil anak di bawahnya | Anak 7 tahun tidak bisa mengelola email/kata sandi. Satu login di tablet keluarga, lalu anak memilih profil. |
| PIN orang tua tetap ada (per akun) | Perangkat tetap login. PIN mencegah anak membuka area orang tua. Kata sandi akun hanya dipakai saat masuk. |
| Sesi di server (tabel `sessions`), cookie `suugaku_session` acak 32 byte, yang disimpan hanya hash SHA-256-nya | Bisa dicabut (logout, ganti kata sandi). Tidak memakai JWT. |
| Sesi 30 hari, diperpanjang saat dipakai | Anak tidak perlu login ulang setiap minggu. |
| Cookie `HttpOnly`, `SameSite=Lax`, `Secure` di produksi | Standar. |
| Kata sandi: argon2id, panjang 8–128 karakter, tanpa aturan komposisi | Mengikuti NIST 800-63B: panjang lebih penting daripada simbol. |
| Pesan gagal masuk generik ("Email atau kata sandi salah") + verifikasi *dummy* bila email tidak ada | Tidak membocorkan email mana yang terdaftar. |
| Batas laju: masuk/daftar 10 per menit per IP; 5 gagal per 15 menit per email | Mencegah tebak kata sandi. IP diambil dari `CF-Connecting-IP`/`X-Forwarded-For` hanya jika `TRUST_PROXY=true`. |
| CSRF: SameSite=Lax + permintaan non-GET wajib JSON + header `Origin` dicek terhadap `ALLOWED_ORIGINS` di produksi | Cukup tanpa token CSRF terpisah. |
| Pendaftaran bisa ditutup: `REGISTRATION=open` (default) atau `closed` | Server pribadi: buka sebentar untuk membuat akun keluarga, lalu tutup. |
| Belum ada reset kata sandi lewat email | Belum ada pengirim email. Pengganti: perintah CLI `suugaku user reset-password <email>` di server. |
| Data lama tanpa pemilik diklaim akun pertama yang mendaftar | Progres dari masa sebelum ada akun tidak hilang. |

### Model data (tambahan)
```
users(id uuid pk, email text unique  -- disimpan lowercase + trim,
      password_hash text, parent_pin_hash text null, created_at, last_login_at)
sessions(token_hash bytea pk, user_id fk on delete cascade, created_at, last_seen_at, expires_at, user_agent text)
profiles.user_id uuid fk users on delete cascade   -- semua query profil/progres difilter per akun
```
`settings.parent_pin_hash` pindah ke `users.parent_pin_hash`. Cookie orang tua ditandatangani dengan id akun.

### API (tambahan)
```
POST /api/auth/register {email, password}  -> 201 {user:{id,email}} + cookie sesi
POST /api/auth/login    {email, password}  -> {user} + cookie sesi
POST /api/auth/logout                      -> 204 (hapus sesi + cookie profil & orang tua)
GET  /api/auth/me                          -> {user:{id,email}, registration_open}  | 401 unauthenticated
POST /api/auth/password {current_password, new_password} -> 204 (sesi lain dicabut)
GET  /api/auth/config                      -> {registration_open}   (publik, untuk halaman daftar)
```
Semua endpoint `/api` lain wajib login → 401 `{"code":"unauthenticated"}`. Urutan pengecekan: sesi akun → profil (`no_profile`) → orang tua (`parent_locked`). Kode error baru: `unauthenticated`, `invalid_credentials`, `email_taken`, `registration_closed`, `weak_password`, `invalid_email`.

### UX
- Layar baru (didesain di pen.dev): **Masuk** dan **Daftar**. Satu kolom, ramah, ditujukan ke orang tua ("Akun orang tua"). Tautan silang di antara keduanya.
- Setelah masuk → Pilih Profil (alur lama).
- Area orang tua mendapat bagian **Akun**: email, ganti kata sandi, keluar.
- Tombol keluar tidak ditaruh di layar anak, supaya anak tidak keluar tanpa sengaja.

### Deploy ke dalang
Mengikuti pola bunamateur:
- Folder `/opt/suugaku/releases/<sha>`, dengan symlink `current`, dijalankan oleh `suugaku.service` di `127.0.0.1:8050`.
- PostgreSQL lokal (role dan database `suugaku`). Ingress lewat cloudflared ke `suugaku.ngublag.com`.
- `deploy/bootstrap-server.sh` dipakai sekali (idempoten). `deploy/deploy.sh` berisi *health gate* dan rollback otomatis.
- Variabel lingkungan produksi: `APP_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true`, `ALLOWED_ORIGINS`, `REGISTRATION`.

## 7. Di Luar Lingkup MVP (sengaja)
- OAuth, verifikasi email, reset kata sandi lewat email, 2FA.
- Papan peringkat, toko hadiah.
- Audio rekaman manusia (pakai TTS browser).
- Editor konten di web.
- Simulasi lomba dengan penilaian server; unggah foto jawaban pembuktian.
- Konten level 3, 5–6, 8–9, 11–12 (menyusul mengikuti umur anak).

## 8. Pertanyaan untuk Umpan Balik
- Apakah tingkat kesulitan level 1–2 pas?
- Apakah suara TTS cukup jelas?
- Apakah perlu hadiah yang lebih kuat (stiker, koleksi)?
- Kompetisi mana yang jadi target utama tiap tahap?

## Lampiran: Log Keputusan
| Tanggal | Keputusan |
|---|---|
| 2026-11-29 | Stack: Axum + sqlx/Postgres + React/Vite/Tailwind, satu biner (mengikuti proyek bunamateur). |
| 2026-11-29 | Penilaian di klien, progres di server. |
| 2026-11-29 | Profil tanpa kata sandi + gerbang PIN orang tua. |
| 2026-11-29 | Konten JSON statis yang divalidasi tes. |
| 2026-11-29 | Desain UX di pen.dev (`design/suugaku.pen`). |
| 2026-11-29 | **Cakupan diperluas ke kelas 1–12.** Kurikulum = matriks bidang × level; tema UX per tahap; jenis jawaban `fraction`, `text`, `proof`; KaTeX. |
| 2026-11-29 | **Leitner:** hanya "benar di percobaan pertama" (atau bukti `self_full`) yang dihitung berhasil. Benar setelah mencoba ulang tetap masuk kotak 1, karena anak belum benar-benar menguasainya. Kotak hanya naik bila soal sudah jatuh tempo. |
| 2026-11-29 | **Latihan Harian** punya isian "refresh" (soal lama yang paling lama tidak dikerjakan) agar kartu harian tidak kosong setelah beberapa hari. |
| 2026-11-29 | **Penilaian bukti** memakai centang per butir rubrik (sesuai desain SMA), bukan tiga tombol Sudah/Sebagian/Belum: semua poin = `self_full`, nol = `self_none`, selain itu `self_partial`. |
| 2026-11-29 | **Skor tantangan:** poin hanya didapat jika benar di percobaan pertama (seperti lomba). Bukti mendapat poin sebanding dengan rubrik yang dicentang. |
| 2026-11-29 | **Level 4–6** memakai tema `sd` dengan ukuran tengah (`data-tier=sd-akhir`), sesuai tabel token §4. |
| 2026-11-29 | **Area orang tua** terbuka sampai PIN dibuat (dengan spanduk "Buat PIN"). Lima kali salah PIN = jeda 60 detik. Zona waktu "hari ini" = WIB (`TZ_OFFSET_MINUTES`). |
| 2026-11-29 | Kartu ringkasan orang tua memakai jendela 14 hari (bukan 30 hari seperti di desain) agar sama dengan data laporan. |
