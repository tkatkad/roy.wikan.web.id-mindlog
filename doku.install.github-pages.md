# Tutorial 1: Instalasi Mind Log dengan GitHub Pages Saja (Murni GitHub)

Panduan ini ditujukan untuk Anda yang ingin menjalankan **Mind Log 100% di ekosistem GitHub** tanpa akun Cloudflare, tanpa database eksternal, dan tanpa biaya tambahan (**Rp 0 / Gratis**).

- **Hosting Website:** GitHub Pages (`https://USERNAME_ANDA.github.io/NAMA_REPO/`)
- **Penyimpanan Catatan & Gambar:** File Markdown (`.md`) dan gambar WebP langsung di repositori GitHub Anda (`storageMode: "github"`)
- **Build & Deploy:** Otomatis melalui GitHub Actions (`.github/workflows/deploy.yml`)

> **Catatan Penting Sebelum Memulai:**
> Pada akun GitHub gratis, **GitHub Pages mewajibkan repositori berstatus Public**. Jangan khawatir mengenai bagian catatan rahasia: segmen yang dikunci dengan `:::locked:::` dienkripsi 100% di browser menggunakan **AES-GCM 256-bit + PBKDF2 210.000 iterasi**, sehingga isinya tetap tidak dapat dibaca oleh publik yang melihat repositori Anda. *(Catatan berstatus `draft` di Mode A tetap tersimpan sebagai file `.md` di repo Public—jika Anda membutuhkan draft yang benar-benar tersembunyi dari publik, gunakan jalur Cloudflare Pages Private Repo atau Cloudflare D1).*

---

## Langkah 1: Fork (atau Use Template) Repositori Mind Log

1. Login ke akun GitHub Anda.
2. Buka halaman repositori **Mind Log** di GitHub.
3. Klik tombol **Fork** di pojok kanan atas halaman repositori.
   - *(Jika Anda pemilik repositori asli: GitHub tidak mengizinkan fork repo sendiri. Buka **Settings → centang Template repository**, lalu klik **Use this template → Create a new repository**).*
4. Biarkan nama repositori `mind-log` atau ganti sesuai keinginan (misalnya `catatan-pribadi`), pastikan visibilitas **Public**, lalu klik **Create fork**.
5. Sekarang Anda memiliki salinan penuh kode di `https://github.com/USERNAME_ANDA/NAMA_REPO`.

---

## Langkah 2: Membuat GitHub Fine-Grained Personal Access Token (PAT)

Token ini digunakan agar Anda bisa login ke **Editor Room** di website dan menulis, mengedit, mengunggah gambar, serta menghapus catatan langsung ke repositori GitHub Anda.

1. Di GitHub, klik foto profil Anda di pojok kanan atas → pilih **Settings**.
2. Gulir ke menu paling bawah di sebelah kiri → klik **Developer settings**.
3. Pilih **Personal access tokens** → **Fine-grained tokens** → klik **Generate new token**.
4. Isi formulir token:
   - **Token name:** `Mind Log Editor`
   - **Expiration:** Pilih masa berlaku sesuai kenyamanan (misal `90 days` atau `No expiration`).
   - **Repository access:** Pilih **Only select repositories**, lalu pilih **hanya** repositori hasil fork Anda (`USERNAME_ANDA/NAMA_REPO`).
   - **Permissions** → buka **Repository permissions** → cari **Contents** → ubah menjadi **Read and write**.
5. Klik **Generate token** di bagian bawah.
6. **Penting:** Segera salin token yang muncul (`github_pat_...`) ke Password Manager atau catatan aman di komputer Anda. GitHub tidak akan menampilkannya lagi setelah halaman ditutup.

> **Peringatan Keamanan:** Jangan pernah menempelkan token `github_pat_...` ke dalam file `public/config.js` atau file apa pun yang di-*commit* ke GitHub. Token hanya dimasukkan di browser saat login **Editor Room**.

---

## Langkah 3: Mengonfigurasi `public/config.js`

