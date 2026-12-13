# Product Requirements Document (PRD) — PDF & Photo Utility Web App (PDFAlat)

## 1. Ringkasan Eksekutif & Latar Belakang

### 1.1 Masalah
Banyak layanan pengolahan PDF dan foto populer (seperti iLovePDF, ILoveIMG, atau editor foto daring) menerapkan batasan jumlah file, batasan ukuran, pembatasan fitur harian, serta mewajibkan pengguna untuk mendaftar atau masuk (*login*) demi mengakses fungsi dasar—atau mengunggah dokumen dan foto pribadi ke server pihak ketiga. Hal ini menghambat produktivitas dan menurunkan privasi pengguna.

### 1.2 Solusi
Membangun aplikasi web utilitas **PDF & Foto (15 alat: 10 Alat PDF + 5 Alat Foto)** yang **100% gratis, tanpa login, tanpa registrasi, dan tanpa batasan buatan**. Aplikasi dirancang dengan pendekatan *client-side first* (pemrosesan langsung di browser pengguna menggunakan WebAssembly, Web Worker, Canvas 2D API, dan JavaScript modern) sehingga:
- **Privasi terjaga**: Seluruh dokumen PDF dan foto pengguna diproses lokal di browser tanpa pernah diunggah ke server.
- **Performa cepat**: Tidak ada latensi unggah/unduh jaringan untuk operasi lokal.
- **Akses instan**: Buka halaman, jatuhkan file (*drag & drop*), atur opsi, proses, dan unduh.

### 1.3 Target Pengguna
Pelajar, mahasiswa, pekerja kantoran, desainer ringan, pelamar kerja/CPNS (yang sering membutuhkan PDF maksimal KB tertentu dan pas/potong foto ukuran cetak `cm`), freelancer, dan siapa saja yang membutuhkan alat PDF & foto cepat tanpa friksi akun atau iklan yang mengganggu.

---

## 2. Prinsip Produk (Non-Negotiable)

1. **Zero Friction / No Auth**: Tidak ada halaman login, tidak ada tombol daftar, tidak ada modal paywall, tidak ada unggahan file ke server, dan tidak ada cookie tracking yang mengganggu.
2. **Tool-First Interface**: Pengguna langsung melihat **Section Alat PDF (10 alat)** dan **Section Alat Foto (5 alat)** secara terpisah di halaman utama (*above the fold*), disertai navigasi cepat `PDF | Foto` di header tanpa halaman pemasaran yang bertele-tele.
3. **Client-Side First**: Seluruh pemrosesan PDF maupun foto berjalan 100% di browser. Abstraksi `ConversionAdapter` tetap dipertahankan sebagai titik ekstensi di masa depan bila dibutuhkan backend opsional, namun default aplikasi berjalan tanpa server backend.
4. **Feedback Jelas & Transparan**: Setiap proses berat menampilkan *progress bar* nyata, tombol **Batalkan**, perbandingan ukuran sebelum-sesudah (`1 KB = 1024 byte`), status ketercapaian target ukuran, serta peringatan jujur bila dokumen PDF terenkripsi, dirasterisasi (teks tidak dapat diseleksi lagi), atau foto mengalami *upscaling*.

---

## 3. Tech Stack (Versi Terbaru)

AI Agent wajib menggunakan versi stabil terbaru berikut:

- **Framework**: Next.js `16.4.x` (App Router, Turbopack, React `19.3`)
- **Bahasa**: TypeScript (Strict Mode, dilarang menggunakan `any`)
- **Styling**: Tailwind CSS `4.3.x` (CSS-first configuration menggunakan `@theme`, tanpa `tailwind.config.js`)
- **UI Components**: `shadcn/ui` terbaru (`npx shadcn@latest init`, style `new-york`, Tailwind v4 & OKLCH tokens, `sonner` untuk notifikasi toast)
- **Ikon**: `lucide-react` (stroke `1.5px` atau `1.75px`)
- **State Management**: React State / `zustand` (ringan, untuk state workspace editor dan riwayat Undo/Redo pada `Edit PDF` & `Atur PDF`)
- **Drag & Drop**: `@dnd-kit/core` dan `@dnd-kit/sortable` (untuk urutan halaman/file yang responsif di desktop & mobile)
- **Unit Testing**: `vitest` (untuk logika murni algoritma kompresi target ukuran, konversi satuan/DPI, koordinat crop, dan manipulasi metadata JPG/PNG)

