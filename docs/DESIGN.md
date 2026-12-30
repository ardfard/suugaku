# Suugaku — Dokumen Keputusan Desain

> Situs latihan olimpiade matematika berbahasa Indonesia untuk anak **SD (kelas 1–6)**.
> Saat ini anak berusia 7 tahun (kelas 1–2), jadi konten awal paling lengkap di tahap itu, tetapi struktur, UX, dan data dirancang untuk 6 tingkat kelas SD. SMP dan SMA akan dibuat sebagai situs terpisah.
> Istilah teknis tetap dalam bahasa Inggris.

Status: v0.4, 29 November 2026.

---

## 1. Tujuan & Pengguna

**Pengguna utama:** siswa SD. Kebutuhannya berubah cukup besar antara kelas 1 dan kelas 6:

| Tahap | Kelas | Usia | Karakter | Kompetisi acuan |
|---|---|---|---|---|
| **SD Awal** | 1–3 | 6–9 | Membaca masih pelan, belum lancar mengetik, fokus 10–15 menit | Kangaroo (Pre-Ecolier/Ecolier), KMNR, SASMO, HKIMO |
| **SD Akhir** | 4–6 | 9–12 | Membaca lancar, mulai berpikir abstrak, sesi lebih panjang | **OSN SD**, KMNR, IMSO, SASMO, Kangaroo (Ecolier/Benjamin) |

**Pengguna kedua:** orang tua. Mendampingi di awal, memantau kemajuan, dan mengatur profil.

**Di luar cakupan:** SMP dan SMA (OSN SMP/SMA, AMC, pembuktian). Kebutuhannya (notasi penuh, pembuktian, sesi panjang, tampilan remaja) cukup berbeda sehingga lebih baik menjadi situs terpisah daripada satu aplikasi dengan dua kepribadian.

**Ukuran keberhasilan:**
1. Siswa mau kembali besok (sesi teratur lebih penting daripada sesi panjang).
2. Penguasaan per topik naik dan terlihat di peta keterampilan.
3. Orang tua tahu topik yang lemah dalam waktu kurang dari 1 menit.
4. Struktur bisa dipakai sampai kelas 6: konten bertambah tanpa desain ulang.

## 2. Prinsip Pedagogi

| Keputusan | Alasan |
|---|---|
| **Konkret → Gambar → Abstrak (CPA)** | Anak SD belajar dari benda/gambar dulu. Di SD Akhir, visual tetap dipakai untuk pecahan, geometri, dan intuisi. |
| **Pelajaran pendek + latihan** | Pelajaran berisi 3–8 langkah, latihan 8–10 soal. |
| **Contoh berpandu sebelum latihan** | Efek *worked example*: paling efektif untuk pemula. |
| **Cek pemahaman di dalam pelajaran** | Latihan mengingat kembali (*retrieval practice*). |
| **Petunjuk bertingkat (maks. 3)** | Siswa tidak buntu dan anak kecil tidak dihukum karena meminta bantuan. Pemakaian petunjuk tidak mengurangi bintang, tetapi tetap dicatat di `attempts` (`hints_used`) dan disertakan di laporan orang tua. |
| **Penjelasan setelah salah** | Satu kesempatan mencoba lagi, lalu muncul penjelasan. |
| **Ulangan berjarak (kotak Leitner)** | Soal yang salah muncul lagi 1, 3, 7, lalu 14 hari kemudian di "Latihan Harian". |
| **Timer opsional, hanya di mode Tantangan/Simulasi** | Timer memicu kecemasan pada anak kecil. Siswa SD Akhir yang ikut OSN SD nantinya perlu latihan waktu. |
| **Bintang per pelajaran (0–3), tanpa papan peringkat** | Motivasi tanpa perbandingan sosial. Dihitung hanya dari ketepatan percobaan pertama, tanpa penalti petunjuk (lihat §6). |
| **Pujian untuk usaha** | Pola pikir bertumbuh. |
| **Album stiker usaha & penguasaan (tanpa streak/kecepatan)** | Stiker diberikan secara deterministik untuk ketekunan (mencoba ulang setelah salah, memakai petunjuk lalu berhasil, jumlah usaha latihan) dan penguasaan (pelajaran, unit, bidang, tantangan, simulasi) — tidak pernah untuk *streak*, login harian, atau kecepatan. |
| **Tingkat kesulitan 1–3 di setiap pelajaran** | Setara poin Kangaroo 3/4/5. Kesulitan absolut ditentukan oleh **level** pelajaran (lihat §3). |
| **Boleh maju melampaui kelas** | Anak olimpiade sering belajar di atas kelasnya. Kelas di profil hanya untuk **rekomendasi**, bukan kunci. |