> **Penting bagi Pengguna yang Mem-Fork:** File `public/config.js` tidak otomatis mengubah `storageMode`, `github.owner`, `github.repo`, maupun data identitas yang sudah terisi milik pemilik repositori asal. Jika repo asal sebelumnya memakai Mode B (`storageMode: "d1"`) dan data pribadi pemilik asal, Anda **wajib** menggantinya seperti contoh di bawah sebelum deploy agar website tidak mengarah ke Worker/identitas pemilik asal.

1. Buka repositori hasil fork Anda di GitHub.
2. Buka file `public/config.js`, lalu klik ikon pensil (**Edit this file**).
3. Sesuaikan konfigurasi berikut (pastikan `storageMode` bernilai `"github"`, `github.owner` dan `github.repo` sesuai akun Anda, serta `d1.workerUrl` dikosongkan):

```javascript
/**
 * Mind Log — File Konfigurasi Pusat (public/config.js)
 */
window.DEVLOG_CONFIG = {
  storageMode: "github",
  site: {
    title: "Mind Log", // Ganti dengan nama situs/catatan Anda
    description: "Catatan teknis dan ruang pikir pribadi.",
    author: "Nama Anda",
    baseUrl: "", // Biarkan "" agar otomatis mendeteksi URL GitHub Pages Anda
    language: "id-ID", // "id-ID" (Indonesia) atau "en-US" (English)
    palette: "professional", // 20 pilihan palet (Standar, Iron Maiden, Guns N' Roses, WordPress, Superman)
    paletteMode: "light", // "light" = latar putih, "dark" = latar gelap
    logoStyle: "auto", // 9 pilihan gaya logo ("auto", "modern-tech", "monogram-emblem", "editorial-split-rule", "boxed-stamp", "pill-soft-emblem", "terminal-badge", "saas-gradient", "editorial-minimalist")
    logoSlogan: "",
    showHeroKicker: true,
    heroKicker: "",
    notesPerPage: 5,
    footerCopyright: "Nama Anda",
    footerWhatsapp: "+628986886061", // Kosongkan "" jika tidak ingin menampilkan ikon WhatsApp
  },
  github: {
    owner: "USERNAME_GITHUB_ANDA", // WAJIB diisi username GitHub Anda, misal: "budi-dev"
    repo: "NAMA_REPO_ANDA",        // WAJIB diisi nama repo fork Anda, misal: "mind-log"
    branch: "main",
    notesPath: "content/notes",
    imagesPath: "content/images",
  },
  d1: {
    workerUrl: "",
  },
  admin: {
    passwordHash: "",
  },
  adsense: {
    publisherId: "",
    enableVerificationScript: false,
    enableCookieNotice: true,
    contactEmail: "",
    contactPhone: "",
    location: "Indonesia",
    legalEntityName: "",
    aboutBio:
      "Mind Log adalah publikasi catatan teknis, dokumentasi rekayasa perangkat lunak, serta arsip pengetahuan terbuka.",
    contactNote:
      "Kami terbuka untuk masukan teknis, koreksi artikel, maupun pertanyaan hak cipta melalui email resmi di bawah ini.",
    customPrivacyExtra: "",
    lastUpdated: "2026-12-08",
  },
};
```

4. Klik **Commit changes...** untuk menyimpan ke branch `main`.

---

## Langkah 4: Mengaktifkan GitHub Pages via GitHub Actions

Repositori sudah dilengkapi file workflow otomatis di `.github/workflows/deploy.yml` dan file fallback SPA `public/404.html`.

1. Di halaman repositori GitHub Anda, klik tab **Settings** → pilih menu **Pages** di sebelah kiri.
2. Pada bagian **Build and deployment** → **Source**, ubah dari *Deploy from a branch* menjadi **GitHub Actions**.
3. Buka tab **Actions** pada repositori Anda:
   - Jika workflow belum berjalan otomatis setelah commit `public/config.js`, klik workflow **Deploy Mind Log ke GitHub Pages** di panel kiri → klik **Run workflow** → **Run workflow**.