### Library Pemrosesan PDF & Dokumen
- **Manipulasi Struktur PDF**: `pdf-lib` (Merge, Split, Rotate, Organize, Image-to-PDF, Flatten Edit)
- **Rendering & Preview PDF**: `pdfjs-dist` (Render halaman ke `<canvas>` untuk thumbnail, preview, rasterisasi kompresi, dan PDF-to-Image, dijalankan secara non-blocking dengan Web Worker)
- **Arsip Multi-File**: `jszip` (Mengunduh banyak file hasil split/kompresi/konversi PDF maupun foto sekaligus dalam satu `.zip`)
- **Kompresi PDF (Level & Target Ukuran)**: Pendekatan berlapis 100% client-side di browser (`1 KB = 1024 byte`):
  - *Level Ringan*: Optimasi struktur objek (`pdf-lib` dengan `useObjectStreams: true`) tanpa merasterisasi teks.
  - *Level Rekomendasi & Ekstrem*: Rasterisasi halaman terukur & kompresi JPEG via `pdfjs-dist` + `canvas.toBlob('image/jpeg', quality)` dengan variasi DPI dan kualitas.
  - *Mode Target Ukuran (KB/MB)*: Dipakai oleh **Kompres PDF** (per file) dan opsi batas ukuran pada **Gabungkan PDF**:
    1. Jika ukuran file asli sudah `<= targetBytes`, kembalikan file asli.
    2. Coba optimasi struktural tanpa rasterisasi (`useObjectStreams: true`); jika memenuhi target, selesai (teks tetap vektor).
    3. Jika belum cukup, jalankan rasterisasi bertahap pada daftar **DPI `[150, 120, 96, 72]`** dengan *binary search* kualitas JPEG pada rentang **`0.35` sampai `0.85`** untuk memilih **kualitas tertinggi** yang hasilnya `<= targetBytes`.
    4. Jika seluruh kombinasi masih melebihi target, kembalikan kandidat ukuran terkecil beserta peringatan; jika hasil melalui tahap rasterisasi, tampilkan catatan bahwa teks pada PDF tidak bisa diseleksi lagi.
- **Konversi Word <-> PDF**:
  - *Tier 1 (Default Client-Side / Zero-Backend)*:
    - **PDF ke Word**: Ekstraksi teks, gaya, hyperlink, garis pemisah, dan tata letak kolom menggunakan `pdfjs-dist` lalu pembentukan file `.docx` menggunakan library `docx`. Jika PDF berupa hasil scan tanpa lapisan teks, sistem memberi peringatan jelas bahwa dokumen berbasis gambar tidak dapat diekstrak (tanpa OCR).
    - **Word ke PDF**: Parsing `.docx` ke HTML terstruktur menggunakan `mammoth` di dalam `iframe` terisolasi (dengan stylesheet warna hex eksplisit agar aman dari token `oklch()` Tailwind CSS v4), lalu dirender ke PDF multi-halaman via `jsPDF` dengan pemecahan halaman berbasis blok DOM agar teks tidak terpotong di tengah baris.
  - *Tier 2 (Arsitektur Siap Ekstensi)*: Abstraksi melalui interface `ConversionAdapter` sehingga di masa depan dapat dihubungkan ke API Route / backend konversi tanpa mengubah kode UI.

### Library Pemrosesan Foto (Alat Foto)
- **Rendering & Encoding Foto**: Web Canvas 2D API + `createImageBitmap(file, { imageOrientation: "from-image" })` agar seluruh foto JPG/PNG/WebP otomatis menghormati orientasi **EXIF** saat di-decode.
- **Potong & Ubah Ukuran Presisi**: `react-easy-crop` (di-import dinamis) dengan model bingkai terkunci di tengah (*locked crop aspect frame*, gambar digeser & di-zoom di belakangnya), dipadukan dengan fungsi perhitungan murni dari resolusi asli (*natural pixels*) yang diuji dengan unit test.
- **Konversi HEIC/HEIF**: Decoder HEIC client-side yang berjalan di dalam **Web Worker** (agar main thread UI tetap responsif saat memproses foto iPhone/HEIC secara batch).
- **Metadata DPI Cetak**: Manipulasi biner murni client-side pada header JFIF APP0 (JPG) dan chunk `pHYs` (PNG) untuk menulis informasi DPI agar ukuran cetak `cm`/`mm` akurat di software pembaca cetak.
- **Manajemen Memori Foto**: Penutupan wajib `ImageBitmap.close()` segera setelah kanvas selesai disalin dan `URL.revokeObjectURL()` saat file diganti, dihapus, atau komponen *unmount*.

