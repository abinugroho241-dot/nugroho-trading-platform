# Nugroho Trading Platform (NTP 3.0)

Platform riset trading pribadi berbasis Next.js, TypeScript, TradingView Lightweight Charts, dan Web Workers. ChatGPT/OpenAI adalah satu-satunya layanan AI proyek; tidak ada trading dengan uang sungguhan.

## Status verifikasi — 1 Desember 2026

- **PASS (pengamatan pengguna):** XAU/USD M1 menampilkan candle dan EMA/SMA; live candle indikatif Biquote memperbarui harga otomatis. Ini *bukan* jaminan feed pasar resmi atau real-time berlisensi.
- **PASS (build preview):** kode dan pengujian otomatis dapat dibangun pada Vercel.
- **TERSEDIA:** impor 1–36 file CSV/TSV hingga 600.000 candle digabung, duplikasi identik dibuang, konflik OHLC ditolak, dan audit timestamp/gap ditampilkan.
- **BLOCKED:** pengunduhan historis XAU/USD M1 secara otomatis dari Dukascopy melalui Vercel menghasilkan respons AWS WAF HTTP 202. Endpoint kembali dengan `HISTORICAL_PROVIDER_CHALLENGE`; dataset parsial **tidak** dipromosikan menjadi dataset satu tahun.
- **NOT TESTED:** backtest XAU/USD M1 menggunakan seluruh tahun data pasar asli. Koneksi provider data alternatif dan lisensi intraday belum dipastikan.
- **NOT CONNECTED:** eksekusi order broker dan transaksi uang sungguhan.

## Arsitektur riset

Kode: `lib/market/`, `lib/strategy/`, `lib/indicators/`.
Antarmuka: `app/components/workspace.tsx`.
Endpoint Preview: `/api/preview/market` dan `/api/preview/research/dukascopy`.

Pengunduh tahunan mencoba satu hari per permintaan, meng-cache hari yang lengkap di IndexedDB browser, dan berhenti jika sumber menolak akses. Aplikasi tidak memalsukan OHLC, tidak mengabaikan WAF, dan tidak memproses histori parsial sebagai backtest satu tahun yang berhasil.

## Pengembangan

Gunakan `npm install`, `npm test`, `npm run typecheck`, dan `npm run build` pada cloud atau CI. Python lokal tidak diperlukan.

Jangan commit kredensial, hasil ekstraksi data berlisensi, atau token akses. Hanya lakukan perubahan produksi dengan persetujuan pemilik; simpan riwayat versi dan rencana rollback.
