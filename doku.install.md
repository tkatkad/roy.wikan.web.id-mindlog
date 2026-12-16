# Panduan Instalasi & Deploy — Mind Log

Panduan instalasi **Mind Log** disusun dengan asumsi seluruh pengguna memulai dari **Fork** (atau **Use this template**) repositori GitHub Mind Log, lalu memilih arsitektur hosting dan penyimpanan yang paling sesuai.

Agar langkah demi langkah tidak bercampur dan mudah diikuti tanpa membingungkan, panduan instalasi dipisah ke dalam **file tutorial tersendiri**:

---

## Pilih Jalur Instalasi Anda

| Skenario | Hosting & Domain | Penyimpanan Catatan & Gambar | Kelebihan Utama | File Tutorial |
| :--- | :--- | :--- | :--- | :--- |
| **1. GitHub Pages Saja** *(Murni GitHub)* | GitHub Pages (`username.github.io/mind-log`) | File Markdown & WebP di Repo GitHub (`storageMode: "github"`) | **100% gratis** di satu akun GitHub, tanpa daftar layanan luar, deploy otomatis via GitHub Actions. | **[`doku.install.github-pages.md`](./doku.install.github-pages.md)** |
| **2. Cloudflare Stack Lengkap** *(Setelah Fork GitHub)* | Cloudflare Pages + Custom Domain + Cloudflare DNS | Database Cloudflare D1 + Cloudflare Worker (`storageMode: "d1"`) | Repo bisa **Private** gratis, CDN cepat, Custom Domain & SSL otomatis, statistik pengunjung & crawler bot, siap AdSense. | **[`doku.install.cloudflare-d1.md`](./doku.install.cloudflare-d1.md)** |
| **3. Model Instalasi Lainnya** *(Variasi & Kombinasi)* | Kombinasi alternatif *(Cloudflare Pages + GitHub Storage, GitHub Pages + D1, atau Direct Upload Lokal tanpa Git)* | Sesuai kombinasi yang dipilih | Fleksibel untuk kebutuhan khusus (misal butuh repo Private tanpa D1, atau lepas total dari GitHub). | **[`doku.install.model-lain.md`](./doku.install.model-lain.md)** |

---

## Ringkasan Persiapan Awal: Fork vs Template Repository di GitHub

Semua skenario utama dimulai dengan menyalin kode aplikasi Mind Log ke akun GitHub Anda:

1. **Jika Anda menyalin dari repositori milik orang lain:**
   - Buka repositori Mind Log di GitHub, lalu klik tombol **Fork** di pojok kanan atas → **Create fork**.
2. **Jika Anda adalah pemilik repositori asli dan ingin menjaga catatan pribadi tetap terpisah:**
   - Di GitHub, Anda **tidak bisa me-*fork* repositori milik akun sendiri**, dan hasil *fork* dari repositori *Public* **tidak dapat diubah menjadi *Private***.
   - Aktifkan **Settings → Template repository** pada repositori utama (kode bersih), lalu klik tombol hijau **Use this template → Create a new repository** untuk membuat repositori kedua khusus website pribadi Anda.
   - *(Catatan: GitHub Pages pada akun gratis mewajibkan repositori berstatus **Public**, sedangkan Cloudflare Pages mendukung repositori **Private** secara gratis).*

> **Catatan Keamanan Blok Gembok (`:::locked:::`) & Kredensial:**
> - Blok tergembok dienkripsi di browser dengan **AES-GCM 256-bit + PBKDF2 210.000 iterasi** (`ENC_V1:...`). Isi blok tidak dapat dibaca siapa pun tanpa password gembok Anda, bahkan jika repositori bersifat *Public*.
> - Segera hapus/ubah catatan contoh awal yang menggunakan password demo `rahasia123`, dan gunakan password unik minimal 12+ karakter.
> - **Jangan pernah** menuliskan **GitHub PAT**, **`ADMIN_SECRET`**, atau **password gembok** di dalam file `public/config.js` sebelum di-*commit* ke GitHub.

---

## Perlakuan File Konfigurasi Pusat (`public/config.js`) Saat Fork & Instalasi Ulang

Karena `public/config.js` adalah file statis di dalam repositori GitHub, siapa pun yang melakukan **Fork** atau **Use this template** akan menerima salinan `public/config.js` persis seperti kondisi terakhir di repositori asal.

### Apakah `public/config.js` Bisa Otomatis Menyesuaikan Data Pemilik Fork?

**Tidak sepenuhnya otomatis.** Hanya beberapa field kosong (`""`) yang mampu menyesuaikan diri secara otomatis di browser, sedangkan **koneksi backend dan identitas personal wajib diganti sendiri**:

1. **Yang otomatis menyesuaikan (hanya jika dibiarkan kosong `""`):**
   - `site.baseUrl`: otomatis mendeteksi domain aktif saat dibuka (`https://username.github.io/nama-repo` atau `https://domainanda.com`).
   - `adsense.contactEmail`: jika `""`, otomatis menghasilkan `halo@domain-aktif`.
   - `adsense.contactPhone`: jika `""`, otomatis mengambil dari `site.footerWhatsapp`.
   - `adsense.legalEntityName`: jika `""`, otomatis mengambil format `<site.title> (<site.author>)`.
   - *(Penting: jika pada repo asal field-field di atas sudah terisi data pemilik asal, penyesuaian otomatis tersebut **tidak aktif** dan data pemilik asal akan tetap tampil sampai Anda menghapus atau menggantinya).*