---

## 4. Spesifikasi Detail Fitur & Alur UX

Setiap fitur memiliki rute independen (`/gabungkan-pdf`, `/pisahkan-pdf`, `/kompres-foto`, dst.) dengan pola UX seragam:
**State 1: Upload Zone** -> **State 2: Workspace & Konfigurasi** (untuk **Potong Foto**: didahului langkah **Pilih Ukuran** yang tetap dapat diubah kapan saja di editor) -> **State 3: Processing** -> **State 4: Result & Download**.

### Bagian A — Alat PDF (10 Fitur)

### 4.1 Gabungkan PDF (`/gabungkan-pdf`)
- **Fungsi**: Menggabungkan 2 atau lebih file PDF menjadi 1 file PDF, dengan opsi pembatasan ukuran keluaran.
- **Alur UX**:
  1. Unggah multi-file PDF (*drag & drop* atau tombol pilih file).
  2. Tampilkan daftar/grid file dengan thumbnail halaman pertama, nama file, jumlah halaman, dan ukuran file.
  3. Pengguna dapat mengubah urutan file dengan *drag & drop* (`@dnd-kit`), menambah file lagi, atau menghapus file tertentu.
  4. Di panel samping, pilih **Ukuran Keluaran**:
     - **Tanpa Batas** (*default*): langsung menggabungkan tanpa kompresi tambahan.
     - **Maksimal (KB/MB)**: input target angka + pilihan satuan `KB` / `MB` (`1 KB = 1024 byte`), serta tombol preset cepat **`200 KB`**, **`500 KB`**, **`1 MB`**, **`2 MB`**, **`5 MB`**.
  5. Klik **"Gabungkan PDF"** -> sistem menggabungkan dokumen dulu; jika opsi batas ukuran aktif dan hasil gabungan melebihi target, sistem otomatis menjalankan mesin kompresi Target Ukuran (bagian 4.3) secara bertahap dengan progress real-time dan tombol **Batalkan**.
  6. Pada layar hasil, tampilkan **total ukuran input**, **ukuran akhir**, **status target** (tercapai / sudah di bawah batas / hasil terkecil beserta peringatan jika tidak tercapai + info rasterisasi bila teks tak lagi dapat diseleksi), lalu unduh hasil (`gabungan.pdf`).

### 4.2 Pisahkan PDF (`/pisahkan-pdf`)
- **Fungsi**: Memisahkan halaman dari 1 file PDF menjadi beberapa file atau mengekstrak halaman tertentu.
- **Alur UX**:
  1. Unggah 1 file PDF.
  2. Tampilkan grid seluruh thumbnail halaman bernomor.
  3. Panel samping menyediakan 3 mode:
     - **Pilih Halaman**: Klik langsung thumbnail halaman yang ingin diekstrak.
     - **Rentang Kustom**: Input rentang teks (contoh: `1-3, 5, 8-10`) dengan opsi *gabungkan semua rentang jadi 1 PDF* atau *pisah per rentang*.
     - **Pisahkan Semua**: Setiap halaman menjadi 1 file PDF terpisah.
  4. Jika hasil > 1 file, otomatis dikemas dalam `.zip`.