## 3. Struktur Kurikulum: Bidang × Level

Kurikulum berbentuk **matriks dua sumbu**, bukan daftar per kelas:

- **Bidang (domain)**: tetap dari kelas 1 sampai 6. Ini bentuk awal dari 4 bidang besar olimpiade (Aljabar, Geometri, Teori Bilangan, Kombinatorika), ditambah Logika dan Pengukuran yang khas soal SD.
- **Level**: 1–6, setara kelas. Level menyatakan kesulitan absolut materi.

| Bidang (id, warna) | SD Awal (L1–3) | SD Akhir (L4–6) |
|---|---|---|
| **Bilangan** (`bilangan`, sky) | Membilang, nilai tempat, genap/ganjil | Faktor, kelipatan, KPK/FPB, bilangan prima, pecahan, sisa bagi, digit |
| **Berhitung & Aljabar** (`aljabar`, coral) | Jumlah/kurang cerdas, soal cerita | Operasi campuran, pecahan, desimal, persamaan sederhana, perbandingan |
| **Pola & Barisan** (`pola`, violet) | Pola gambar & bilangan | Barisan aritmetika, pola bangun, suku ke-n |
| **Geometri** (`geometri`, teal) | Bangun datar/ruang, simetri, menghitung bangun | Keliling, luas, sudut, volume kubus/balok, jaring-jaring |
| **Kombinatorika** (`kombinatorika`, amber) | Membilang cermat, kemungkinan kecil | Aturan perkalian, membilang sistematis, peluang sederhana |
| **Logika & Teka-teki** (`logika`, pink) | Urutan, timbangan, sudoku mini | Logika, benar–bohong, teka-teki kisi, strategi permainan |
| **Pengukuran** (`pengukuran`, lime) | Waktu, uang, panjang/berat | Satuan, kecepatan, jarak, waktu, debit |

Hierarki konten: **Bidang → Unit (satu bidang, satu level) → Pelajaran → Langkah + Latihan**. Selain itu ada **Tantangan** (paket soal campuran gaya lomba, per unit) dan nantinya **Simulasi Lomba** (paket soal mirip lomba dengan timer, terutama untuk OSN SD).

**Tahap (stage)** diturunkan dari level: `sd-awal` (1–3) dan `sd-akhir` (4–6). Tahap menentukan kepadatan tampilan (lihat §4).

**Profil** menyimpan `grade` (kelas saat ini, 1–6). Beranda merekomendasikan unit dengan level = kelas (dan satu di atasnya), tetapi **Peta Kurikulum** menampilkan semua level, dan semua bisa dibuka.

**Latihan Harian:** 10 soal = soal ulangan jatuh tempo + soal baru dari pelajaran yang sudah dimulai. Ini tombol utama di beranda.

**Peta Keterampilan:** setiap pelajaran punya `skills`. Laporan menampilkan penguasaan per bidang per level (kisi bidang × level, berwarna menurut penguasaan).

**Rencana konten:** lengkap untuk **level 1–3** (anak sekarang kelas 2, jadi satu level di depan sudah tersedia), dan **level 4** (satu unit dengan 3 pelajaran per bidang; tantangan bertingkat dari gaya Kangaroo Ecolier/KMNR sampai OSN SD tingkat kabupaten). Level 5–6 menyusul mengikuti umur anak.

### Backlog Silabus L5–L6 (OSN SD & IMSO)

Konten level 5–6 ditunda sampai anak mendekati kelas 4–5. Targetnya adalah `osn-sd` (tingkat kabupaten → provinsi → nasional), `imso`, `kmnr`, `sasmo`, dan `kangaroo-benjamin`, tetap memakai tahap/tema `sd-akhir` yang sudah ada serta memperdalam fondasi dari L3–L4.