4. Tunggu sekitar 1–2 menit hingga status workflow berubah menjadi hijau (centang).
5. Kembali ke **Settings → Pages**. Alamat website aktif Anda akan muncul di bagian atas halaman, misalnya:
   - `https://USERNAME_ANDA.github.io/NAMA_REPO/` *(atau `https://USERNAME_ANDA.github.io/` jika nama repo Anda persis `USERNAME_ANDA.github.io`)*.

---

## Langkah 5: Login ke Editor Room & Menulis Catatan Pertama

1. Buka alamat website GitHub Pages Anda.
2. Klik tombol **Editor Room** di pojok kanan atas navbar (atau buka `/admin` / `?admin=1`).
3. Pada dialog login, pilih tab **GitHub PAT** → tempelkan token `github_pat_...` dari Langkah 2 → klik **Masuk Editor Room**.
4. Coba buat catatan baru di menu induk **Tulis Baru** dan klik **Terbitkan**.
5. Dalam hitungan detik, file Markdown baru akan otomatis tersimpan di folder `content/notes/slug-anda.md` pada repositori GitHub Anda!
6. Jangan lupa klik tombol **Sinkronkan `sitemap.xml` & `robots.txt` ke GitHub** di menu **Daftar Catatan** atau saat menerbitkan agar mesin pencari selalu mendapat peta situs terbaru.

---

## Langkah 6 (Opsional): Memasang Custom Domain di GitHub Pages (Tanpa Cloudflare)

Jika Anda memiliki domain sendiri dan ingin memasangnya langsung di **GitHub Pages** tanpa memakai Cloudflare:

1. Di registrar domain Anda (Niagahoster, Namecheap, Rumahweb, dll.), atur DNS domain:
   - Untuk **subdomain** (misal `notes.domainanda.com`): buat record `CNAME` yang mengarah ke `USERNAME_ANDA.github.io`.
   - Untuk **apex/root domain** (misal `domainanda.com`): buat 4 record `A` mengarah ke IP GitHub Pages (`185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`).
2. Di GitHub repo Anda → **Settings → Pages → Custom domain**, masukkan domain Anda → klik **Save**, lalu centang **Enforce HTTPS** setelah sertifikat SSL aktif.
3. Perbarui `site.baseUrl` di `public/config.js` menjadi `"https://domainanda.com"` (tanpa garis miring di akhir) agar canonical URL dan `sitemap.xml` mengarah ke domain kustom.

---

## Apa yang Terjadi & Terdampak pada Model GitHub Pages?

### 1. Saat Config Diubah
- **Jika diubah lewat Editor Room (`Tampilan & Config` / `AdSense & Legal`) tanpa commit GitHub:**
  - Perubahan langsung ditulis ke `localStorage` browser Anda (`devlog_runtime_config_override`) sehingga langsung terlihat *live* di perangkat Anda saja. Pada mode pengembangan lokal (`npm run dev`), isi menu **11. Sync D1 & Bootstrap `config.js`** juga otomatis ditulis ke disk server dev *(catatan: panel `<> Code` di IDE cloud bisa tetap menampilkan snapshot lama sampai disinkronkan oleh IDE/agen)*.
- **Jika klik `Save Config` saat login dengan GitHub PAT, atau commit `public/config.js` ke branch `main`:**
  - Aplikasi otomatis meng-*commit* file `public/config.js` terbaru ke repositori GitHub Anda, yang kemudian memicu workflow **GitHub Actions** (`.github/workflows/deploy.yml`) untuk menjalankan `npm ci` → `node scripts/generate-seo.mjs` → `npm run build` → deploy ulang `dist/` ke GitHub Pages (±1–2 menit).
  - Setelah workflow selesai, seluruh pengunjung langsung menerima konfigurasi baru (tema palet, bahasa, logo, paginasi, halaman legal). *(Anda juga bisa memakai tombol **Unduh `config.js`** atau **Salin `config.js`** di Bagian 11 untuk commit manual).*