### 4.3 Kompres PDF (`/kompres-pdf`)
- **Fungsi**: Memperkecil ukuran file PDF dengan kontrol tingkat kualitas atau **Target Ukuran** per file (`1 KB = 1024 byte`).
- **Alur UX**:
  1. Unggah 1 atau beberapa file PDF.
  2. Pilih mode kompresi di panel samping (Radio Card):
     - **Kompresi Ringan**: Kualitas tinggi, teks tetap vektor, pengurangan ukuran moderat (`useObjectStreams: true`).
     - **Kompresi Rekomendasi**: Seimbang antara keterbacaan dan ukuran file (rasterisasi terukur).
     - **Kompresi Ekstrem**: Ukuran sekecil mungkin (cocok untuk dokumen scan/lampiran email).
     - **Target Ukuran**: Input angka + satuan **`KB` / `MB`** dengan preset cepat **`200 KB`**, **`500 KB`**, **`1 MB`**, **`2 MB`**, berlaku **per file** (`1 KB = 1024 byte`).
       - *Urutan mesin*: (1) Jika ukuran asli `<= target`, kembalikan file asli; (2) Coba optimasi struktural tanpa rasterisasi (`useObjectStreams: true`); (3) Jika masih di atas target, rasterisasi halaman dengan urutan DPI **`150 → 120 → 96 → 72`** menggunakan *binary search* kualitas JPEG **`0.35–0.85`** untuk memilih kualitas tertinggi yang memenuhi target.
  3. Selama pemrosesan, tampilkan progress bar real-time dan tombol **Batalkan** (`AbortController`).
  4. Setelah selesai, tampilkan perbandingan metrik yang jelas per file maupun total: `Ukuran Awal -> Ukuran Akhir (Hemat XX%)`, status target per file, peringatan jika target tidak tercapai (memberikan hasil terkecil), serta pemberitahuan bila hasil melalui rasterisasi sehingga teks tidak bisa diseleksi lagi. Jika mengunggah lebih dari 1 file, hasil otomatis dikemas dalam `.zip`.

### 4.4 PDF ke Word (`/pdf-ke-word`)
- **Fungsi**: Mengonversi dokumen PDF menjadi file Microsoft Word (`.docx`) yang dapat diedit.
- **Alur UX**:
  1. Unggah 1 file PDF.
  2. Tampilkan info halaman & catatan transparan bahwa PDF berbasis teks (*text-selectable*) akan mempertahankan struktur paragraf dengan baik, sedangkan PDF hasil scan tidak didukung OCR.
  3. Klik **"Konversi ke Word"** -> jika teks tidak ditemukan tampilkan peringatan jelas; jika tersedia hasilkan dan unduh `.docx`.

### 4.5 Word ke PDF (`/word-ke-pdf`)
- **Fungsi**: Mengonversi file `.docx` menjadi dokumen PDF siap cetak.
- **Alur UX**:
  1. Unggah 1 atau beberapa file `.docx`.
  2. Tampilkan preview dokumen singkat & opsi ukuran halaman (A4 / Letter) dan margin.
  3. Klik **"Konversi ke PDF"** -> hasilkan dan unduh `.pdf` (atau `.zip` jika > 1 file).

### 4.6 Edit PDF (`/edit-pdf`)
- **Fungsi**: Menambahkan anotasi, teks, tanda tangan, bentuk, atau gambar di atas halaman PDF.
- **Alur UX**:
  1. Unggah 1 file PDF.
  2. Workspace terdiri dari:
     - **Top Toolbar**: Pilih alat (`Pilih/Geser`, `Tambah Teks`, `Gambar Bebas/Tanda Tangan`, `Bentuk: Kotak/Garis`, `Sisipkan Gambar`), Undo/Redo, Zoom In/Out.
     - **Sidebar Kiri**: Navigasi thumbnail halaman untuk berpindah halaman dengan cepat.
     - **Canvas Utama**: Area kerja interaktif per halaman.
     - **Panel Properti Kontekstual**: Ukuran font, warna teks/garis (Hitam, Biru, Merah, Putih), ketebalan garis.
  3. Klik **"Simpan PDF"** -> semua elemen di-flatten permanen ke dalam PDF baru via `pdf-lib` dengan memperhitungkan rotasi halaman (`/Rotate`), `CropBox`, serta normalisasi gambar `.webp` ke PNG/JPEG.

### 4.7 PDF ke Foto (`/pdf-ke-foto`)
- **Fungsi**: Mengubah halaman PDF menjadi file gambar (`.jpg` atau `.png`).
- **Alur UX**:
  1. Unggah 1 file PDF.
  2. Preview grid halaman; pengguna bisa memilih "Semua Halaman" atau memilih halaman tertentu.
  3. Opsi di panel samping:
     - **Format**: `JPG` atau `PNG`.
     - **Resolusi / Kualitas**: Standar (150 DPI) atau Tinggi (300 DPI).
  4. Unduh 1 gambar langsung (jika 1 halaman) atau file `.zip` (jika banyak halaman).

