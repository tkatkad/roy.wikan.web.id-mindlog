# Panduan Aktivasi & Pengaturan Sistem Komentar

Sistem komentar pembaca, panel moderasi admin, serta perlindungan **AdSense Review**, **On-Page SEO**, dan **Googlebot SSR** telah terpasang di situs ini. Menu **Komentar** tersedia di bilah navigasi `/admin` tepat di sebelah kanan tombol **Statistik** dan otomatis menyesuaikan palet warna tema yang sedang aktif.

---

## Ringkasan Perlindungan yang Sudah Aktif

### 1. SEO Value Gate (Auto-Discard Komentar Tidak Bernilai)
Komentar yang tidak memberi nilai tambah bagi halaman artikel otomatis ditolak di level Worker sebelum menyentuh database D1, meliputi:
- Basa-basi kosong atau komentar pendek tanpa substansi (*"mantap gan"*, *"pertamax"*, *"nice info"*, dan sejenisnya).
- Pengulangan karakter atau kata secara berlebihan, penggunaan huruf kapital (*all-caps*) berlebih, maupun teks acak (*gibberish*).
- Tautan aktif, domain terselubung (`[dot]`, `wa.me`), nomor telepon, dan tag HTML/skrip.
- Kata atau frasa berisiko tinggi terhadap kebijakan **Google AdSense**.

### 2. Prioritas Keamanan Google AdSense Review
- **Moderasi Ketat (*Strict Pending*)**: Secara bawaan, komentar yang lolos filter tidak langsung tayang publik sebelum Anda setujui melalui tab **Antrean Moderasi** (tersedia juga tombol **Bekukan Sementara** untuk mode baca-saja darurat).
- **Pemisahan Slot Iklan**: Kolom komentar ditempatkan di bagian paling bawah halaman artikel sehingga terpisah jauh dari slot iklan `bottomArticle`.
- **Tampilan Teks Murni (*Plain Text*)**: Seluruh isi komentar dirender sebagai teks biasa tanpa tautan keluar maupun markup berbahaya.
- **Tanpa Dampak LCP / Kecepatan Awal**: Skrip **Cloudflare Turnstile** hanya dimuat secara *lazy-load* saat pengunjung menekan tombol **Tulis Komentar** (`0 ms` beban pada muat awal halaman).

### 3. Googlebot SSR & Schema.org Terintegrasi
Komentar yang telah disetujui otomatis disuntikkan oleh Edge Function (`functions/[[path]].js`) ke dalam HTML Server-Side Rendering (`<section id="ssr-article-comments">`) serta markup JSON-LD `TechArticle` (`comment` dan `commentCount`), lengkap dengan pembaruan cache Edge otomatis setiap kali komentar disetujui, dibalas, atau disembunyikan.

---

## Langkah Pengaturan di Cloudflare

Ikuti urutan langkah berikut agar sistem komentar dan verifikasi anti-bot aktif sepenuhnya di lingkungan produksi:

### 1. Deploy Ulang Worker (`worker.js`)
1. Buka **Cloudflare Dashboard → Workers & Pages**, lalu pilih Worker API Anda.
2. Pilih **Edit Code** (atau deploy via CLI `wrangler deploy`), salin seluruh isi file `worker.js` terbaru, lalu klik **Deploy**.
3. Tabel `comments` beserta indeksnya di Cloudflare D1 akan dibuat otomatis (`ensureCommentsTable`) saat endpoint komentar pertama kali dipanggil. Jika ingin melakukan migrasi seluruh 8 tabel secara manual melalui CLI, jalankan perintah berikut:

```bash
npx wrangler d1 execute <nama-database-d1> --remote --file=./schema.sql
```

### 2. Deploy Ulang Frontend & Edge Function ke Cloudflare Pages
Push atau deploy pembaruan kode frontend (`dist/`) dan folder `functions/[[path]].js` ke **Cloudflare Pages** agar halaman baca bersih (`/note/:slug`) langsung mendapatkan injeksi HTML SSR dan JSON-LD komentar untuk Googlebot.

### 3. Pasang Cloudflare Turnstile (Anti-Bot Gratis)
1. Buka **Cloudflare Dashboard → Turnstile → Add Widget**.
2. Pada bagian **Domain Management**, masukkan domain publik situs Anda, pilih mode **Managed**, lalu klik **Create**.
3. Salin **Site Key** yang dihasilkan, kemudian buka `/admin` → menu **Komentar** → tab **Aturan & Turnstile**, tempel ke kolom **Cloudflare Turnstile Site Key (Publik)**, dan klik **Simpan Pengaturan Komentar**.
4. Salin **Secret Key** widget Turnstile, lalu kembali ke Worker API Anda di Cloudflare → **Settings → Variables and Secrets → Add**:
   - **Type**: `Secret` (terenkripsi)
   - **Variable name**: `TURNSTILE_SECRET_KEY`
   - **Value**: tempel **Secret Key** dari Turnstile
5. Klik **Save / Deploy** agar Worker langsung menggunakan kunci rahasia tersebut (indikator di tab **Aturan & Turnstile** akan menandakan status kunci server aktif).

### 4. (Opsional Disarankan) Tambahkan Aturan WAF Rate Limiting
Worker sudah memiliki batas jeda anti-spam per IP, namun untuk perlindungan ekstra dari serangan *flood* di level jaringan Cloudflare:
1. Buka domain Anda di **Cloudflare Dashboard → Security → WAF → Rate limiting rules**.
2. Buat aturan baru dengan kondisi:
   - **URI Path** `equals` `/api/comments`
   - **Request Method** `equals` `POST`
3. Atur ambang batas (misalnya **10 permintaan per 1 menit** per IP) dengan aksi **Block**.