### 2. Saat Sebuah Artikel Diterbitkan (`Simpan & Terbitkan`)
- **Proses di browser:** Membuat slug (jika kosong), mengambil ringkasan publik di luar blok `:::locked:::` (jika kosong), menghitung estimasi waktu baca, dan menjaga blok gembok tetap dalam bentuk ciphertext `ENC_V1:...`.
- **Yang terdampak / ter-update:**
  - **Repositori GitHub:** Browser memanggil GitHub Contents API (`PUT`) memakai Fine-Grained PAT Anda dan membuat **1 commit baru** berupa file `content/notes/<slug>.md` (sekaligus menyimpan salinan instan di `localStorage` browser admin).
  - **Website Pengunjung:** Catatan baru langsung terbaca secara *real-time* dari GitHub API saat halaman dimuat.
  - **GitHub Actions & SEO:** Commit baru di `main` otomatis memicu build ulang GitHub Actions, yang juga menjalankan `scripts/generate-seo.mjs` untuk memperbarui `sitemap.xml` dan `robots.txt` pada hasil build `dist/`. *(Anda juga dapat menyinkronkan `public/sitemap.xml` & `public/robots.txt` ke repo langsung dari Editor Room).*

### 3. Saat Gambar Di-paste (`Ctrl+V` / Drag-Drop / Upload) ke Editorial Pad
- **Proses di browser:** `compressImageToWebP()` langsung mencegat file gambar, mengecilkan lebar maksimal ke `1440px`, dan mengompresnya menjadi **WebP** (`< 450 KB`) dengan nama file unik `<nama>-<timestamp>.webp`.
- **Yang terdampak / ter-update:**
  - **Repositori GitHub:** File biner WebP langsung diunggah via GitHub Contents API (`PUT`) ke `content/images/<nama-file>.webp` (**menambah 1 commit baru** di branch `main`).
  - **Isi Editor & Sampul:** Tautan Markdown `![alt](https://raw.githubusercontent.com/<owner>/<repo>/<branch>/content/images/<nama-file>.webp)` langsung disisipkan di posisi kursor, dan kolom **URL Gambar Sampul (`coverImage`)** otomatis terisi jika masih kosong.
  - **Pipeline Build:** Karena upload gambar membuat commit baru di `main`, GitHub Actions ikut terpicu build ulang meskipun gambar sudah langsung bisa diakses lewat `raw.githubusercontent.com`. *(Jika pembuatan artikel dibatalkan setelah paste gambar, file `.webp` tetap berada di `content/images/` sampai dihapus manual).*

---

## Troubleshooting Khusus GitHub Pages

| Masalah | Penyebab | Solusi |
| :--- | :--- | :--- |
| **Halaman `404` saat refresh URL catatan** | GitHub Pages hanya melayani berkas statis secara bawaan. | Pastikan file `public/404.html` ada dan ikut ter-build ke `dist/404.html` oleh `.github/workflows/deploy.yml`, serta jangan hapus skrip redirect `?p=` di `index.html`. |
| **"GitHub Personal Access Token tidak valid"** | Token salah ketik, kedaluwarsa, atau izin `Contents: Read and write` belum aktif. | Buat ulang Fine-Grained PAT di Developer Settings, pilih repo yang benar, dan pastikan **Repository permissions → Contents = Read and write**. |
| **Website tampil kosong / aset gagal dimuat di `username.github.io/nama-repo/`** | `base` di `vite.config.ts` berubah dari `'./'`. | Pastikan `vite.config.ts` tetap memakai `base: './'`. |
| **Perubahan config di Editor Room hilang saat dibuka di perangkat lain** | Login belum memakai GitHub PAT atau `public/config.js` di repositori belum di-commit. | Login dengan GitHub PAT lalu klik **Save Config**, atau gunakan tombol **Unduh `config.js`** / **Salin `config.js`** dari bagian **11. Sync D1 & Bootstrap `config.js`** lalu *commit* ke repositori GitHub Anda. |