### 4.8 Foto ke PDF (`/foto-ke-pdf`)
- **Fungsi**: Mengonversi 1 atau banyak gambar (`.jpg`, `.jpeg`, `.png`, `.webp`) menjadi 1 file PDF. Gambar `.webp` dan orientasi EXIF dinormalisasi via `<canvas>` / `createImageBitmap` menjadi PNG/JPEG sebelum disematkan oleh `pdf-lib`.
- **Alur UX**:
  1. Unggah banyak gambar sekaligus.
  2. Tampilkan grid preview gambar yang bisa diurutkan ulang (*drag & drop*), diputar per gambar, atau dihapus.
  3. Panel samping:
     - **Orientasi**: Potret / Lanskap / Otomatis.
     - **Ukuran Halaman**: A4 / Letter / Sesuaikan Ukuran Gambar.
     - **Margin**: Tanpa Margin / Kecil / Besar.
  4. Klik **"Buat PDF"** -> unduh hasil.

### 4.9 Putar PDF (`/putar-pdf`)
- **Fungsi**: Memutar orientasi halaman PDF ($90^\circ$ searah jarum jam, $90^\circ$ berlawanan, atau $180^\circ$).
- **Alur UX**:
  1. Unggah 1 file PDF.
  2. Tampilkan grid thumbnail semua halaman.
  3. Pengguna dapat:
     - Memutar **semua halaman sekaligus** lewat tombol di panel samping.
     - Memutar **halaman individual** lewat tombol putar yang muncul di tiap kartu thumbnail.
  4. Thumbnail langsung berotasi secara visual (animasi halus) sebelum file final digenerate.

### 4.10 Atur PDF (`/atur-pdf`)
- **Fungsi**: Mengelola urutan halaman, menghapus halaman yang tidak diinginkan, atau menyisipkan halaman dari PDF lain.
- **Alur UX**:
  1. Unggah 1 file PDF (dengan tombol **"+ Tambah PDF"** untuk menyisipkan halaman dari dokumen lain).
  2. Grid thumbnail interaktif mendukung:
     - *Drag & drop* untuk mengurutkan ulang halaman.
     - Tombol **Hapus** pada tiap halaman (dengan dukungan Undo).
     - Tombol **Duplikat** halaman.
     - Tombol **Urutkan Terbalik (Reverse)** di toolbar.
  3. Klik **"Simpan Perubahan"** -> unduh PDF baru.

---

### Bagian B — Alat Foto (5 Fitur Client-Side)

Bagian **Alat Foto** tampil terpisah dari section Alat PDF di halaman utama dan dapat diakses cepat lewat navigasi `PDF | Foto` di header. Seluruh alat foto memproses gambar 100% di browser, menerima **JPG, PNG, dan WebP** (kecuali alat HEIC), otomatis menghormati **orientasi EXIF**, dan mengemas hasil banyak file menjadi satu arsip **`.zip`**.

### 4.11 Kompres Foto (`/kompres-foto`)
- **Fungsi**: Memperkecil ukuran file foto (1 atau banyak file sekaligus) menggunakan mode **Target Ukuran** atau **Slider Kualitas**.
- **Alur UX**:
  1. Unggah 1 atau beberapa foto (`JPG`, `PNG`, `WebP`).
  2. Di panel samping, pilih mode:
     - **Target Ukuran**: input angka `KB` / `MB` (`1 KB = 1024 byte`) dengan preset **`100 KB`**, **`200 KB`**, **`500 KB`**, **`1 MB`**. Opsi centang *"Turunkan dimensi jika kualitas saja tidak cukup"* (aktif secara default, bisa dimatikan).
     - **Slider Kualitas**: pilih persentase kualitas (`10%–100%`) untuk kontrol kompresi langsung (catatan jelas bila format output PNG bersifat lossless).
  3. Klik **"Kompres Foto"** -> proses asinkron dengan progress & tombol **Batalkan**.
  4. Tampilkan perbandingan ukuran (`Awal -> Akhir`), peringatan jika target tidak tercapai (mengembalikan hasil terkecil), lalu unduh 1 file langsung atau `.zip` bila > 1 file.

