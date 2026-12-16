# Tutorial 2: Instalasi Mind Log dengan Cloudflare Pages + Worker + D1 + Custom Domain & DNS Cloudflare

Panduan ini ditujukan untuk Anda yang melakukan **Fork** repositori GitHub **Mind Log**, lalu men-deploy seluruh sistemnya di ekosistem **Cloudflare Stack Lengkap**:

- **Kode & Auto-Build:** Repo GitHub hasil fork *(bisa diset **Private** secara gratis!)*
- **Hosting Frontend & CDN:** **Cloudflare Pages** (terhubung ke GitHub)
- **Domain & DNS:** **Custom Domain** yang dikelola melalui **Cloudflare DNS**
- **Backend API & Keamanan:** **Cloudflare Worker** (`worker.js`) dengan proteksi CORS (`ALLOWED_ORIGIN`), anti-brute-force, dan anti-flood
- **Database Artikel, Gambar WebP, & Statistik Crawler:** **Cloudflare D1** (`schema.sql`, `storageMode: "d1"`)

---

## Arsitektur Singkat & Pembagian Peran (Pages vs Worker)

1. Pengunjung membuka `https://domainanda.com` → dilayani sangat cepat dari CDN **Cloudflare Pages** (`dist/`) beserta **Edge Function SSR (`functions/[[path]].js`)** untuk merender Open Graph, JSON-LD, komentar SSR, dan proxy `/api/images/*`.
2. Aplikasi React di browser (dan Edge Function Pages) memanggil API backend Anda di `https://mindlog-api.NAMA_AKUN.workers.dev` (atau subdomain API opsional seperti `https://api.domainanda.com`).
3. **Cloudflare Worker** membaca & menulis catatan, gambar WebP terkompresi, komentar pembaca, konfigurasi live, serta statistik kunjungan manusia vs crawler bot (termasuk arsip harian) ke database **Cloudflare D1**.
4. Setiap kali Anda memperbarui kode atau `public/config.js` di GitHub, **Cloudflare Pages** otomatis membangun ulang dan menayangkan versi terbaru.

### Wajib Dipahami: Mana yang Masuk ke Pages dan Mana yang Masuk ke Worker?

| Pengaturan | Dipasang di Mana? | Penjelasan Penting |
| :--- | :--- | :--- |
| **Custom Domain Utama** (`domainanda.com` / `notes.domainanda.com`) | **Cloudflare Pages** *(BUKAN di Worker)* | **Cloudflare Pages** menyajikan aplikasi web, HTML utama, dan **Edge Function (`functions/[[path]].js`)** untuk meta OG/JSON-LD & SSR komentar. `worker.js` adalah *API server* (tidak melayani halaman utama)—jika domain utama diarahkan langsung ke Worker, browser hanya akan mendapat `404 {"error":"Endpoint tidak ditemukan."}`. *(Opsional: Worker cukup memakai URL `.workers.dev`, atau subdomain khusus API seperti `api.domainanda.com`).* |
| **D1 Database Binding (`DB`)** | **Cloudflare Worker** *(BUKAN di Pages)* | Seluruh query SQL ke D1 (`env.DB`) dijalankan oleh **`worker.js`**. Proyek Cloudflare Pages cukup membaca API Worker sehingga **tidak memerlukan** binding D1. |
| **Secret & Environment Variables** (`ADMIN_SECRET`, `TURNSTILE_SECRET_KEY`, `ALLOWED_ORIGIN`, `SITE_BASE_URL`, `ADSENSE_PUBLISHER_ID`) | **Cloudflare Worker** *(BUKAN di Pages)* | Semua variabel `env.*` tersebut dibaca oleh **`worker.js`**. Di Settings Cloudflare Pages Anda hanya perlu menambahkan `VITE_STORAGE_MODE` / `VITE_D1_WORKER_URL` jika memilih bootstrap lewat Environment Variables Pages. |

---

## Langkah 1: Fork (atau Use Template) Repositori GitHub

1. Login ke akun GitHub Anda dan buka repositori **Mind Log**.
2. Klik **Fork** di pojok kanan atas → **Create fork**.
   - *(Jika Anda pemilik repositori asli: aktifkan **Settings → Template repository**, lalu klik **Use this template → Create a new repository**).*