| Bidang | Level 5 | Level 6 | Fondasi L3–L4 yang Diperdalam |
|---|---|---|---|
| **Bilangan** (`bilangan`) | Ciri keterbagian (*divisibility rules*: 2, 3, 4, 5, 6, 8, 9, 10, 11, dan faktor koprima); faktorisasi prima, banyak faktor & jumlah faktor, bilangan kuadrat/kubik, FPB/KPK lewat faktorisasi prima | Sisa pembagian & aritmetika modular sederhana (*modular remainders*), pola digit terakhir (*last digit*) pangkat/perkalian, sistem sisa sederhana (Teorema Sisa Tiongkok), pecahan bersusun & soal teori bilangan OSN/IMSO | `faktor-dan-fpb`, `kelipatan-dan-kpk`, `banyak-faktor-dan-sisa-bagi` |
| **Berhitung & Aljabar** (`aljabar`) | Operasi pecahan & desimal (penjumlahan/pengurangan beda penyebut, perkalian/pembagian pecahan, operasi desimal, serta konversi pecahan–desimal–persen); perbandingan & proporsi (*ratios & proportions*: senilai, berbalik nilai, perbandingan bertingkat, persen); rata-rata (*averages*: gabungan, tertimbang, perubahan rata-rata saat data ditambah/diganti); soal umur & metode pengandaian (*age & chicken-and-rabbit / assumption method* lanjutan: 3 jenis benda, skor minus, kelebihan–kekurangan) | Perubahan rasio (jumlah tetap, selisih tetap, satu bagian tetap), sistem persamaan linear 2–3 variabel lewat eliminasi/substitusi SD, campuran & konsentrasi persen, manipulasi aljabar dan sifat distributif/faktorisasi angka besar | `pecahan-bagian`, `pecahan-kumpulan`, `urutan-operasi`, `jumlah-dan-selisih`, `perbandingan-dan-pengandaian` |
| **Pola & Barisan** (`pola`) | Barisan bertingkat (beda tingkat dua), barisan Fibonacci/rekursif sederhana, pola siklus & kalender (*periodic patterns* dan digit terakhir) | Deret teleskopik sederhana (pecahan berpola $\frac{1}{n(n+1)}$), pola konfigurasi geometri/bilangan poligonal lanjutan, tabel bilangan 2D & spiral (gaya OSN/IMSO) | `tabel-bilangan`, `suku-ke-n`, `jumlah-deret`, `pola-gambar-dan-kelipatan` |
| **Geometri** (`geometri`) | Lingkaran (*circles*: keliling, luas, busur, juring, dan gabungan); perbandingan luas daerah berarsir (*shaded-area ratios*: segitiga sama tinggi/sama alas, trapesium, potong–pindah); jaring-jaring kubus (*cube nets*) & posisi muka dadu | Tampak bangun ruang 3D (*3D views*: tampak atas, depan, dan samping / *top/front/side*), tumpukan kubus & kubus dicat, volume/luas permukaan kubus–balok–prisma; lingkaran beririsan (daun/tembereng) & perbandingan luas arsiran kompleks (model kupu-kupu/setengah luas) | `keliling-gabungan`, `mengenal-sudut`, `luas-segitiga-gabungan`, `jarum-jam-dan-luas-arsiran` |
| **Kombinatorika** (`kombinatorika`) | Prinsip Sarang Merpati (*Pigeonhole Principle* lanjutan: sisa bagi, pasangan angka, warna/kisi); rute pada kisi (*grid paths* dengan hambatan, titik wajib, segitiga Pascal); prinsip inklusi–eksklusi 2–3 himpunan | Membilang dengan pembagian kasus & permutasi/kombinasi SD (unsur sama, susunan melingkar sederhana, metode bintang-batang/*stars and bars* dasar), peluang majemuk & komplemen gaya OSN/IMSO | `pasti-dapat`, `suka-dua-duanya`, `aturan-perkalian`, `peluang-sederhana`, `strategi-membilang-dan-peluang` |
| **Logika & Teka-teki** (`logika`) | Invarian & paritas (*invariants/parity*: genap–ganjil, pewarnaan papan catur/domino, sisa bagi tetap pada operasi berulang); deduksi logika & kriptaritma perkalian/pengurangan bertingkat | Strategi permainan (*game strategies*: strategi simetri, langkah terakhir / kelipatan, posisi menang–kalah kerja mundur); prinsip ekstremal sederhana & teka-teki penimbangan/turnamen (poin menang–seri–kalah) | `tabel-logika`, `jujur-dan-bohong`, `kriptaritma`, `kontradiksi-dan-simpanan` |
| **Pengukuran** (`pengukuran`) | Skala & peta, konversi satuan luas/volume (`cm²`–`m²`–`ha`, `cm³`–`liter`–`m³`), kecepatan rata-rata & perjalanan bertahap | Laju kerja bersama (*work-rate* & pipa isi–kuras gabungan), gerak relatif di lintasan melingkar dan arus sungai (searah/berlawanan arus), perbandingan waktu/kecepatan | `jarak-waktu-kecepatan`, `konversi-satuan`, `gerak-relatif-dan-debit` |

**Catatan implementasi saat mulai mengisi L5–L6:**
- Ikuti struktur L4: 1 unit = 3 pelajaran + 1 tantangan bertingkat OSN/IMSO (poin 3/4/5).
- Cantumkan label `skill` per soal pada pelajaran multi-keterampilan agar substitusi soal saudara pada ulangan Leitner (§6) tetap tepat sasaran.
- Wajibkan visual SVG untuk soal geometri, jaring-jaring kubus, tampak 3D, dan kisi (tanpa data yang hanya muncul di gambar).
- Jalankan audit kunci jawaban buta sebelum konten dirilis.

## 4. Keputusan UX

**Desain dibuat di pen.dev:** `design/suugaku.pen` adalah acuan visual implementasi.

### Satu sistem desain, dua kepadatan
Anak kelas 1 dan kelas 6 sama-sama anak SD, tetapi kelas 1 butuh tombol besar dan suara, sedangkan kelas 6 butuh lebih banyak teks dan notasi. Solusinya satu tema dengan **token per tahap**:

| Token | SD Awal (L1–3) | SD Akhir (L4–6) |
|---|---|---|
| Ukuran teks soal | 30px | 24px |
| Target sentuh tombol jawaban | ≥ 96px tinggi | ≥ 72px tinggi |
| Font judul / isi | Fredoka / Andika | Fredoka / Andika |
| Tombol 🔊 bacakan | selalu tampil | tampil |
| Jawaban angka | papan angka di layar | papan angka + keyboard |
| Ilustrasi/emoji | banyak | sedang |
| Notasi | teks + emoji | teks + KaTeX untuk pecahan, pangkat, dan simbol |

Tema mengikuti **level unit yang sedang dibuka**. Anak 7 tahun yang mencoba unit level 4 mendapat tampilan SD Akhir. Halaman navigasi (Beranda, Peta) mengikuti tahap profil.

### Keputusan umum
| Keputusan | Alasan |
|---|---|
| **Tablet dulu, responsif ke desktop & ponsel** | Anak SD paling sering memakai tablet. |
| **Satu soal per layar, satu aksi utama** | Mengurangi beban kognitif. |
| **Bacakan (Web Speech API `id-ID`)** | Untuk pembaca pemula. Disembunyikan jika suara tidak tersedia. |
| **Matematika dengan KaTeX (`$...$` di teks konten)** | Untuk pecahan dan simbol di SD Akhir; ringan dan cepat. |
| **Warna per bidang, konsisten dari kelas 1 sampai 6** | Siswa mengenali bidang dari warnanya. Latar netral hangat; kontras WCAG AA. |
| **Umpan balik: warna + ikon + teks** | Tidak bergantung pada warna saja. |
| **Tanpa iklan, tautan keluar, atau chat** | Keamanan anak. |
| **Area orang tua dikunci PIN 4 digit** | Gerbang orang tua, bukan keamanan tinggi. |
| **Profil anak tanpa kata sandi (pilih avatar)** | Akun orang tua sudah login di perangkat (§6b). |
| **Navigasi dangkal** | Beranda → Unit → Pelajaran/Latihan; maksimal 2 ketukan ke latihan. |
| **`prefers-reduced-motion` dihormati** | Aksesibilitas. |

### Token desain (dari `design/suugaku.pen`)
- Netral: `bg #FBF7F0`, `surface #FFFFFF`, `surface-2 #F4EEE3`, `line #E8DFD0`, `ink #1E2742`, `ink-2 #5A6378`, `ink-3 #8C93A3`. Aksi utama = `ink` (navy), teks putih.
- Status: `success #1F9D55 / tint #E3F6EA`, `warn #D9731A / tint #FFF0E0`, `star #F5B301`.
- Bidang (warna / tint): coral `#E8604F/#FDE9E5`, amber `#E39B12/#FDF1D9`, lime `#5FA82E/#EAF5DF`, teal `#12948F/#DDF3F1`, sky `#2F86D8/#E1EFFC`, violet `#7A5BE0/#EEE9FC`, pink `#D9518F/#FBE6F0`.
- Tema `stage`: `sd` dengan dua kepadatan, `sd-awal` (soal 30px, tombol jawaban 96px) dan `sd-akhir` (soal 24px, tombol 72px). Radius 20/12.
- Layar: `design/screens/*.png`; referensi HTML+Tailwind hasil ekspor: `design/reference/*.html`. Layar SMA lama (09, 10) dihapus.
- Latar belakang tidak putih murni dan warna aksi utama tidak mencolok: anak fokus pada soal, warna dipakai untuk bidang dan umpan balik.

### Layar MVP
1. **Pilih Profil**: avatar + nama + kelas (1–6).
2. **Beranda**: sapaan, kartu "Latihan Harian", *streak*, "Untukmu" (unit rekomendasi sesuai kelas), lanjutkan pelajaran terakhir.
3. **Peta Kurikulum**: kisi bidang × level 1–6 (SD Awal dan SD Akhir sebagai kelompok kolom); sel = unit dengan progres. Di ponsel tampil per tahap dengan tab.
4. **Unit**: jalur pelajaran berurutan dengan bintang, plus tombol Tantangan.
5. **Pemutar Pelajaran**: langkah penjelasan/contoh/cek, bilah progres.
6. **Soal**: pilihan ganda (bergambar atau teks), isian angka, pecahan, atau jawaban singkat.
7. **Umpan Balik**: panel bawah hijau (benar) / oranye (coba lagi) + penjelasan.
8. **Hasil Sesi**: bintang, jumlah benar, pujian usaha.
9. **Area Orang Tua**: ringkasan per profil, peta keterampilan (bidang × level), soal yang sering salah, cetak lembar kerja (soal yang sering salah dan Tantangan, dengan kunci jawaban), kelola profil (nama, avatar, kelas), akun.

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
Konvensi id unit: `<domain>-l<level>-<slug>`. Nilai `competitions` yang dikenal: `kangaroo-pre-ecolier, kangaroo-ecolier, kangaroo-benjamin, kmnr, sasmo, hkimo, seamo, imso, osn-sd`.

### lessons/<id>.json
```json
{
  "id": "pola-gambar-berulang",
  "unit": "pola-l1-pola-gambar",
  "title": "Pola Berulang",
  "summary": "Gambar yang muncul lagi dan lagi.",
  "skills": ["pola-berulang"],
  "discussion_prompt": "Ajak anak menyusun sendok dan garpu bergantian di meja makan, lalu minta ia menebak benda berikutnya.",
  "steps": [
    { "type": "explain", "text": "Lihat! Gambarnya berulang.", "visual": { "kind": "emoji_row", "items": ["🍎","🍌","🍎","🍌"] } },
    { "type": "example", "problem": "Apa berikutnya? 🍎🍌🍎🍌🍎 ...", "visual": null,
      "solution": ["Polanya 🍎 lalu 🍌.", "Setelah 🍎 datang 🍌."] },
    { "type": "check", "problem": { "...": "Problem" } }
  ],
  "practice": [ { "...": "Problem" } ]
}
```
- `discussion_prompt` (opsional, maksimal 300 karakter): ajakan diskusi singkat "Ayo diskusi" untuk orang tua & anak (utama pada level 1–2), ditampilkan di ringkasan selesai pelajaran dan laporan orang tua.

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
- `skill` (opsional): slug keterampilan spesifik soal; untuk soal pelajaran harus tercantum di `lesson.skills`. Dipakai agar substitusi soal saudara (*sibling*) saat ulangan hanya mencocokkan keterampilan yang sama pada pelajaran multi-keterampilan.

Jenis jawaban (`answer.type`):
- `choice`: `options: [string]`, `correct: index` (2–5 pilihan; tantangan gaya Kangaroo/AMC memakai 5)
- `choice_visual`: `options: [Visual]`, `correct: index`
- `number`: `value: number` (bilangan bulat atau desimal). Opsional: `unit: string` untuk ditampilkan, misal "cm".
- `fraction`: `numerator`, `denominator` (diterima dalam bentuk ekuivalen; disederhanakan saat membandingkan)
- `text`: `accept: [string]` (jawaban singkat; dibandingkan tanpa memperhatikan huruf besar/kecil dan spasi; untuk ekspresi seperti `2^{10}`, hindari bila bisa diganti `number`)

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

**Aturan bahasa:** bahasa Indonesia baku yang ramah. Level 1–3: kalimat ≤ 15 kata, nama lokal (Budi, Siti, Dewi, Andi, Rina), konteks lokal (rupiah, pasar, rambutan). Level 4–6: istilah matematika baku sesuai buku OSN SD ("bilangan asli", "faktor persekutuan"), kalimat boleh lebih panjang. Setiap soal wajib punya `explanation` dan minimal 1 `hints`.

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
profiles(id uuid pk, name text, avatar text, grade int 1..6, created_at)
attempts(id bigserial, profile_id, problem_id text, lesson_id text null, unit_id text null,
         source text  -- 'lesson'|'practice'|'daily'|'challenge'|'simulasi',
         result text  -- 'correct'|'incorrect',
         first_try bool, hints_used int, duration_ms int, created_at)
lesson_progress(profile_id, lesson_id, unit_id, stars int, best_correct int, total int, completed_at, pk(profile_id, lesson_id))
challenge_progress(profile_id, challenge_id, stars, best_score, max_score, completed_at, pk)
review_items(profile_id, problem_id, lesson_id, box int, due_on date, pk(profile_id, problem_id))
activity_days(profile_id, day date, pk(profile_id, day))
settings(key text pk, value text)   -- parent_pin_hash, hmac_secret
```
Leitner: salah → box 1, jatuh tempo besok. Benar saat ulangan → box+1, interval [1, 3, 7, 14] hari; lewat box 4 = keluar. Di kotak genap (2 dan 4), Latihan Harian mengganti soal ulangan pelajaran dengan soal saudara (*sibling*) berketerampilan efektif sama (`problem.skill`, atau satu-satunya keterampilan pada pelajaran tunggal; pelajaran multi-keterampilan tanpa label tetap memakai soal asli) dan selisih `difficulty` maksimal 1, diurutkan menurut pelajaran yang sama (atau pelajaran lain yang sudah dimulai dengan level, bidang, dan keterampilan sama), kedekatan `difficulty`, lalu belum dicoba / tanggal lokal paling lama; `POST /api/attempts` tetap mencatat `problem_id` yang dikerjakan dan memajukan item Leitner milik `review_problem_id`. Bintang: ≥90% benar di percobaan pertama = 3, ≥70% = 2, selesai = 1 (tanpa penalti petunjuk; `hints_used` tetap dicatat di `attempts` dan dikembalikan di `recent_attempts` pada laporan orang tua). Penguasaan unit = rata-rata (bintang/3) pelajaran di unit itu.

### API (JSON, prefix `/api`)
```
GET    /healthz
GET    /api/profiles                        -> [{id,name,avatar,grade}]
POST   /api/profiles {name,avatar,grade}    -> profile   (butuh sesi orang tua jika PIN sudah diatur)
PATCH  /api/profiles/:id {name?,avatar?,grade?}          (orang tua)
DELETE /api/profiles/:id                                  (orang tua)
POST   /api/session {profile_id}            -> set cookie profil
DELETE /api/session
GET    /api/me                              -> {profile, stage, streak, stars_total, due_reviews, stickers_earned, stickers_total, last_lesson?}
GET    /api/stickers                        -> {stickers:[{id,title,description,emoji,category,earned,progress,target}], earned_count, total_count}
GET    /api/curriculum                      -> {domains, units:[{id,domain,level,stage,title,description,competitions,lesson_count,challenge_count,mastery,stars}]}
GET    /api/units/:id                       -> unit + [{lesson summary + stars}] + [{challenge summary + stars}]
GET    /api/lessons/:id                     -> pelajaran lengkap + level + stage
GET    /api/challenges/:id                  -> tantangan lengkap
GET    /api/simulasi                        -> daftar simulasi campuran + skor terbaik
GET    /api/simulasi/:id                    -> simulasi lengkap (bagian berbobot poin + soal teresolusi)
GET    /api/daily                           -> {problems:[Problem + lesson_id + level]}
POST   /api/attempts {problem_id, lesson_id?, unit_id?, source, result, first_try, hints_used, duration_ms, review_problem_id?}
POST   /api/lessons/:id/complete {correct, total}            -> {stars}
POST   /api/challenges/:id/complete {score, max_score}       -> {stars}
POST   /api/simulasi/:id/complete {score, max_score}         -> {stars}
GET    /api/parent/status                   -> {pin_set, unlocked}
POST   /api/parent/pin {pin, current_pin?}
POST   /api/parent/unlock {pin}
POST   /api/parent/lock
GET    /api/parent/report/:profile_id       -> {profile, skill_map:[{domain,level,mastery,attempts}], weak_problems, recent_attempts, lesson_signals, recent_days, lessons, challenges, simulasi}
GET    /api/parent/challenges               -> [{id,title,level,stage,domain,domain_title,unit_id,unit_title,problem_count,max_score}]
GET    /api/parent/challenges/:id           -> challenge + answers (lembar kerja)
```
Endpoint siswa mengembalikan 401 `{"error": "..."}` jika belum memilih profil.

### Tantangan (challenges/<id>.json)
```json
{ "id": "tantangan-pola-l1", "unit": "pola-l1-pola-gambar", "level": 1, "title": "Tantangan Pola",
  "time_limit_minutes": null,
  "problems": [ { "...": "Problem", "points": 3 } ] }
```
`points` mengikuti gaya lomba: 3/4/5 (Kangaroo) atau 1 (OSN isian).

`time_limit_minutes` (tantangan dan simulasi) adalah durasi hitung mundur **opsional**. Aplikasi hanya menawarkannya pada tahap SD Akhir; pada SD Awal nilainya diabaikan. Anak menyalakannya sendiri di soal pertama dan boleh mematikannya kapan saja. Saat waktu habis, anak memilih melihat hasil (soal yang belum dijawab bernilai 0 poin dan tidak masuk ulangan; paket yang belum tuntas tidak dicatat sebagai selesai dan tidak memberi bintang) atau melanjutkan tanpa timer.

### Simulasi Campuran (simulasi/<id>.json)
```json
{ "id": "kangaroo-pre-ecolier-1", "title": "Simulasi Kangaroo Pre-Ecolier 1",
  "description": "...", "levels": [1, 2], "time_limit_minutes": null,
  "sections": [ { "title": "Bagian A · 3 Poin", "points": 3, "problem_ids": ["..."] } ] }
```
Simulasi merujuk `problem_id` yang sudah ada di pelajaran/tantangan sehingga kepemilikan unit, penguasaan keterampilan, dan ulangan Leitner tetap utuh. ID simulasi divalidasi agar tidak bentrok dengan ID tantangan karena v1 berbagi tabel `challenge_progress`.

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
- Konten level 5–6 (menyusul mengikuti umur anak).
- SMP dan SMA (situs terpisah).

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
| 2026-11-29 | **Skor tantangan:** poin hanya didapat jika benar di percobaan pertama (seperti lomba). Bukti mendapat poin sebanding dengan rubrik yang dicentang. |
| 2026-11-29 | **Level 4–6** memakai tema `sd` dengan ukuran tengah (`data-tier=sd-akhir`), sesuai tabel token §4. |
| 2026-11-29 | **Area orang tua** terbuka sampai PIN dibuat (dengan spanduk "Buat PIN"). Lima kali salah PIN = jeda 60 detik. Zona waktu "hari ini" = WIB (`TZ_OFFSET_MINUTES`). |
| 2026-11-29 | Kartu ringkasan orang tua memakai jendela 14 hari (bukan 30 hari seperti di desain) agar sama dengan data laporan. |
| 2026-11-29 | **Cakupan dipersempit ke SD (kelas 1–6).** SMP/SMA akan menjadi situs terpisah. Level 1–6, `grade` 1–6, tema `remaja` dan jenis jawaban `proof` dihapus. Konten L7/L10 dihapus, level 3 ditambahkan. |
| 2026-11-29 | Lisensi: Apache-2.0. Repo publik di GitHub dengan CI/CD ke dalang. |
| 2026-11-30 | Kode klaim data lama (profil tanpa akun + PIN di `settings`) dihapus: data produksi sudah dimiliki akun. |
| 2026-12-02 | **Bintang bebas penalti petunjuk:** bintang dihitung murni dari ketepatan percobaan pertama agar anak kecil tidak dihukum karena meminta bantuan; `hints_used` tetap dicatat di `attempts` dan disertakan di laporan orang tua (§2, §6). |
| 2026-12-02 | **Simulasi campuran (`content/simulasi/<id>.json`):** merujuk `problem_id` yang sudah ada dalam bagian berbobot poin (3/4/5) agar kepemilikan unit tunggal dan Leitner tetap utuh; v1 berbagi `challenge_progress` dengan validasi anti-bentrok ID dan `attempts.source = 'simulasi'`. |
| 2026-12-02 | **Album stiker ketekunan & penguasaan (`/stiker`, `GET /api/stickers`):** diturunkan secara deterministik tanpa tabel unlock terpisah dari `attempts`, `lesson_progress`, dan `challenge_progress` (dengan indeks komposit `idx_attempts_profile_problem_created` untuk query *comeback* per soal unik); merayakan usaha bangkit setelah salah, pemakaian petunjuk, dan penguasaan unit/bidang — tidak pernah memberi hadiah untuk *streak* atau kecepatan (§2). |
| 2026-12-26 | **Substitusi soal saudara pada ulangan Leitner (`suugaku-jjz`):** pada kotak genap (2 dan 4), `GET /api/daily` mengganti soal ulangan pelajaran dengan soal `practice` saudara berketerampilan efektif sama (`problem.skill`, atau satu-satunya keterampilan pada pelajaran tunggal; pelajaran multi-keterampilan tanpa label tetap memakai soal asli) dan selisih `difficulty` maksimal 1 (prioritas: pelajaran yang sama, lalu pelajaran lain yang sudah dimulai dengan level, bidang, dan keterampilan sama; diurutkan menurut kedekatan `difficulty`, tanggal lokal percobaan terakhir, timestamp, lalu indeks) dan menyertakan `review_problem_id`. Kotak 1 dan 3 tetap mengulang soal asli; soal tantangan tidak diganti. `POST /api/attempts` mencatat `problem_id` yang dikerjakan di `attempts` tetapi memajukan/mereset `review_items` milik `review_problem_id`. |
| 2026-12-26 | **Backlog silabus L5–L6 OSN SD & IMSO (`suugaku-qmf`):** daftar topik olimpiade L5–L6 di seluruh 7 bidang dicatat di §3 (`Backlog Silabus L5–L6`) lengkap dengan pemetaan fondasi L3–L4 dan catatan implementasi (3 pelajaran + tantangan bertingkat, label `skill` per soal, visual SVG, audit kunci jawaban buta). Konten tetap ditunda sampai anak mendekati kelas 4–5. |
| 2026-12-29 | **Hitung mundur opsional SD Akhir (`suugaku-716`):** `time_limit_minutes` = 40 pada ketujuh tantangan L4 (10 soal, ±4 menit per soal). Timer mati secara bawaan, tidak pernah ditawarkan di SD Awal, dan tidak memengaruhi bintang atau stiker; layar hasil hanya menampilkan catatan waktu yang netral (§2, §5). |