### 4.12 Ubah Ukuran Foto (`/ubah-ukuran-foto`)
- **Fungsi**: Mengubah dimensi 1 atau banyak foto berdasarkan piksel, persentase, atau sentimeter (tanpa memotong foto).
- **Alur UX**:
  1. Unggah 1 atau beberapa foto (`JPG`, `PNG`, `WebP`).
  2. Di panel samping, pilih satuan ukuran:
     - **Piksel (`px`)**: input Lebar dan Tinggi (`16–10.000 px`).
     - **Persen (`%`)**: skala proporsional dari dimensi asli setiap foto.
     - **Sentimeter (`cm`)**: input Lebar/Tinggi cm + **DPI** (default **`300`**) menggunakan rumus `px = round(cm / 2.54 * DPI)`, serta penulisan metadata DPI untuk JPG/PNG.
  3. Toggle **Kunci Rasio Aspek** (default aktif): menjaga proporsi asli tanpa distorsi atau pemotongan (*no crop*).
  4. Klik **"Ubah Ukuran"** -> proses -> unduh file tunggal atau `.zip` bila banyak file.

### 4.13 Potong Foto & Ubah Ukuran (`/potong-foto`)
- **Fungsi**: Memotong dan mengubah ukuran 1 foto per sesi ke dimensi piksel/cetak yang persis sesuai permintaan menggunakan bingkai tetap dengan rasio terkunci.
- **Konsep & Alur UX**:
  - **Alur**: `Upload → Pilih Ukuran → Atur Posisi → Unduh` (ukuran tetap bisa diganti kapan saja di dalam editor).
  - **Pilihan Ukuran (D1)**:
    - *Custom*: input **Lebar × Tinggi** dengan satuan **`px`**, **`cm`**, atau **`mm`**.
    - Untuk **`cm` / `mm`**: tersedia pilihan **DPI** (`150`, **`300` (default)**, atau input kustom) dengan rumus `px = round(cm / 2.54 * DPI)` serta label konversi langsung (contoh: `3 × 4 cm = 354 × 472 px`).
    - *Preset Cetak*: **`2 × 3 cm`**, **`3 × 4 cm`**, **`4 × 6 cm`**.
    - *Preset Digital*: **`1080 × 1080 px`**, **`1080 × 1350 px`**, **`1080 × 1920 px`**, **`1920 × 1080 px`**.
    - *Preset*: **`Ukuran Asli`** dan tombol **Tukar Lebar / Tinggi**.
    - Validasi: batas **`16` sampai `10.000 px` per sisi**; menolak nilai kosong, nol, atau negatif.
  - **Mengatur Posisi di Editor (D2)**:
    - Menggunakan `react-easy-crop`: bingkai crop berasio terkunci diam di tengah; area luar bingkai digelapkan; garis *rule of thirds* muncul saat foto digeser.
    - Foto di belakang bingkai digeser dengan drag mouse/jari, serta di-zoom lewat slider, scroll, atau pinch hingga **500% dari ukuran minimum** (ukuran minimum pas menutupi bingkai sehingga tidak ada area kosong).
    - Saat ukuran diganti, bingkai mengikuti rasio baru dan foto kembali ke tengah.
    - Tombol alat bantu: **Putar 90°**, **Balik Horizontal**, **Balik Vertikal**, **Tengahkan**, **Reset**.
    - Pintasan Keyboard: tombol panah menggeser **`1 px`** (`Shift + panah`: **`10 px`**), tombol **`+`** dan **`-`** untuk zoom.
    - Menampilkan label ukuran hasil aktif dan preview langsung.
  - **Kualitas, Metadata & Output (D3)**:
    - Peringatan non-blokir **"Hasil bisa terlihat buram"** jika area piksel asli yang terpakai lebih kecil daripada ukuran hasil yang diminta.
    - Format keluaran: **Sama seperti asli (default)**, **`JPG`**, **`PNG`**, atau **`WebP`**.
    - Opsi **"Maksimal ukuran file (KB)"** tanpa mengubah dimensi output (jika tidak tercapai, kembalikan ukuran terkecil beserta peringatan).
    - Untuk satuan **`cm` / `mm`**, tulis **DPI** ke metadata JPG (JFIF APP0) atau PNG (`pHYs`) agar ukuran cetaknya akurat.
    - Transparansi dipertahankan untuk **PNG/WebP**, sedangkan **JPG** menggunakan latar putih solid.
    - Format nama file hasil: `{nama-asli}-{lebar}x{tinggi}.{ekstensi}`.
    - Setelah unduh, tersedia tombol **"Edit Lagi"** (pengaturan tetap) dan **"Foto Baru"**.
  - **Layout Responsif (D4)**: Desktop menempatkan editor di kiri dan panel pengaturan di kanan; Mobile menempatkan editor di atas dengan tombol **Unduh** *sticky* di bawah.

