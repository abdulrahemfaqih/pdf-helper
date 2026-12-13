# PDFAlat

Aplikasi web utilitas **PDF & Foto** yang **100% gratis, tanpa login, dan tanpa upload ke server** (**PWA**) berbasis **Next.js 16 (App Router, Turbopack)**, **Tailwind CSS v4**, dan **shadcn/ui**.

Live production: [https://pdf-helpers.vercel.app](https://pdf-helpers.vercel.app)

## Fitur Utama (15 Alat Client-Side)

Seluruh pemrosesan berjalan langsung di browser pengguna tanpa mengirim file ke server.

### Alat PDF (10 Alat)

Menggunakan `pdf-lib`, `pdfjs-dist`, `jszip`, `docx`, `mammoth`, `jspdf`, dan `html2canvas`:

1. **Gabungkan PDF** (`/gabungkan-pdf`) — Satukan banyak PDF dengan opsi **Ukuran Keluaran** (Tanpa Batas atau Maksimal KB/MB).
2. **Pisahkan PDF** (`/pisahkan-pdf`)
3. **Kompres PDF** (`/kompres-pdf`) — Mode **Target Ukuran (KB/MB)** berbasis DPI bertahap + binary search JPEG di samping level Ringan/Rekomendasi/Ekstrem.
4. **PDF ke Word** (`/pdf-ke-word`)
5. **Word ke PDF** (`/word-ke-pdf`)
6. **Edit PDF** (`/edit-pdf`)
7. **PDF ke Foto** (`/pdf-ke-foto`)
8. **Foto ke PDF** (`/foto-ke-pdf`)
9. **Putar PDF** (`/putar-pdf`)
10. **Atur PDF** (`/atur-pdf`)

### Alat Foto (5 Alat)

Menggunakan Canvas 2D API, `createImageBitmap` (menghormati orientasi EXIF), `react-easy-crop`, Web Worker untuk HEIC/HEIF, dan `jszip` untuk arsip multi-file:

11. **Kompres Foto** (`/kompres-foto`) — Target KB/MB atau slider kualitas, opsional turun dimensi otomatis.
12. **Ubah Ukuran Foto** (`/ubah-ukuran-foto`) — Satuan piksel, persen, atau cm (dengan DPI), lengkap dengan kunci rasio.
13. **Potong Foto** (`/potong-foto`) — Potong dan ubah ukuran presisi dengan bingkai terkunci (`react-easy-crop`), putar/balik, keyboard nudging, dan metadata DPI JPG/PNG.
14. **Konversi Format** (`/konversi-foto`) — Konversi batch antara JPG, PNG, dan WebP dengan slider kualitas.
15. **HEIC ke JPG** (`/heic-ke-jpg`) — Konversi foto iPhone HEIC/HEIF ke JPG atau PNG di Web Worker secara paralel/tahan gagal per file.

## Menjalankan Secara Lokal

```bash
npm install
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) di browser.

## Verifikasi & Pengujian

```bash
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Dokumentasi spesifikasi dan arsitektur tersedia di folder [docs/](file:///d:/PROJECT/pdf-helper/docs).