2. **Yang TIDAK bisa otomatis menyesuaikan (wajib diubah setelah Fork):**
   - **Arah Penyimpanan (`storageMode`, `d1.workerUrl`, `github.owner`, `github.repo`):** Aplikasi tidak dapat menebak nama repo GitHub Anda ataupun URL Cloudflare Worker milik Anda. Jika Anda langsung men-deploy hasil fork tanpa mengubah `public/config.js` yang masih berisi `d1.workerUrl` pemilik asal, situs Anda akan mengirim request API ke Worker milik pemilik asal (diblokir CORS atau memuat artikel publik milik pemilik asal), dan Anda tidak akan bisa login karena `ADMIN_SECRET`-nya berbeda.
   - **Identitas Situs & Legal (`title`, `logoText`, `author`, `footerCopyright`, `footerWhatsapp`, `aboutBio`, `publisherId`):** Wajib disesuaikan ke identitas blog/penulis Anda sendiri.

### Cara Praktis Memperbarui `public/config.js` Setelah Fork

1. **Sebelum deploy pertama (Wajib):**
   - **Mode A (GitHub Storage):** Edit `public/config.js` di repositori hasil fork Anda untuk menyetel `storageMode: "github"`, `github.owner`, `github.repo`, serta identitas blog/penulis Anda.
   - **Mode B (Cloudflare D1 + Worker):** Anda **tidak perlu** mengisi ratusan baris pengaturan situs di `public/config.js`! Cukup isi **bootstrap minimal** (`storageMode: "d1"` dan `d1.workerUrl` Worker Anda) di `public/config.js` — **atau** cukup set Environment Variables `VITE_STORAGE_MODE=d1` dan `VITE_D1_WORKER_URL` di Cloudflare Pages tanpa menyentuh `public/config.js` sama sekali.
2. **Saat menggunakan dev preview lokal (`npm run dev`):** Setiap perubahan dari GUI otomatis ditulis ke `public/config.js` di disk server dev. Pada IDE cloud (seperti Google AI Studio), gunakan tombol **Unduh `config.js`** / **Salin `config.js`** di Bagian **11. Sync D1 & Bootstrap `config.js`** Editor Room bila ingin meng-*commit* ke GitHub.
3. **Setelah website aktif & login ke Editor Room:** Buka **Editor Room → Tampilan & Config**, sesuaikan palet warna, tema gelap/terang, logo, tema Hero, Banner Rotator, Shopee Rotator, dan bahasa, lalu klik **Save Config**:
   - Di **Mode A (login GitHub PAT)**, perubahan otomatis di-*commit* ke `public/config.js` di repo hasil fork Anda.
   - Di **Mode B (login `ADMIN_SECRET`)**, seluruh perubahan `site`, `adsense`, `bannerRotator`, `shopeeRotator`, `customSnippets`, dan `comments` **langsung disimpan ke tabel `site_config` di database Cloudflare D1** dan langsung tayang ke semua pengunjung **tanpa perlu memperbarui `public/config.js` di GitHub lagi** (bahkan jika tabel `site_config` masih kosong saat login pertama, sistem otomatis memigrasikan config awal ke D1).

---

## Referensi Tambahan Setelah Website Aktif

Panduan umum berikut berlaku untuk semua jalur setelah Anda berhasil masuk ke **Editor Room**:

- **Pengaturan Tampilan, Bahasa (`id-ID` / `en-US`), 20 Palet Warna, Hero, Studio Logo & Font, Banner/Shopee Rotator & Paginasi:** buka **Editor Room → Tampilan & Config** (tersedia **Mode Beginner** 6 tab & **Mode Advanced** 12 menu). Pada **Mode B (D1)** seluruhnya langsung tersimpan di database D1; pada **Mode A (GitHub)** otomatis ter-commit ke `public/config.js` saat login GitHub PAT (atau salin dari **Bagian 11**).
- **Komentar Pembaca, SEO Value Gate & Cloudflare Turnstile (Khusus Mode D1):** buka menu induk **Komentar** di `/admin` dan ikuti panduan di [`doku.comment.setting.md`](./doku.comment.setting.md).
- **Dampak Operasional (Ubah Config, Terbit Artikel, & Paste Gambar):** tiap file tutorial di atas juga menjelaskan secara rinci file, database, cache, Edge SSR (`functions/[[path]].js`), dan proses build apa saja yang ter-update saat Anda mengubah config, menerbitkan catatan, maupun melakukan *paste* gambar di Editorial Pad.
- **Kepatuhan & Pengajuan Google AdSense:** lengkapi email kontak, nomor WhatsApp, serta `Publisher ID` (`ca-pub-...`) di **Editor Room → 7. AdSense & Legal**, pastikan terdapat minimal 12–15 catatan *Published* (> 300 kata publik), dan pasang domain TLD sendiri (lihat panduan lengkap di [`doku.adsense.html`](./doku.adsense.html) dan [`doku.install.cloudflare-d1.md`](./doku.install.cloudflare-d1.md)).
- **Dokumentasi Teknis & Changelog:** lihat [`doku.md`](./doku.md).