### 4.14 Konversi Format Foto (`/konversi-foto`)
- **Fungsi**: Mengonversi 1 atau banyak foto antar format **JPG**, **PNG**, dan **WebP** sekaligus.
- **Alur UX**:
  1. Unggah 1 atau beberapa foto (`JPG`, `PNG`, `WebP`).
  2. Pilih format tujuan (`JPG`, `PNG`, `WebP`) dan atur **slider kualitas** jika tujuan adalah `JPG` atau `WebP`.
  3. Transparansi dipertahankan untuk output `PNG`/`WebP` dan diberi latar putih saat dikonversi ke `JPG`.
  4. Unduh 1 file langsung atau `.zip` bila > 1 file.

### 4.15 HEIC ke JPG (`/heic-ke-jpg`)
- **Fungsi**: Mengonversi foto format Apple/iPhone **`.heic` / `.heif`** menjadi **`.jpg`** (default) atau **`.png`** langsung di browser.
- **Alur UX**:
  1. Unggah 1 atau beberapa file `.heic` / `.heif`.
  2. Pilih format output (`JPG` dengan opsi kualitas, atau `PNG`).
  3. Pemrosesan dijalankan di dalam **Web Worker** agar halaman tetap responsif.
  4. **Tahan Gagal Per File**: jika salah satu file HEIC korup atau gagal di-decode, pemrosesan file lainnya tetap berjalan sampai selesai dan laporan kegagalan ditampilkan terpisah per file.
  5. Unduh hasil tunggal atau `.zip` untuk multi-file yang berhasil.

### Di Luar Cakupan (Out of Scope)
Fitur berikut secara eksplisit **tidak** termasuk dalam cakupan produk:
- Pembuatan pas foto otomatis (penggantian warna latar merah/biru atau deteksi wajah).
- Penghapusan background otomatis (*background removal*).
- Penambahan *watermark*.
- Alat khusus penghapus metadata EXIF (*EXIF stripper*).
- Peningkatan resolusi berbasis AI (*AI upscale*).
- Pengenalan karakter optik (*OCR*) pada dokumen PDF/foto scan.

---

## 5. Persyaratan Non-Fungsional & Performa

1. **Non-Blocking UI & Pembatalan**: Proses berat (rendering banyak halaman `pdfjs-dist`, kompresi PDF/foto target ukuran, pembuatan ZIP, dan dekode **HEIC** di **Web Worker**) wajib berjalan secara asinkron agar UI tidak *freeze*, disertai *progress bar* dan dukungan pembatalan (`AbortController`) pada proses kompresi/konversi berat.
2. **Memory Management**:
   - Wajib memanggil `URL.revokeObjectURL()` saat file dihapus, diganti, atau komponen *unmount*.
   - Wajib memanggil `ImageBitmap.close()` segera setelah data piksel selesai disalin ke kanvas serta me-reset `canvas.width = 0; canvas.height = 0` pada kanvas sementara.
   - Gunakan *lazy rendering* (`IntersectionObserver`) untuk thumbnail halaman PDF jika dokumen memiliki lebih dari 20 halaman agar RAM tetap rendah.
3. **Code Splitting**: Library berat (`pdf-lib`, `pdfjs-dist`, `jszip`, `mammoth`, `docx`, `jspdf`, `react-easy-crop`, decoder HEIC) wajib di-import secara dinamis (`dynamic import`) atau dimuat di Web Worker hanya pada rute fitur yang membutuhkannya agar *First Load JS* di homepage tetap sangat kecil (< 100 KB gzipped, diverifikasi melalui chunk hasil build).
4. **Error Handling & Validasi**:
   - Validasi ekstensi dan MIME type file sebelum diproses (termasuk `.heic`/`.heif` yang kerap memiliki MIME kosong di beberapa OS).
   - Tangani PDF terproteksi password secara elegan dengan pesan jelas ("File PDF ini dilindungi kata sandi dan tidak dapat diproses").
   - Berikan peringatan halus (bukan blokir keras) jika total ukuran file sangat besar (`> 150 MB`) karena keterbatasan memori browser.
   - Pada alat foto, hormati orientasi EXIF (`imageOrientation: "from-image"`) dan validasi batas dimensi aman (`16–10.000 px` pada Potong Foto; tolak nilai kosong/0/negatif).