3. **Keunggulan jalur Cloudflare:** Jika Anda tidak ingin kode atau konfigurasi situs Anda terlihat publik di GitHub, Anda bebas menyetel repositori hasil template Anda menjadi **Private** (Cloudflare Pages mendukung repo Private secara gratis).
4. Pastikan file penting berikut ada di repositori Anda: `schema.sql`, `worker.js`, `public/config.js`.

---

## Langkah 2: Menyiapkan Custom Domain & Cloudflare DNS

Pastikan Anda sudah memiliki domain (misalnya `domainanda.com` atau subdomain `notes.domainanda.com`) dan akun Cloudflare gratis di [dash.cloudflare.com](https://dash.cloudflare.com/).

1. Login ke **Cloudflare Dashboard**.
2. Jika domain Anda belum terdaftar di Cloudflare:
   - Buka menu **Websites** (atau **Account Home**) → klik **Add a domain** / **Add a site**.
   - Masukkan nama domain Anda (misal `domainanda.com`) → pilih paket **Free ($0)**.
   - Cloudflare akan memindai DNS lama Anda, lalu memberikan **2 alamat Nameserver Cloudflare** (contoh: `alice.ns.cloudflare.com` dan `bob.ns.cloudflare.com`).
   - Buka panel registrar tempat Anda membeli domain (Niagahoster, Namecheap, Cloudflare Registrar, dll.) dan ganti Nameserver domain ke 2 Nameserver dari Cloudflare tersebut.
   - Tunggu hingga status domain di Cloudflare berubah menjadi **Active** (biasanya 5–30 menit).

---

## Langkah 3: Membuat Database Cloudflare D1 & Menjalankan `schema.sql`

Database D1 berfungsi menyimpan catatan publik, *draft*, blok gembok terenkripsi, gambar WebP terkompresi, log trafik bot crawler, dan tabel pembatas login.

1. Di **Cloudflare Dashboard**, buka menu **Storage & Databases** → **D1 SQL Database**.
2. Klik **Create** → beri nama database misalnya `mindlog-db` → pilih lokasi terdekat (misal *APAC* untuk Indonesia) → klik **Create**.
3. Setelah database dibuat, buka database `mindlog-db` → klik tab **Console**.
4. Buka file `schema.sql` di repositori GitHub Anda, salin seluruh isi SQL-nya, lalu tempel ke kotak **Console** di Cloudflare D1.
5. Klik **Execute**.
6. Pastikan tidak ada error dan **kedelapan tabel** berikut terbentuk (cek di tab **Tables**):
   - `notes` *(artikel, status, ringkasan, visibilitas per artikel, dan mode sampul)*
   - `images` *(aset gambar WebP terkompresi)*
   - `page_views` *(log kunjungan manusia & crawler bot real-time)*
   - `page_views_daily_archive` *(arsip agregat statistik harian > 30 hari agar kuota D1 tetap ringan)*
   - `auth_rate_limits` *(pembatas laju autentikasi Editor Room)*
   - `site_config` *(menyimpan seluruh pengaturan tema, logo, hero, banner rotator, konfigurasi global Shopee, custom script, komentar, AdSense, serta snapshot ringan `shopee_hot_pool` 70 item)*
   - `comments` *(komentar pembaca, balasan admin, status moderasi, & hasil SEO Value Gate)*
   - `shopee_products` *(katalog produk Shopee Affiliate hingga 2.000 item yang terpisah dari `site_config` agar `GET /api/config` tetap ringan dengan Hot Pool 70 item + fallback `/api/shopee/match`)*

---

## Langkah 4: Deploy Cloudflare Worker (`worker.js`) & Pengaturan Keamanan

Worker bertindak sebagai API aman di depan database D1.

1. Di **Cloudflare Dashboard**, buka menu **Compute (Workers)** / **Workers & Pages** → klik **Create** → pilih **Create Worker** (atau **Start with Hello World!**).
2. Beri nama Worker, misalnya `mindlog-api` → klik **Deploy**.
3. Setelah Worker terbuat, klik **Edit code** di pojok kanan atas.
4. Hapus seluruh kode bawaan yang ada di editor, lalu buka file `worker.js` dari repositori GitHub Anda, salin seluruh isinya, dan tempelkan ke editor Worker tersebut.
5. Klik **Deploy** di pojok kanan atas untuk menyimpan kode Worker.
6. Catat alamat URL Worker Anda (contoh: `https://mindlog-api.NAMA_AKUN.workers.dev`).

> **Bagi Pengguna Upgrade dari Versi Lama:** Jika sebelumnya Anda sudah men-deploy `worker.js`, cukup salin ulang isi `worker.js` versi terbaru ke Cloudflare Worker. Endpoint `/api/config` akan menyimpan seluruh pengaturan terbaru (`heroArticleAd`, `shopeeRotator`, `customSnippets`, `comments`, `bannerRotator`, serta pengaturan Logo/Hero), sementara tabel baru **`shopee_products`** beserta indeksnya (`idx_shopee_enabled_order` & `idx_shopee_sort_order`), `comments`, dan `page_views_daily_archive` otomatis ter-bootstrap oleh Worker saat diakses (atau bisa pula dijalankan lewat `schema.sql` di Console D1).

### Langkah 4B: Menghubungkan Binding D1 & Environment Variables ke Worker

> **Penting:** Langkah Binding D1 dan Secrets/Variables di bawah ini dilakukan di **Settings Cloudflare Worker (`mindlog-api`)**, **bukan** di Cloudflare Pages.

Masih di halaman Worker `mindlog-api`:

1. Buka tab **Settings** → **Bindings** → klik **Add** → pilih **D1 database**:
   - **Variable name:** `DB` *(WAJIB huruf besar persis `DB`)*
   - **D1 database:** pilih `mindlog-db`
   - Klik **Save**.
2. Buka bagian **Variables and Secrets** di tab **Settings** → klik **Add** untuk menambahkan item berikut:
   - **Secret `ADMIN_SECRET`** *(Pilih tipe **Secret**, BUKAN Plaintext)*:
     - Isi dengan password/token acak yang kuat (**minimal 32 karakter**). Token inilah yang nanti dipakai untuk login ke **Editor Room**.
   - **Secret `TURNSTILE_SECRET_KEY`** *(Opsional — direkomendasikan jika mengaktifkan komentar pembaca)*:
     - Pilih tipe **Secret** dan isi dengan **Secret Key** dari widget **Cloudflare Turnstile** Anda untuk verifikasi anti-bot komentar di sisi server (lihat [`doku.comment.setting.md`](./doku.comment.setting.md)).
   - **Variable `ALLOWED_ORIGIN`** *(Sangat penting untuk keamanan CORS)*:
     - Isi dengan alamat lengkap domain frontend Anda tanpa garis miring `/` di akhir.
     - Anda dapat memasukkan beberapa origin sekaligus dipisahkan koma (berguna agar alamat preview `.pages.dev` dan domain kustom Anda sama-sama diizinkan), contoh:
       `https://domainanda.com,https://mind-log.pages.dev`
     - *(Jika ingin memakai `www` juga, tambahkan: `,https://www.domainanda.com`)*.
   - **Variable `SITE_BASE_URL`** *(Opsional — untuk `/sitemap.xml` & `/robots.txt` Worker)*:
     - Isi dengan `https://domainanda.com` (tanpa garis miring di akhir).
   - **Variable `ADSENSE_PUBLISHER_ID`** *(Opsional — untuk `/ads.txt` dinamis dari Worker)*:
     - Isi dengan `ca-pub-XXXXXXXXXXXXXXXX` jika sudah terdaftar di Google AdSense.
3. Klik **Save** / **Deploy** jika diminta untuk menerapkan variabel baru.

> **Uji Cepat Worker:** Coba buka `https://mindlog-api.NAMA_AKUN.workers.dev/api/health` di tab baru browser. Jika berhasil, Anda akan melihat JSON: `{"ok":true,"mode":"cloudflare-d1"}`.

---

## Langkah 5: Bootstrap Koneksi D1 (`public/config.js` Minimal atau Env Var Pages)

> **Tidak perlu update `public/config.js` di GitHub lagi setelah instalasi!** Pada Mode D1, seluruh pengaturan tampilan (`site.*`: judul, palet, logo, tema Hero, 10 slot Banner Rotator, footer) dan `adsense.*` disimpan langsung di tabel **`site_config`** database Cloudflare D1 lewat Editor Room. File `public/config.js` (atau Environment Variables di Cloudflare Pages) **hanya** perlu mengetahui 2 nilai bootstrap awal: `storageMode: "d1"` dan `d1.workerUrl`.

Pilih salah satu cara berikut:
- **Opsi 1 (Paling Praktis — Env Var Cloudflare Pages):** Pada Langkah 6 nanti, tambahkan Environment Variables `VITE_STORAGE_MODE=d1` dan `VITE_D1_WORKER_URL=https://mindlog-api.NAMA_AKUN.workers.dev` di Cloudflare Pages (tidak perlu menyentuh `public/config.js` sama sekali).
- **Opsi 2 (Bootstrap Minimal 6 Baris di `public/config.js`):**
  1. Buka repositori hasil fork Anda di GitHub → file `public/config.js` → ikon pensil (**Edit this file**).
  2. Cukup isi bootstrap minimal berikut (tanpa perlu mengisi ratusan baris `site` & `adsense`):

```javascript
/**
 * Mind Log — Bootstrap Minimal Cloudflare D1 (public/config.js)
 */
window.DEVLOG_CONFIG = {
  storageMode: "d1",
  d1: {
    workerUrl: "https://mindlog-api.NAMA_AKUN.workers.dev"
  }
};
```

  3. Klik **Commit changes...** ke branch `main`. Selanjutnya, saat Anda login ke Editor Room untuk pertama kali dengan `ADMIN_SECRET`, pengaturan bawaan otomatis disinkronkan ke tabel `site_config` D1 dan seluruh pengeditan berikutnya langsung tersimpan di D1.

---

## Langkah 6: Menghubungkan Repo GitHub ke Cloudflare Pages

1. Di **Cloudflare Dashboard**, buka **Workers & Pages** → klik **Create** → pilih tab **Pages** → klik **Connect to Git**.
2. Otorisasi akun GitHub Anda, lalu pilih repositori hasil fork (`NAMA_REPO`).
3. Isi pengaturan build persis sebagai berikut:
   - **Production branch:** `main`
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - *(Opsional — Jika memilih Opsi 1 di Langkah 5 tanpa mengedit `public/config.js`):* buka **Environment variables (advanced)** dan tambahkan `VITE_STORAGE_MODE` = `d1` serta `VITE_D1_WORKER_URL` = `https://mindlog-api.NAMA_AKUN.workers.dev`.
4. Klik **Save and Deploy**.
5. Tunggu 1–2 menit hingga proses build selesai. Website Anda kini aktif di alamat sementara `https://NAMA_PROYEK.pages.dev`.

---

## Langkah 7: Menghubungkan Custom Domain Utama ke Cloudflare Pages (Cloudflare DNS)

> **Penting:** Pastikan **Custom Domain utama** (`domainanda.com` atau `notes.domainanda.com`) dipasang di **Cloudflare Pages → Custom domains**, **bukan** di Worker. Worker tetap menggunakan alamat `https://mindlog-api.NAMA_AKUN.workers.dev` (atau opsional subdomain terpisah seperti `api.domainanda.com` lewat *Worker Custom Domains* jika ingin menyembunyikan URL `.workers.dev`).

1. Buka proyek **Cloudflare Pages** yang baru saja Anda deploy (jangan bingung dengan halaman Worker).
2. Klik tab **Custom domains** → klik **Set up a custom domain**.
3. Ketik domain atau subdomain utama Anda (contoh: `domainanda.com` atau `notes.domainanda.com`) → klik **Continue**.
4. Karena domain Anda sudah berada di **Cloudflare DNS** (dari Langkah 2), Cloudflare akan menampilkan pratinjau pembuatan record **CNAME** otomatis → klik **Activate domain**.
5. Tunggu 1–5 menit hingga status SSL/TLS berubah menjadi **Active**.
6. Sekarang buka `https://domainanda.com`!
   - Pastikan `ALLOWED_ORIGIN` pada **Worker** (Langkah 4B) sudah mencakup `https://domainanda.com` agar API D1 berjalan mulus tanpa blokir CORS.

---

## Langkah 8: Login ke Editor Room & Verifikasi Koneksi D1

1. Buka `https://domainanda.com` → klik **Editor Room** di pojok kanan atas.
2. Pada dialog login (yang otomatis mendeteksi mode **Cloudflare D1 Worker**), masukkan nilai **`ADMIN_SECRET`** yang Anda buat di Langkah 4B.
3. Klik **Masuk Editor Room**.
4. Di dalam Editor Room, Anda kini dapat:
   - Menulis, mengedit, mengimpor massal, memeriksa H1 (*Cek H1*), menyisipkan blok `:::widget{...}:::`, menyimpan *Draft*, serta mengunci segmen rahasia dengan `:::locked:::`.
   - Mengunggah gambar yang otomatis dikompresi ke WebP dan disimpan di tabel `images` D1.
   - Memantau **Statistik Pengunjung Manusia & Crawler Bot** (beserta fitur **Arsip Harian** untuk menjaga efisiensi rows read D1) di tab **Statistik**.
   - Memoderasi komentar pembaca, membalas, menyematkan komentar, dan mengatur filter SEO/Turnstile di tab **Komentar**.
   - Mengubah tema (20 palet), bahasa (`id-ID` / `en-US`), studio logo & font, gaya Hero, 10 slot Banner Rotator, **Shopee Rotator** (hingga **2.000 item katalog** di tabel `shopee_products` dengan **Hot Pool 70 item** otomatis berbasis 50 artikel terpopuler + 20 terbaru), Custom Script, maupun data AdSense & Legal — seluruhnya otomatis tersimpan ke database D1 tanpa perlu commit `public/config.js` ke GitHub.

---

## Langkah 9 (Opsional): Persiapan & Pengajuan Google AdSense

Dengan domain kustom aktif di Cloudflare Pages + D1, website Anda sudah memenuhi arsitektur teknis untuk mendaftar [Google AdSense](https://adsense.google.com):

1. Buka **Editor Room → AdSense & Legal**.
2. Pastikan **Email Kontak Resmi** valid dan aktif, serta seluruh 5 halaman wajib (*About, Privacy Policy, Terms & Conditions, Disclaimer, Contact*) terisi lengkap.
3. Terbitkan minimal **12–15 catatan berstatus Published** yang orisinal (> 300 kata publik di luar blok gembok).
4. Setelah mendaftar di AdSense, masukkan **Publisher ID** (`ca-pub-...`) di tab **AdSense & Legal**, centang opsi verifikasi skrip, lalu klik **Simpan Pengaturan AdSense** — data langsung tersimpan ke D1 `site_config` dan endpoint `/ads.txt` Worker ikut membaca `publisherId` dari D1 secara otomatis!
5. *(Opsional)* Isi variable `ADSENSE_PUBLISHER_ID` di Cloudflare Worker atau letakkan `public/ads.txt` di repo GitHub Anda.
6. Daftarkan `https://domainanda.com/sitemap.xml` (atau `https://mindlog-api.NAMA_AKUN.workers.dev/sitemap.xml` untuk sitemap dinamis langsung dari D1) ke Google Search Console.

---

## Apa yang Terjadi & Terdampak pada Model Cloudflare Stack?

### 1. Saat Config Diubah
- **Jika diubah lewat Editor Room (`Tampilan & Config` / `AdSense & Legal`):**
  - Perubahan langsung tersimpan di `localStorage` browser Anda dan otomatis disinkronkan ke tabel **`site_config`** di **Cloudflare D1** (`POST /api/config`) begitu Anda login dengan `ADMIN_SECRET`.
  - Seluruh pengunjung publik langsung membaca konfigurasi terbaru dari D1 (`GET /api/config`) secara *live* tanpa rebuild Cloudflare Pages dan tanpa perlu menyentuh/meng-commit `public/config.js` di GitHub lagi.
- **Jika file `public/config.js` bootstrap diubah di branch `main` GitHub:**
  - Hanya diperlukan sekali di awal instalasi (atau jika URL Worker berubah). **Database Cloudflare D1 dan Worker tidak tersentuh/tidak ter-reset.**
- **Jika variabel Worker diubah (`ADMIN_SECRET`, `ALLOWED_ORIGIN`, `SITE_BASE_URL`, `ADSENSE_PUBLISHER_ID`):**
  - Diubah melalui **Cloudflare Dashboard → Worker → Settings → Variables and Secrets** dan langsung berlaku pada API Worker tanpa perlu rebuild Cloudflare Pages.

### 2. Saat Sebuah Artikel Diterbitkan (`Simpan & Terbitkan`)
- **Proses di browser:** Menyusun slug, membuat ringkasan publik otomatis di luar blok `:::locked:::` (jika kosong), menghitung estimasi waktu baca, dan menjaga blok gembok tetap terenkripsi (`ENC_V1:...`).
- **Yang terdampak / ter-update:**
  - **Cloudflare Worker & Tabel `notes` D1:** Browser mengirim `POST /api/notes` dengan token `ADMIN_SECRET`. Worker memvalidasi origin (`ALLOWED_ORIGIN`), rate limit, dan slug, lalu menjalankan `INSERT ... ON CONFLICT(slug) DO UPDATE` ke tabel `notes` di database D1.
  - **Website Pengunjung:** Artikel langsung tayang seketika untuk seluruh pengunjung secara global.
  - **Sitemap Dinamis Worker:** Endpoint `GET /sitemap.xml` di Worker langsung menyertakan artikel baru tersebut secara otomatis.
  - **Repo GitHub & Cloudflare Pages:** **Sama sekali tidak tersentuh.** Tidak ada commit baru di GitHub dan tidak ada rebuild `dist/` di Cloudflare Pages.

### 3. Saat Gambar Di-paste (`Ctrl+V` / Drag-Drop / Upload) ke Editorial Pad
- **Proses di browser:** `compressImageToWebP()` langsung mencegat file gambar, mengecilkan lebar maksimal ke `1440px`, dan mengompresnya menjadi **WebP** (`< 450 KB`) dengan nama file unik `<nama>-<timestamp>.webp`.
- **Yang terdampak / ter-update:**
  - **Cloudflare Worker & Tabel `images` D1:** Browser mengirim payload JSON base64 WebP ke `POST /api/images` pada Worker (batas aman payload D1: `550 KB`). Worker menyimpannya ke tabel `images` D1 dengan ID unik `img-...`.
  - **Isi Editor & Sampul:** Tautan Markdown `![alt](<workerUrl>/api/images/img-<id>)` langsung disisipkan di posisi kursor, dan kolom **URL Gambar Sampul (`coverImage`)** otomatis terisi jika masih kosong.
  - **Pengiriman ke Pembaca & Cache:** Tidak ada commit GitHub maupun rebuild Pages. Saat artikel dibuka, browser pembaca mengambil gambar lewat `GET /api/images/<id>` dengan header cache `public, max-age=31536000, immutable`. *(Jika artikel dibatalkan setelah paste gambar, baris gambar tetap ada di tabel `images` D1).*

---

## Troubleshooting Khusus Cloudflare Stack

| Masalah | Penyebab | Solusi |
| :--- | :--- | :--- |
| **Error CORS / `403 Origin tidak diizinkan`** | `ALLOWED_ORIGIN` di Worker tidak cocok dengan domain yang dibuka di browser. | Buka **Worker → Settings → Variables and Secrets → `ALLOWED_ORIGIN`**, pastikan berisi origin persis (misal `https://domainanda.com,https://nama-proyek.pages.dev`) tanpa `/` di akhir. |
| **"Token Admin Worker ditolak oleh server Cloudflare"** | `ADMIN_SECRET` belum dibuat sebagai Secret, salah ketik, atau belum di-deploy ulang. | Periksa **Worker → Settings → Variables and Secrets**, pastikan ada Secret bernama persis `ADMIN_SECRET` dan klik Deploy jika diminta. |
| **Terkena blokir `429 Too Many Requests` saat login** | Fitur anti-brute-force Worker mengunci IP selama 15 menit setelah 5x salah token. | Tunggu sesuai hitungan detik pada pesan error, lalu login ulang dengan token `ADMIN_SECRET` yang benar. |
| **Error `DB is undefined` / `500` dari Worker** | Binding D1 `DB` belum terhubung ke Worker atau `schema.sql` belum dijalankan. | Cek **Worker → Settings → Bindings** (Variable name wajib `DB` mengarah ke `mindlog-db`) dan pastikan kedelapan tabel dari `schema.sql` (`notes`, `images`, `page_views`, `page_views_daily_archive`, `auth_rate_limits`, `site_config`, `comments`, `shopee_products`) sudah dibuat di Console D1. |
| **Gambar gagal diunggah ("melewati batas aman D1")** | Ukuran payload WebP melebihi batas aman row D1 (`550 KB`). | Kompresor bawaan mengecilkan gambar ke `< 450 KB`; untuk gambar beresolusi sangat ekstrem, perkecil dimensi atau *crop* gambar sebelum diunggah. |