5. **Aksesibilitas & Responsivitas**:
   - Sepenuhnya responsif di Desktop, Tablet, dan Mobile (termasuk tombol Unduh *sticky* di mobile).
   - Navigasi keyboard didukung pada tombol utama, dialog, pemilihan file, dan kontrol geser/zoom di editor **Potong Foto** (panah 1 px / Shift+panah 10 px, `+`/`-`).

---

## 6. Kriteria Penerimaan (Acceptance Criteria)

Fitur baru dinyatakan selesai apabila seluruh kriteria berikut terpenuhi:
1. **Non-Regresi**: Ke-10 alat PDF yang sudah ada tetap berfungsi normal tanpa regresi.
2. **Kompres PDF (`/kompres-pdf`)**:
   - Mode **Target Ukuran** (`KB`/`MB`, `1 KB = 1024 byte`, preset `200 KB, 500 KB, 1 MB, 2 MB`) menghasilkan file `<= target` bila memungkinkan, mengembalikan file asli bila sudah `<= target`, mencoba optimasi non-raster lebih dulu, lalu memilih kualitas tertinggi (`0.35–0.85`) di antara DPI `150, 120, 96, 72`.
   - Menampilkan peringatan jika target tidak tercapai (memberikan ukuran terkecil) dan catatan jika halaman dirasterisasi; mendukung tombol **Batalkan**.
3. **Gabungkan PDF (`/gabungkan-pdf`)**:
   - Opsi **Ukuran Keluaran** (`Tanpa Batas` default, atau `Maksimal KB/MB` dengan preset `200 KB, 500 KB, 1 MB, 2 MB, 5 MB`) berjalan sesuai alur gabung-lalu-kompres dan menampilkan total ukuran input, ukuran akhir, serta status target.
4. **Homepage & Navigasi Header**:
   - Section **Alat PDF** (10 alat) dan **Alat Foto** (5 alat) terpisah di homepage; navigasi `PDF | Foto` tampil rapi di header desktop & mobile.
5. **Alat Foto (5 Rute)**:
   - `/kompres-foto`, `/ubah-ukuran-foto`, `/potong-foto`, `/konversi-foto`, `/heic-ke-jpg` seluruhnya berjalan 100% di browser, menghormati orientasi EXIF, mengemas multi-file ke ZIP, dan `heic-ke-jpg` berjalan di Web Worker tanpa menghentikan batch saat 1 file gagal.
6. **Kriteria Khusus Potong Foto (`/potong-foto` — D5)**:
   - Input ukuran `300 × 400 px` menghasilkan file berdimensi tepat `300 × 400 px`.
   - Isi file hasil sama persis dengan yang terlihat di dalam bingkai setelah operasi putar 90°, balik horizontal/vertikal, geser, dan zoom.
   - Rasio bingkai tidak berubah saat foto digeser atau di-zoom, dan tidak ada area kosong pada hasil.
   - Metadata DPI tersimpan benar pada JPG/PNG untuk satuan `cm`/`mm`; file dinamai `{nama-asli}-{lebar}x{tinggi}.{ekstensi}`.
7. **Kualitas Build & Pengujian**:
   - `npm run lint`, `npx tsc --noEmit`, `npm test` (unit test mesin kompresi target ukuran & fungsi murni koordinat/satuan Potong Foto), dan `npm run build` seluruhnya lulus tanpa error.

---

## 7. Changelog PRD

- **v1.0 (Rilis Awal)**: Spesifikasi 10 alat PDF 100% client-side, arsitektur Zero-Backend, PWA, dan standar Design System Minimalist.
- **v1.1 (Pembaruan Saat Ini)**:
  - Penambahan mode **Target Ukuran (KB/MB)** pada **Kompres PDF** dan opsi **Ukuran Keluaran Maksimal** pada **Gabungkan PDF**.
  - Penambahan **Section Alat Foto** (5 alat baru: Kompres Foto, Ubah Ukuran Foto, Potong Foto + Ubah Ukuran Presisi dengan `react-easy-crop`, Konversi Format Foto, dan HEIC ke JPG via Web Worker) beserta navigasi header `PDF | Foto`.
  - Penambahan standar unit test (`Vitest`), manajemen memori `ImageBitmap`, penulisan metadata DPI JPG/PNG, batas di luar cakupan, dan kriteria penerimaan terukur. 