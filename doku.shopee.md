# Panduan Lengkap Shopee Affiliate Rotator — Mind Log

Dokumentasi teknis dan operasional fitur **Shopee Affiliate Rotator (Mode Ringan Tanpa API)** pada Mind Log: mulai dari alur algoritma penampil hingga kartu terbit di artikel, daftar konfigurasi penting, berbagai cara memasukkan data produk/tautan afiliasi, hingga langkah troubleshooting apabila tautan tidak muncul di halaman artikel.

> **Lokasi di Editor Room (`/admin`):**  
> **Tampilan & Config → Mode Advanced → 9. Banner dan Shopee Rotator → Tab `Shopee Affiliate Rotator`**

---

## Daftar Isi

1. [Ringkasan Arsitektur & File Terkait](#1-ringkasan-arsitektur--file-terkait)
2. [Alur Algoritma Penampil Hingga Tampil di Artikel](#2-alur-algoritma-penampil-hingga-tampil-di-artikel)
   - [Tahap 1 — Resolusi & Sinkronisasi Konfigurasi](#tahap-1--resolusi--sinkronisasi-konfigurasi)
   - [Tahap 2 — 8 Gerbang Kelayakan Artikel (Opt-Out & Ambang Kata)](#tahap-2--8-gerbang-kelayakan-artikel-opt-out--ambang-kata)
   - [Tahap 3 — Skoring Kandidat Produk (0–100 & Fuzzy Levenshtein)](#tahap-3--skoring-kandidat-produk-0100--fuzzy-levenshtein)
   - [Tahap 4 — Pemilihan Produk 3-Tingkat & Mode Rotasi](#tahap-4--pemilihan-produk-3-tingkat--mode-rotasi)
   - [Tahap 5 — Penempatan Otomatis vs Shortcode Manual (`___sh___` & `:::sh{...}:::`)](#tahap-5--penempatan-otomatis-vs-shortcode-manual-___sh___--sh)
   - [Tahap 6 — Pembungkusan URL `an_redir` & Rendering Komponen](#tahap-6--pembungkusan-url-an_redir--rendering-komponen)
3. [Konfigurasi Shopee yang Penting (`site.shopeeRotator`)](#3-konfigurasi-shopee-yang-penting-siteshopeerotator)
   - [Tabel Properti Konfigurasi Global](#tabel-properti-konfigurasi-global)
   - [Struktur Tiap Item Produk (`ShopeeProductItem`)](#struktur-tiap-item-produk-shopeeproductitem)
   - [Kontrol Visibilitas Per Tag & Per Artikel](#kontrol-visibilitas-per-tag--per-artikel)
   - [Contoh Konfigurasi di `public/config.js`](#contoh-konfigurasi-di-publicconfigjs)
4. [Cara Memasukkan Data Link Shopee Affiliate (4 Metode)](#4-cara-memasukkan-data-link-shopee-affiliate-4-metode)
   - [Metode 1 — Bookmarklet 1-Klik & Ekstraktor Halaman Shopee](#metode-1--bookmarklet-1-klik--ekstraktor-halaman-shopee)
   - [Metode 2 — Import / Paste Massal (Format Pipa `|`, Tab/Excel, atau CSV)](#metode-2--import--paste-massal-format-pipa--tabexcel-atau-csv)
   - [Metode 3 — Tambah & Edit Satuan di Pusat Data Produk](#metode-3--tambah--edit-satuan-di-pusat-data-produk)
   - [Metode 4 — Edit JSON Langsung di `public/config.js`](#metode-4--edit-json-langsung-di-publicconfigjs)
5. [Penempatan Presisi (`___sh___` & `:::sh{...}:::`) + Angle Shifting](#5-penempatan-presisi-___sh___--sh--angle-shifting)
6. [Tips & Troubleshooting Jika Tidak Muncul di Halaman Artikel](#6-tips--troubleshooting-jika-tidak-muncul-di-halaman-artikel)

---

## 1. Ringkasan Arsitektur & File Terkait

Fitur ini bekerja **100% tanpa API eksternal Shopee** (*No-API Light Mode*): tautan produk biasa (`shopee.co.id`, dll.) otomatis dibersihkan parameter pelacakan bawaannya lalu dibungkus ke tautan Universal Link `an_redir` menggunakan `Affiliate ID` dan `sub_id` berbasis slug artikel.

Komponen dan modul yang terlibat:

| File | Peran |
| :--- | :--- |
| `src/lib/shopeeAffiliate.ts` | Normalisasi config (`MAX_SHOPEE_ITEMS = 300` Mode A, `MAX_D1_SHOPEE_ITEMS = 2000` Mode D1, `SHOPEE_HOT_POOL_LIMIT = 70`), parser import massal, pembersih & pembungkus URL `an_redir`, penghitung kata publik, penilai skor (exact + Levenshtein), 8 gerbang kelayakan, pemilihan rotasi 3-tingkat, `resolveShopeeManualBlockItem()` (`#nomor` via `catalogIndex`, `id`, atau `#kata-kunci`), serta `collectManualShopeeBlockRefs()`. |
| `src/lib/shopeeAngleHelper.ts` | Ekstraktor sinyal harga/terjual (`Rp...`, `terjual`), 4 preset *Angle Shifting* siap pakai, dan pembuat prompt AI terstruktur dwibahasa (`buildShopeeAnglePrompt`). |
| `src/lib/articleVisibility.ts` | Resolusi prioritas visibilitas per artikel (`note.visibility.affiliate`) vs aturan tag (`tagVisibilityRules`) vs saklar global. |
| `src/lib/markdown.ts` | Parser segmen `___sh___` dan `:::sh{...}:::` (`splitContentSegments`, `buildShopeeBlockMarkup`, `extractMarkdownInsertionTargets`) lengkap dengan normalisasi tanda kutip/spasi/kapital & penutupan anti-bocor, pengeksklusian blok afiliasi dari TOC/excerpt/hitungan kata serta penjagaan garis `___` biasa (`<hr>`), plus pemecah HTML (`splitHtmlForMidArticleInsertions`). |
| `src/lib/storage/adapter.ts` | Operasi D1 `shopee_products` (`listShopeeProductsD1`, `saveShopeeProductsBulkD1`, `updateShopeeProductD1`, `deleteShopeeProductD1`, `rebuildShopeeHotPoolD1`, `bootstrapShopeeCatalogD1`, `matchShopeeProductsForNoteD1`) serta pengosongan `items: []` pada `POST /api/config` ketika katalog D1 aktif agar payload `site_config` selalu ringkas. |
| `src/components/NoteEditor.tsx` | Tombol toolbar **Shopee Affiliate**, modal penyisipan berbasis form & dropdown bagian/heading artikel, pemuatan otomatis hingga **250 item katalog D1** saat modal dibuka (memakai `catalogIndex` untuk `#1`, `#2`, dst.), default cerdas saat hook/CTA kosong, asisten *Angle Shifting* 1-klik, indikator blok afiliasi terbaca di tab **Tulis**, dan pratinjau kartu langsung di tab **Pratinjau**. |
| `src/components/ShopeeRotatorPanel.tsx` | UI pengaturan utama (Menu 9), Live Preview URL `an_redir`, Simulator & Audit Skor Artikel (+ tombol salin *Angle Shifting Prompt*), Import Massal (hingga **2.000 item** di D1 / 300 di Mode A), Manajemen Pool dengan **paginasi 25 item/halaman** & pencarian server-side D1, tombol **`Perbarui Hot Pool (N/70)`** (memicu verifikasi/auto-bootstrap tabel & refresh Hot Pool), ekspor seluruh katalog D1, dan Daftar Pengecualian Slug/Tag. |
| `src/components/ShopeeBookmarkletBuilder.tsx` | Generator bookmarklet browser 1-klik yang mengekstrak harga (`Rp...`), jumlah terjual, detail DOM produk (hingga 380 kar), atau hingga 60 kartu pencarian sekaligus. |
| `src/components/ShopeeAffiliateCard.tsx` | Renderer tampilan `card` dan `link` (beserta blok pengantar kontekstual `hookText` di atas judul produk) dengan atribut `rel="sponsored noopener noreferrer"`. |
| `src/components/NoteDetailView.tsx` | Eksekutor gerbang kelayakan, resolver blok manual `___sh___` / `:::sh{...}:::` beserta override per artikel, fallback **Hybrid D1 (`GET /api/shopee/match`)** jika item di Hot Pool 70 belum cocok/belum memuat referensi manual, peredam duplikasi slot `mid` otomatis, serta penempatan slot `bottom`. |
| `functions/[[path]].js` & `scripts/generate-seo.mjs` | Pembersihan blok `___sh___`, `:::sh{...}:::`, `:::locked`, dan `:::widget` sebelum ekstraksi snippet OG/Googlebot dan TOC statis/SSR. |
| `schema.sql` & `worker.js` | Tabel D1 **`shopee_products`** (maks 2.000 item + 2 indeks `idx_shopee_enabled_order` & `idx_shopee_sort_order`), **auto-bootstrap atomik** (`ensureShopeeProductsTable`) pada `/api/health`, `/api/config`, & seluruh rute Shopee, penyusun otomatis **Hot Pool 70** (`50 artikel terpopuler + 20 artikel terbaru`) di `site_config.id = 'shopee_hot_pool'`, endpoint `/api/shopee/bootstrap`, `/api/shopee/products`, `/api/shopee/rebuild-hot-pool`, dan Edge-cached `GET /api/shopee/match`. |
| `public/config.js` | Sumber konfigurasi awal/fallback statis (Mode A hingga 300 item) pada `window.DEVLOG_CONFIG.site.shopeeRotator`. |

---

## 2. Alur Algoritma Penampil Hingga Tampil di Artikel

Ketika pembaca membuka sebuah artikel (`/note/:slug`), `NoteDetailView.tsx` menjalankan 6 tahap berikut secara berurutan:

```text
[Tahap 1: localStorage / D1 site_config + Hot Pool 70 / public/config.js]
                         │
                         ▼
[Tahap 2: 8 Gerbang Kelayakan Artikel (isArticleEligibleForShopeeRotator)]
   ├─ Gagal (disabled / draft / 0 item / < minPublicWords / opt-out) ──▶ Return null (Tidak Tampil)
   ▼ Lolos
[Tahap 3: Skoring Kandidat 0–100 (evaluateShopeeCandidatesForNote)]
   ├─ Tag Score (maks 55) + Body/Judul Score (maks 45) + Floor Score
   ├─ (Hybrid Mode D1 jika ref manual hilang / Hot Pool 70 < 65) ──▶ GET /api/shopee/match?slug=...
   ▼
[Tahap 4: Pemilihan 3-Tingkat & Rotasi (selectShopeeProductWithDiagnostics)]
   ├─ 1. matched-pool (skor ≥ 65 & selisih ≤ 8 poin dari skor tertinggi)
   ├─ 2. fallback-global (item dengan isFallbackGlobal = true)
   ├─ 3. fallback-all (jika fallbackToAllWhenNoTagMatch = true)
   └─ 4. none ──▶ Fail-safe: Tidak Tampil
                         │
                         ▼ (Jika terpilih)
[Tahap 5: Penempatan (midShopeeTarget + bottomShopeeItem, anti-duplikat)]
                         │
                         ▼
[Tahap 6: Bungkus an_redir + Render <ShopeeAffiliateCard />]
```

### Tahap 1 — Resolusi, Skala Katalog D1 & Hot Pool 70

1. `getRuntimeConfig()` (`src/lib/config.ts`) membaca konfigurasi dengan urutan prioritas:
   `localStorage` override (`devlog_runtime_config_override`) → cache remote (`devlog_remote_config_cache`) → `window.DEVLOG_CONFIG` (`public/config.js`) → `DEFAULT_CONFIG`.
2. **Mode A (`storageMode: "github"` / Lokal):** Seluruh item disimpan langsung di `site.shopeeRotator.items` pada `public/config.js` dengan batas **maksimal 300 item** agar bundle statis tetap ringan di browser pembaca.
3. **Mode B (`storageMode: "d1"` — Arsitektur Hybrid 2.000 Produk + Hot Pool 70):**
   - Katalog master produk hingga **2.000 item** (`MAX_D1_SHOPEE_ITEMS`) disimpan terpisah di tabel **`shopee_products`** Cloudflare D1 beserta indeks `idx_shopee_enabled_order` dan `idx_shopee_sort_order`, sehingga tidak membebani row `site_config` (`256 KB`). Tabel dan kedua indeksnya di-**auto-bootstrap secara atomik** oleh `worker.js` (`ensureShopeeProductsTable`) saat `/api/health`, `/api/config`, atau endpoint Shopee pertama kali diakses (plus auto-migrasi data lama dari `site_config`).
   - Worker menyusun kurasi otomatis bernama **Hot Pool 70 (`SHOPEE_HOT_POOL_LIMIT = 70`)** berdasarkan skor kemiripan terhadap **50 artikel terpopuler** (akumulasi `page_views` + `page_views_daily_archive`) ditambah **20 artikel terbit terbaru** (ditambah cadangan global bila slot masih tersisa) dan menyimpannya di snapshot `site_config.id = 'shopee_hot_pool'` (diperbarui otomatis maksimal tiap **6 jam**, setiap kali artikel disimpan/dihapus, maupun manual via tombol **`Perbarui Hot Pool`**).
   - Saat pengunjung publik membuka aplikasi (`GET /api/config`), Worker hanya mengirimkan pengaturan global + **≤ 70 item Hot Pool** (beserta `catalogIndex` masing-masing item dan metadata `catalogTotal`, `hotPoolLimit`, `hotPoolUpdatedAt`, `hotPoolPopularCount`, `hotPoolRecentCount`), sehingga muatan jaringan dan pemrosesan browser tetap cepat.
   - Jika suatu saat pengunjung membuka **artikel lama/niche (#71 ke atas)** yang belum mencapai `matched-pool` (`skor ≥ 65`) dari 70 item Hot Pool, **atau** artikel tersebut memakai shortcode manual `___sh #N___` yang item-nya tidak ada di dalam Hot Pool 70, `NoteDetailView.tsx` otomatis memanggil endpoint Edge-cached **`GET /api/shopee/match?slug=...&refs=...`** untuk mengambil produk paling cocok langsung dari seluruh 2.000 item di D1 dan menggabungkannya tanpa duplikasi.
4. Konfigurasi dinormalisasi oleh `normalizeShopeeRotatorConfig()` (membersihkan `affiliateId`, memvalidasi `redirHost`, membentuk `subIdPrefix`, menjaga metadata Hot Pool D1, dsb.).

### Tahap 2 — 8 Gerbang Kelayakan Artikel (Opt-Out & Ambang Kata)

Fungsi `isArticleEligibleForShopeeRotator(config, note)` memeriksa artikel melalui **8 gerbang cepat** sebelum melakukan skoring:

1. **Saklar Utama (`rotator.enabled`):** harus `true`. Jika `false` → berhenti (`'disabled'`).
2. **Status Artikel (`note.status`):** harus `'published'`. Artikel `draft` tidak pernah menampilkan afiliasi (`'not-published'`).
3. **Ketersediaan Item Aktif:** minimal ada 1 item di `items` dengan `enabled: true` dan `productUrl` valid (`'no-active-items'`).
4. **Kesiapan Pelacakan (`affiliateId` / Shortlink):** harus memiliki `affiliateId` terisi **atau** minimal ada 1 item aktif berupa shortlink (`s.shopee.co.id` non-`an_redir`, `shope.ee`, `shp.ee`) yang tidak membutuhkan wrapping ulang (`'missing-affiliate-id'`).
5. **Pengecualian Slug (`excludedSlugs`):** slug artikel tidak boleh ada dalam daftar `excludedSlugs` (`'excluded-slug'`).
6. **Prioritas Visibilitas Artikel & Tag (`resolveArticleVisibility`):**
   - **Prioritas 1 — Override Artikel (`note.visibility.affiliate`):** jika `'show'` → dipaksa lolos; jika `'hide'` → berhenti (`'article-override-hide'`).
   - **Prioritas 2 — Aturan Tag (`site.tagVisibilityRules`):** jika artikel mengikuti bawaan dan memiliki tag yang diset `'hide'`, maka **`hide` menang atas `show`** (`'excluded-tag'`). Jika ada tag `'show'` tanpa tag `'hide'`, fitur aktif.
   - **Prioritas 3 — Global:** mengikuti `rotator.enabled`.
7. **Pengecualian Tag Rotator (`excludedTags`):** kecuali jika `note.visibility.affiliate === 'show'`, tag artikel diperiksa terhadap `rotator.excludedTags` (bawaan: `['kebijakan', 'edukasi-anak', 'opini-sensitif']`). Jika cocok → berhenti (`'excluded-tag'`).
8. **Ambang Minimal Kata Publik (`minPublicWords`, bawaan `300`):**
   - `extractPublicArticleTextAndWordCount(note.contentMd)` memecah artikel dengan `splitContentSegments()` dan **hanya mengambil segmen `markdown` publik**.
   - Blok terenkripsi (`:::locked:::`) dan blok interaktif (`:::widget:::`), blok kode (`` ``` `` / `` ` ``), gambar Markdown, tautan URL, serta tag HTML dibersihkan terlebih dahulu sebelum menghitung kata bersih.
   - Jika `wordCount < minPublicWords` → berhenti (`'below-min-words'`).

> **Catatan Audit Simulator:** Saat `ShopeeRotatorPanel` memeriksa kesiapan konten di mode pratinjau/audit ketika saklar utama masih OFF (`ignoreGlobalSwitches: true`), gerbang `enabled === false` dan status global dilewati agar admin tetap dapat melihat artikel mana yang memenuhi syarat kata dan tidak terkena opt-out tag/artikel.

### Tahap 3 — Skoring Kandidat Produk (0–100 & Fuzzy Levenshtein)

Fungsi `evaluateShopeeCandidatesForNote()` menilai setiap item aktif yang valid terhadap **judul artikel**, **tag artikel**, dan **teks markdown publik** (ambang lulus **`SHOPEE_MATCH_THRESHOLD = 65`**):

1. **Tag Score (maksimal `55` poin):**
   - Membandingkan setiap `item.targetTags` terhadap:
     - **Tag artikel (`note.tags`):** cocok persis = bobot `1.0`, cocok sebagian/token = `0.65`.
     - **Judul & isi artikel publik:** dicocokkan per kata secara **exact** (termasuk bentuk jamak `-s` dan akhiran `-nya` via `hasArticleToken`) maupun **fuzzy** (akar kata/imbuhan, awalan bersama minimal 5–6 huruf, atau jarak edit `boundedLevenshtein` maksimal 1–2 huruf dengan pagar anti false-positive).
   - Skor minimum langsung dari tag artikel: ≥ 2 tag exact = `55`, 1 tag exact = `45`, partial = `32`.
2. **Body & Title/CTA Score (maksimal `45` poin):**
   - Token inti diekstrak dari `item.title` + `item.ctaLabel` melalui `extractMeaningfulTokens()` (menyaring lebih dari 150 kata promo/umum di `MATCH_STOPWORDS` seperti *promo, murah, diskon, gratis, ongkir, warna, ukuran, ori, official, terbaik*, angka murni, dan kata < 3 huruf kecuali singkatan inti `ai`, `pc`, `tv`, `hp`, `ac`).
   - Setiap token inti dicocokkan exact maupun fuzzy terhadap judul + isi publik artikel.
3. **Lantai Skor (`floorScore`) untuk Kecocokan Kata Judul Produk:**
   - **Exact match token judul produk di artikel:** ≥ 3 kata = lantai **`92`**, 2 kata = **`80`**, 1 kata = **`67`**.
   - **Fuzzy match token judul produk di artikel:** ≥ 3 kata = lantai **`84`**, 2 kata = **`74`**, 1 kata = **`65`**.
   - Total skor akhir dibulatkan 1 desimal dengan batas atas `100`, lalu kandidat diurutkan berdasarkan `score` tertinggi → `exactMatchCount` → `matchedCount`.

### Tahap 4 — Pemilihan Produk 3-Tingkat & Mode Rotasi

Fungsi `selectShopeeProductWithDiagnostics()` memilih 1 produk per slot penempatan melalui urutan fallback bertingkat:

1. **Tingkat 1 (`matched-pool`):** Jika ada kandidat dengan `score >= 65`, sistem membentuk *top pool* berisi kandidat yang selisih skornya **≤ 8 poin** dari `topScore`.
2. **Tingkat 2 (`fallback-global`):** Jika tidak ada produk yang mencapai skor 65, sistem memilih dari produk aktif yang ditandai **`isFallbackGlobal: true`**.
3. **Tingkat 3 (`fallback-all`):** Jika masih kosong dan opsi **`fallbackToAllWhenNoTagMatch: true`** aktif, sistem memutar pilihan dari seluruh produk aktif yang lolos validasi URL/Affiliate ID.
4. **Tingkat 4 (`none` / Fail-Safe):** Jika ketiga pool di atas kosong, fungsi mengembalikan `null` dan **tidak merender apapun**.

Dari pool yang terpilih, `pickFromOrderedCandidates()` memilih 1 item berdasarkan `rotationOrder`:
- **`per-slug` (Disarankan):** Deterministik menggunakan `hashSlug(slug)` (ditambah `:mid` untuk slot tengah) modulo jumlah kandidat. Konsisten untuk SEO dan cache halaman.
- **`sequential`:** Memutar urutan menggunakan indeks di `sessionStorage` browser (`mindlog_shopee_rotator_ptr_v1`), naik +1 setiap kali slot dirender.
- **`random`:** Acak pada tiap siklus render.

### Tahap 5 — Penempatan Otomatis vs Shortcode Manual (`___sh___` & `:::sh{...}:::`)

Di `NoteDetailView.tsx`, sistem mendukung dua mekanisme penempatan yang saling menjaga agar kartu tidak tampil ganda:

- **Jalur Manual (Prioritas Presisi) — Blok `___sh___` atau `:::sh{...}:::`:**
  - Jika artikel mengandung satu atau lebih blok `___sh...___` / `:::sh{...}:::`, kartu dirender **persis di posisi paragraf tempat penulis menyisipkannya** (misal setelah poin penting atau tepat sebelum tabel ringkasan).
  - Memakai kode singkat netral **`sh`** (menyembunyikan nama merek marketplace dari pola ketikan maupun potensi kebocoran teks ke crawler, serta menyiapkan konvensi kode 2 huruf untuk kanal lain di masa depan seperti `___tp___`).
  - Produk dapat ditunjuk menggunakan **nomor urut di Menu 9** (`#1`, `#2`), **kata kunci judul/tag** (`#claude`, `#mouse`), **ID produk** (`shp-...`), atau **kosong** untuk *Auto-Match* tertinggi.
  - Otomatis **mematikan slot `mid` otomatis** (`wantShopeeMid = false`) agar tidak ada dua kartu tengah bertabrakan di satu artikel.
  - Blok manual tetap menghormati saklar utama (`enabled`), status `published`, dan daftar pengecualian (`excludedSlugs`, `excludedTags`, `article-override-hide`), namun dapat tampil meskipun panjang artikel berada di bawah `minPublicWords`.
  - Slot `bottom` (jika `placement` = `'bottom'` atau `'both'`) menerima `excludeItemId` dari produk manual pertama agar bagian bawah memprioritaskan produk yang berbeda.
- **Jalur Otomatis (Jika Tanpa Shortcode Manual):**
  - **`placement: "bottom"`:** Hanya menampilkan 1 kartu di bawah artikel (setelah slot iklan `bottomArticle` dengan margin vertikal `my-8`).
  - **`placement: "mid"`:** Hanya menampilkan 1 banner/kartu di tengah isi artikel. Jika artikel hanya berupa 1 paragraf monolitik yang tidak bisa dibelah, sistem menaruhnya setelah akhir segmen tersebut.
  - **`placement: "both"`:**
    - Slot tengah (`midShopeeTarget`) dicari terlebih dahulu di segmen HTML yang dipecah oleh `splitHtmlForMidArticleInsertions(..., { wantInlineRelated, wantMidAd, wantMidShopee: true })` (mencari titik potong aman yang tidak memutus heading dengan blok di bawahnya), atau di antara segmen `markdown` dan `:::locked`/`:::widget`.
    - Pada mode `both`, slot `mid` dipaksa tampil sebagai `variantOverride="link"` (strip ringkas agar ringan dibaca), sedangkan slot `bottom` tampil sesuai `displayMode` (biasanya `card` bergambar).
    - Slot `bottom` menerima `excludeItemId: mid?.id` agar produk di tengah dan di bawah **tidak kembar** (selama kandidat > 1).
    - Bila sebuah artikel sangat pendek/monolitik tanpa titik potong tengah pada mode `both`, `midShopeeTarget` mengembalikan `null`, `midShopeeItem` tidak dipilih (tidak membuang giliran `sequential`), dan `bottomShopeeItem` tetap tampil normal di akhir artikel.

### Tahap 6 — Pembungkusan URL `an_redir` & Rendering Komponen

Fungsi `buildShopeeAffiliateUrl()` menghasilkan tautan tujuan akhir:

- **URL Shopee Biasa** (misal `https://shopee.co.id/Produk-i.123.456?sp_atk=...&utm_source=...`):
  1. Jika `stripTrackingQueryParams: true`, parameter pelacakan (`sp_atk`, `xptdk`, `uls_trackid`, `smtt`, `utm_*`, `fbclid`, `gclid`, `af_*`, dll.) dihapus.
  2. `sub_id` otomatis dibentuk oleh `buildShopeeSubId()` dengan format `<subIdPrefix><SlugPascalCase><Placement>` (hanya huruf `A-Z/a-z`, maks 128 karakter, sesuai aturan backend pelaporan Shopee). Contoh: `royWikanWebIdPanduanAiBottom`.
  3. Dibungkus menjadi:
     ```text
     https://s.shopee.co.id/an_redir?origin_link=<URL_BERSIH_ENCODED>&affiliate_id=<AFFILIATE_ID>&sub_id=<SUB_ID>
     ```
- **Shortlink Shopee** (`shope.ee/...`, `shp.ee/...`, atau `s.shopee.co.id/...` selain `/an_redir`): dipakai langsung tanpa pembungkusan ulang agar tautan pendek tidak rusak.
- **Tautan `an_redir` lama yang diimpor:** `analyzeShopeeUrl()` mengekstrak `origin_link` di dalamnya lalu membungkus ulang secara bersih dengan `affiliateId` dan `sub_id` milik situs Anda.

Pada `ShopeeAffiliateCard.tsx`:
- Semua tautan menggunakan `target="_blank"` dan `rel="sponsored noopener noreferrer"`.
- Jika `displayMode` adalah `'auto'` atau `'card'`, tetapi `imageUrl` kosong atau gagal dimuat (`onError`), komponen **otomatis beralih ke mode `'link'`** (*Link Callout*) agar tidak pernah menampilkan ikon gambar rusak.

---

## 3. Konfigurasi Shopee yang Penting (`site.shopeeRotator`)

### Tabel Properti Konfigurasi Global

| Properti | Tipe / Opsi | Default | Keterangan Penting |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `false` | **Saklar utama.** Harus `true` agar kartu muncul di artikel (kecuali artikel/tag di-override `'show'`). |
| `affiliateId` | `string` | `""` | ID Affiliate Shopee Anda (alfanumerik/`_`/`-`, maks 48 karakter). Wajib diisi agar URL `shopee.co.id` bisa dibungkus ke `an_redir`. |
| `redirHost` | `s.shopee.co.id` \| `s.shopee.sg` \| `s.shopee.com.my` \| `s.shopee.co.th` \| `s.shopee.vn` \| `s.shopee.ph` | `s.shopee.co.id` | Host Universal Link tujuan pembungkusan `an_redir`. |
| `subIdPrefix` | `string` (huruf `A-Z/a-z` saja) | Dari domain situs (`camelCase`) | Awalan parameter `sub_id` pelacakan Shopee (angka, spasi, `-`, dan `_` otomatis dibersihkan; nilai `"blog"` diganti otomatis ke nama domain). |
| `displayMode` | `'auto'` \| `'card'` \| `'link'` | `'auto'` | `'auto'` merender kartu bergambar jika `imageUrl` valid dan fallback ke link callout jika kosong. `'link'` selalu memakai strip callout. |
| `rotationOrder` | `'per-slug'` \| `'sequential'` \| `'random'` | `'per-slug'` | Metode pemilihan jika ada > 1 kandidat di pool yang menang. |
| `placement` | `'bottom'` \| `'mid'` \| `'both'` | `'bottom'` | Posisi kartu di halaman artikel. Pada `'both'`, posisi `mid` tampil sebagai `link` dan `bottom` tampil sebagai `card`/`auto`. |
| `minPublicWords` | `number` (`1` – `5000`) | `300` | Jumlah kata **publik** minimum (di luar blok `:::locked` dan `:::widget`) agar artikel boleh menampilkan afiliasi. |
| `showTransparencyLabel` | `boolean` | `true` | Menampilkan label pengungkapan afiliasi di atas judul produk demi kepatuhan transparansi & AdSense. |
| `defaultTransparencyLabel` | `string` (maks 40 kar) | `"Tautan Afiliasi"` | Teks label transparansi bawaan jika item tidak memiliki `badge` khusus. |
| `autoMarkEmptyTagAsFallbackGlobal` | `boolean` | `true` | Saat impor massal/tambah baru, item yang kolom `tag_target`-nya kosong otomatis ditandai `isFallbackGlobal: true`. |
| `fallbackToAllWhenNoTagMatch` | `boolean` | `false` | Jika `true`, artikel ≥ `minPublicWords` yang tidak punya kecocokan skor ≥ 65 maupun item `Cadangan Global` tetap memutar seluruh produk aktif di pool. |
| `stripTrackingQueryParams` | `boolean` | `true` | Menghapus parameter sampah (`sp_atk`, `xptdk`, `utm_*`, dll.) sebelum menyimpan dan membungkus URL. |
| `excludedSlugs` | `string[]` (maks 300) | `[]` | Daftar slug artikel terbit yang dikecualikan dari rotasi Shopee. |
| `excludedTags` | `string[]` (maks 150) | `['kebijakan', 'edukasi-anak', 'opini-sensitif']` | Daftar tag global yang otomatis mengecualikan artikel dari rotasi Shopee. |
| `items` | `ShopeeProductItem[]` (maks 300 Mode A / hingga 70 Hot Pool di D1) | `[]` | Pool produk Shopee yang aktif dievaluasi di browser pembaca. Di **Mode B D1**, katalog hingga **2.000 item** disimpan di tabel `shopee_products`, sedangkan `items` berisi maksimal **70 item Hot Pool**. |
| `catalogTotal` *(D1)* | `number` *(baca-saja)* | — | Total seluruh produk yang tersimpan di tabel `shopee_products` D1 (hingga `2.000`). |
| `hotPoolLimit` *(D1)* | `number` *(baca-saja)* | `70` | Batas maksimum item yang dikirim ke browser pembaca melalui Hot Pool (`SHOPEE_HOT_POOL_LIMIT`). |
| `hotPoolUpdatedAt` *(D1)* | `string` *(ISO timestamp)* | — | Waktu terakhir snapshot `shopee_hot_pool` dibangun ulang di Cloudflare D1. |
| `hotPoolPopularCount` / `hotPoolRecentCount` *(D1)* | `number` *(baca-saja)* | `0` | Jumlah artikel terpopuler (maks 50) dan artikel terbaru (maks 20) yang menjadi dasar pemilihan 70 item Hot Pool. |

### Struktur Tiap Item Produk (`ShopeeProductItem`)

| Field | Batas / Format | Keterangan |
| :--- | :--- | :--- |
| `id` | Alfabet/angka/`_`/`-`, maks 48 kar | ID unik item (dibuat otomatis oleh sistem saat impor/tambah). |
| `catalogIndex` | `number` *(opsional, D1)* | Nomor urut asli produk (`1`..`2000`) di tabel `shopee_products` agar rujukan `#1`, `#2`, dst. pada shortcode tetap konsisten di Hot Pool 70. |
| `enabled` | `boolean` | Bisa dimatikan sementara tanpa menghapus item dari pool. |
| `productUrl` | URL Shopee valid, maks 900 kar | Wajib host Shopee resmi (`shopee.co.id`, `.sg`, `.com.my`, `.co.th`, `.vn`, `.ph`, `s.shopee.*`, `shope.ee`, `shp.ee`). |
| `title` | `string`, maks 140 kar | Judul produk; kata intinya dipakai algoritma untuk `bodyScore` dan `floorScore`. |
| `description` | `string`, maks 400 kar | Deskripsi singkat (harga, bukti terjual, manfaat utama; mendukung hasil ekstraksi Bookmarklet hingga 380 kar). |
| `imageUrl` | `http(s)://` atau `/...`, maks 900 kar | URL foto produk. Kosongkan jika ingin selalu tampil ringkas sebagai Link Callout. |
| `targetTags` | `string[]`, maks 25 tag | Kata kunci / tag target yang sangat memengaruhi `tagScore` (maks 55 poin). |
| `ctaLabel` | `string`, maks 80 kar | Teks tombol CTA (bawaan `"Cek Harga di Shopee"`, mendukung kalimat ajakan/urgensi yang lebih persuasif). |
| `badge` | `string`, maks 32 kar (opsional) | Label transparansi khusus per produk (menggantikan `defaultTransparencyLabel` jika diisi). |
| `isFallbackGlobal` | `boolean` | Jika `true`, produk masuk pool Cadangan Global saat tidak ada produk yang mencapai skor ≥ 65. |

### Kontrol Visibilitas Per Tag & Per Artikel

Selain pengaturan di Menu 9, sistem mematuhi kontrol visibilitas berjenjang:
- **Per Artikel (`Editor Tulis → Panel Visibilitas Artikel → Shopee Affiliate`):**
  - `Ikuti Tag / Global` (`inherit`)
  - `Tampilkan` (`show`) — memaksa tampil pada artikel ini (tetap wajib lolos status `published`, ada item aktif, dan `minPublicWords`).
  - `Kecualikan dari rotasi Shopee Affiliate` (`hide`) — menonaktifkan afiliasi khusus artikel ini.
- **Per Tag (`Tampilan & Config → Aturan Visibilitas Fitur per Tag`):**
  - Mengatur status default `Shopee Affiliate` untuk tag tertentu (`show` / `hide` / `inherit`). Jika sebuah artikel punya beberapa tag dan salah satunya diset `hide`, maka `hide` yang berlaku.

### Contoh Konfigurasi di `public/config.js`

```json
"shopeeRotator": {
  "enabled": true,
  "affiliateId": "11331170080",
  "redirHost": "s.shopee.co.id",
  "subIdPrefix": "royWikanWebId",
  "rotationOrder": "per-slug",
  "placement": "both",
  "displayMode": "auto",
  "showTransparencyLabel": true,
  "defaultTransparencyLabel": "Tautan Afiliasi",
  "autoMarkEmptyTagAsFallbackGlobal": true,
  "fallbackToAllWhenNoTagMatch": true,
  "stripTrackingQueryParams": true,
  "minPublicWords": 300,
  "excludedSlugs": [],
  "excludedTags": ["kebijakan", "edukasi-anak", "opini-sensitif"],
  "items": [
    {
      "id": "shp-contoh-1",
      "enabled": true,
      "productUrl": "https://shopee.co.id/Nama-Produk-i.123456.7890123",
      "title": "Buku Panduan AI & ChatGPT untuk Pemula",
      "description": "Kisaran Rp85.000 • Panduan praktis prompt kerja dan produktivitas.",
      "imageUrl": "https://down-id.img.susercontent.com/file/id-contoh.webp",
      "targetTags": ["ai", "chatgpt", "panduan", "produktivitas"],
      "ctaLabel": "Cek Harga di Shopee",
      "badge": "Pilihan Editor",
      "isFallbackGlobal": false
    }
  ]
}
```

---

## 4. Cara Memasukkan Data Link Shopee Affiliate (4 Metode)

### Metode 1 — Bookmarklet 1-Klik & Ekstraktor Halaman Shopee

Cara tercepat mengumpulkan puluhan produk langsung dari browser Anda dalam format **7 kolom pipa (`|`)** yang sudah bersih dari parameter tracking:

1. Buka **Menu 9 → Tab `Shopee Affiliate Rotator` → Bagian `Generator Bookmarklet 1-Klik Shopee`**.
2. *(Opsional)* Isi preset bawaan:
   - **`Preset tag_target`**: tag default untuk semua produk yang diambil (misal: `ai, buku, produktivitas`).
   - **`Preset teks_cta`**: misal `Cek Harga di Shopee`.
   - **`Preset label_badge`**: kosongkan untuk ikut global.
   - Centang **"Otomatis pecah judul produk Shopee menjadi keywords koma di kolom `tag_target`"** agar judul produk otomatis menghasilkan hingga 8 keyword bersih (bebas kata promo) untuk pencocokan skor ≥ 65%.
3. **Pasang sekali saja** dengan salah satu dari 3 cara:
   - **Cara Cepat (Drag & Drop):** Tampilkan Bookmark Bar (`Ctrl+Shift+B` / `Cmd+Shift+B`), lalu seret tombol oranye **`+ Ambil Shopee (7 Kolom)`** ke Bookmark Bar. *(Jangan diklik di halaman Editor Room).*
   - **Cara Manual:** Klik **`Salin Kode Bookmarklet`**, tekan `Ctrl+D` pada halaman sembarang → **Edit/Lainnya** → tempel kode di kolom **URL** → Simpan.
   - **Alternatif DevTools (jika diblokir CSP):** Klik **`Salin Skrip Console (Alternatif F12)`**, buka halaman Shopee, tekan `F12` → tab **Console**, tempel skrip dan tekan `Enter`.
4. **Jalankan di tab Shopee (`shopee.co.id` atau `affiliate.shopee.co.id`):**
   - **Mode 1 Produk:** Buka halaman detail 1 produk (scroll sampai bagian **Deskripsi Produk** terlihat) lalu klik bookmark. Panel mini muncul di kanan bawah, otomatis **melewati tabel Spesifikasi Produk**, mengambil **harga (`Rp...`)**, **jumlah terjual**, serta kalimat **Deskripsi Produk** yang rapi (dipotong pada batas kalimat/kata hingga 380 karakter) ke dalam 1 baris format 7 kolom di clipboard.
   - **Mode Massal 1 Halaman:** Buka halaman pencarian/toko/affiliate, **scroll ke bawah dulu** agar kartu produk & gambar *lazy-load* termuat di DOM, lalu klik bookmark untuk mengambil **hingga 60 produk sekaligus**.
   - **Mode Antrean Banyak Tab:** Pada tiap tab produk yang Anda buka manual, klik **`+ Antrean & Salin Semua`** di panel mini untuk menggabungkan produk lintas tab (disimpan di `localStorage` tab Shopee pada kunci `mindlog_shopee_pipe_queue_v1` tanpa duplikasi URL).
5. Kembali ke **Editor Room → kotak Import Format Pipa (`|`)**, tekan **`Ctrl+V`**, lalu klik **`Tambahkan ke Daftar Produk`** atau **`Ganti Semua Daftar`**.

---

### Metode 2 — Import / Paste Massal (Format Pipa `|`, Tab/Excel, atau CSV)

Di bagian **Import / Paste Massal Format Pipa (`|`) — Pusat Data Produk Shopee**, Anda dapat menempel banyak baris sekaligus. Sistem `parseShopeeBulkInput()` mendeteksi pemisah **pipa (`|`)**, **Tab (`\t` — langsung copy-paste dari Google Sheets / Excel)**, maupun **CSV (koma berkutip)**.

#### Urutan Kolom (7 Kolom Utama + Kolom ke-8 Opsional)

```text
url_shopee | judul | deskripsi_singkat | url_gambar | tag_target | teks_cta | label_badge | is_fallback_global
```

| Kolom | Sifat | Keterangan & Validasi |
| :--- | :--- | :--- |
| 1. `url_shopee` | **Wajib** | Harus domain Shopee resmi (`shopee.co.id`, `s.shopee.co.id`, `shope.ee`, `shp.ee`, atau domain regional resmi). Baris header (misal dimulai dengan `url_shopee`) atau baris komentar (`#` / `//`) otomatis dilewati. |
| 2. `judul` | **Wajib** | Judul produk (maks 140 karakter). |
| 3. `deskripsi_singkat` | Opsional | Ringkasan manfaat / harga / social proof (maks 400 karakter). |
| 4. `url_gambar` | Opsional | URL gambar `https://...`. Jika dikosongkan atau tidak valid, produk otomatis tampil sebagai **Link / Callout Ringan** tanpa merusak `<img>`. |
| 5. `tag_target` | Opsional | Kata kunci dipisah koma (maks 25 tag). Jika kosong dan opsi auto-mark aktif, item otomatis menjadi **Cadangan Global**. |
| 6. `teks_cta` | Opsional | Label tombol CTA (maks 80 karakter). Kosong = default `"Cek Harga di Shopee"`. |
| 7. `label_badge` | Opsional | Label transparansi khusus produk. Kosong = ikut `defaultTransparencyLabel` global. |
| 8. `is_fallback_global` | Opsional | Isi `fallback`, `global`, `true`, `1`, atau `ya` untuk menandai item secara eksplisit sebagai **Cadangan Global**. |

#### Contoh Input Valid

```text
https://shopee.co.id/Mouse-Wireless-Ergonomis-Silent-Click-i.123456.7890123 | Mouse Wireless Silent Ergonomis | Nyaman dipakai kerja seharian tanpa bunyi klik berisik, baterai awet 3 bulan. | https://down-id.img.susercontent.com/file/id-sample.webp | produktivitas, laptop, kerja | Cek Harga di Shopee | Pilihan Editor
https://shopee.co.id/Stand-Laptop-Aluminium-Lipat-Portable-i.223344.5566778 | Stand Laptop Aluminium Lipat | Jaga postur leher saat mengetik dan bantu sirkulasi udara laptop tetap dingin. |  | laptop, meja-kerja |  | 
https://s.shopee.co.id/contohShortlink | Buku Catatan Grid A5 Hardcover | Kertas tebal 100gsm anti tembus tinta untuk catatan belajar dan sketsa proyek. |  |  | Lihat Produk |  | fallback
```

#### Export & Backup Pool ke Format Pipa (`|`)
- Klik tombol **`Salin Daftar Format (|)`** di pojok kanan atas kotak import untuk mengekspor seluruh produk kembali ke format teks pipa (`|`) (di Mode B D1, tombol ini otomatis menarik seluruh katalog hingga 2.000 item via `?export=all` untuk diedit massal di teks editor / spreadsheet lalu di-impor ulang dengan **`Ganti Semua Daftar`**).

---

### Metode 3 — Tambah & Edit Satuan di Pusat Data Produk

Cocok untuk menambah 1–2 produk atau menyunting item yang sudah masuk:

1. Buka bagian **Pusat Data Produk Shopee** (`N/300` di Mode A, atau `N/2000` + indikator **Hot Pool (M/70)** di Mode B D1). Daftar produk dilengkapi **paginasi 25 item per halaman** (`Sebelumnya` / `Berikutnya`) agar UI tetap ringan meski menampung ribuan produk.
2. Klik **`Tambah Satuan`** untuk membuat baris baru, atau gunakan kotak pencarian **`Cari judul, URL, atau tag...`** (pada Mode D1, pencarian otomatis melakukan kueri langsung ke tabel `shopee_products` dengan jeda *debounce* 240 ms).
3. Periksa lencana status URL otomatis di setiap kartu item:
   - Hijau **`Auto an_redir`**: URL produk resmi siap dibungkus dengan `affiliateId` dan `sub_id`.
   - Kuning **`Shortlink`**: tautan pendek (`shope.ee` / `s.shopee.*`), langsung dipakai apa adanya.
   - Merah **`Domain Non-Shopee`**: domain tidak diizinkan oleh validasi sistem.
4. Atur checkbox aktif per item, checkbox **`Cadangan Global`**, serta tombol **`Pratinjau`** untuk langsung menguji hasil kartu & URL `an_redir` pada kotak **Pratinjau Langsung** di atasnya. *(Pada Mode D1, perubahan per item dikirim langsung lewat `PATCH /api/shopee/products/:id` dan Anda dapat menekan **`Perbarui Hot Pool (M/70)`** bila ingin langsung meregenerasi snapshot 70 item teratas).*

---

### Metode 4 — Edit JSON Langsung di `public/config.js`

Jika Anda mengelola konfigurasi lewat repositori Git atau melakukan deployment statis permanen:

1. Setelah mengatur seluruh produk dan opsi di **Editor Room** (`Mode D1` maupun `GitHub`), klik menu **Simpan / Salin ke `public/config.js`** (atau salin objek `site.shopeeRotator` yang sudah terbentuk).
2. Pastikan nilai `"enabled": true`, `"affiliateId"`, dan array `"items"` sudah diperbarui di `public/config.js`, lalu deploy ulang frontend (`npm run build` / Cloudflare Pages / GitHub Pages).

> **Penting untuk Pengguna Mode Cloudflare D1 (`storageMode: "d1"`):**  
> Pengaturan global di Menu 9 otomatis tersinkron ke tabel `site_config` via `POST /api/config` (dengan `items: []` bila katalog D1 sudah terisi agar payload selalu jauh di bawah batas `256 KB`), sedangkan daftar produk hingga **2.000 item** disimpan di tabel **`shopee_products`** melalui `/api/shopee/products`. Pastikan Anda juga telah menjalankan `schema.sql` terbaru dan men-deploy ulang `worker.js` di Cloudflare agar seluruh endpoint `/api/shopee/*` aktif.

---

## 5. Penempatan Presisi (`___sh___` & `:::sh{...}:::`) + Angle Shifting

Selain penempatan otomatis (`mid` dan `bottom`), Anda dapat menyisipkan kartu Shopee di **titik emas artikel** (misalnya tepat setelah poin pembahasan utama atau sebelum tabel ringkasan) sekaligus menyesuaikan sudut pandang copywriting per artikel tanpa mengubah data master di Menu 9.

### Cara Termudah: Ketik Manual `___sh___` (Ringkas, Netral & Ramah Segala Usia)

Menggunakan kode **`sh`** agar:
1. **Mudah diketik** siapa pun (penulis usia 13 hingga 60 tahun) tanpa menghafal kurung kurawal atau tanda kutip.
2. **Tidak menonjolkan nama platform** di teks mentah artikel maupun snippet Googlebot (sekaligus disaring di `functions/[[path]].js` dan `scripts/generate-seo.mjs`) serta siap berdampingan dengan kode kanal lain di masa depan (seperti `___tp___`).

| Ketikan Manual di Editor | Hasil di Artikel |
| :--- | :--- |
| `___sh___` | Memilih otomatis produk dengan skor tertinggi (*Auto-Match*) untuk artikel ini. |
| `___sh #1___` | Menampilkan produk urutan **#1** dari daftar **Menu 9** (bisa juga `#2`, `#3`, dst.). |
| `___sh #claude___` | Mencari produk aktif pertama yang judul atau tag-nya mengandung kata `claude`. |
| `___sh: Ingin mulai belajar AI di rumah selama liburan?___` | Memilih produk otomatis disertai kalimat pengantar (*hook*) kontekstual. |
| `___sh #1 \| Ingin mulai belajar AI di rumah? \| Bekal Liburan — Cek Promo___` | Memilih produk `#1` lengkap dengan *hook* pengantar dan teks tombol CTA khusus dalam 1 baris. |

Untuk menimpa lebih banyak kolom secara rapi tanpa sintaks rumit, gunakan format **multi-baris**:

```markdown
___sh #1
hook: Ingin mulai melatih literasi AI di rumah bersama anak selama liburan sekolah?
desc: Panduan langkah demi langkah non-teknis (Rp24.950 · 5.010 terjual).
cta: Bekal Belajar di Rumah — Cek Sekarang
badge: Rekomendasi Topik
gaya: card
___
```

> **Aman dari Bentrok Markdown, Copy-Paste HP & Googlebot:**
> - **Toleransi Format:** Parser otomatis menormalisasi huruf besar/kecil (`___SH___`, `:::SH{...}:::`), spasi berlebih, serta tanda kutip melengkung/simbol dari keyboard HP atau WhatsApp (`“ ” ‘ ’ ｜ ：`).
> - **Anti-Gagal (Graceful Fallback):** Jika penulis lupa mengetik penutup `___` atau `:::` sebelum paragraf kosong, heading baru, atau akhir artikel, blok tetap ditutup dan diproses aman tanpa pernah membocorkan kode mentah ke pembaca maupun Googlebot. Jika `#id` produk tidak ditemukan di Menu 9, sistem otomatis memilih kandidat terbaik (*Auto-Match*) agar kartu tetap rapi.
> - **Pembatas Tetap Aman:** Garis pemisah biasa (`___` saja di satu baris) tetap dirender sebagai garis horizontal `<hr>`, teks cetak tebal (`__teks__`) tidak terganggu, contoh di dalam blok kode (```` ``` ````) tidak ikut dieksekusi, dan seluruh blok `___sh___` / `:::sh{...}:::` dibuang sebelum pembangkitan snippet Edge SSR maupun `sitemap.xml`.

### Lewat Tombol Toolbar, Dropdown Bagian & Asisten Angle Shifting 1-Klik

Cara termudah tanpa menghafal sintaks apa pun:

1. Di **Editor Tulis (`NoteEditor`)**, klik tombol oranye **`Shopee Affiliate`** di toolbar (atau blok 1 kalimat pengantar terlebih dahulu bila ingin menjadikannya *hook*).
2. **Pilih Titik Sisip dari Dropdown (Tanpa Mencari Manual):** Di bagian paling atas modal, pilih posisi penyisipan dari daftar heading yang terdeteksi otomatis oleh `extractMarkdownInsertionTargets()` (misal **`Setelah bagian: "5. Meta-Learning dan Literasi AI"`**, **`Sebelum: "Ringkasan Praktis"`**, atau **`Di posisi kursor saat ini`**).
3. Pilih produk target dari pool (ditampilkan beserta nomor `#1`, `#2`, dst.) atau **`Auto-Match`**.
4. Gunakan **Asisten Angle Shifting 1-Klik** (`src/lib/shopeeAngleHelper.ts`):
   - **4 Preset Instan:** *Pendampingan & Belajar / Jembatan Topik*, *Liburan & Bekal Tahun Baru*, *Ramah Pemula (Non-Teknis)*, serta *Social Proof & Hemat* (otomatis menjaga sinyal harga `Rp...` dan jumlah `terjual` tetap tampil jelas).
   - **Salin Prompt AI Custom:** Menyusun prompt lengkap berisi judul, tag, ringkasan artikel, dan metadata produk untuk ditempel ke ChatGPT/Gemini/Claude (fitur yang sama juga tersedia di simulator Menu 9).
5. **Isi Form Biasa + Default Cerdas:** Ketik *hook* dan *CTA* di kolom input biasa—sistem merakit shortcode di balik layar. Jika kolom *Hook* atau *CTA* dibiarkan kosong, opsi **Default Cerdas** otomatis memakai pengantar kontekstual topik dan CTA bawaan produk agar kartu tidak tampil pincang.
6. Atur format shortcode ke **Mudah (`___sh___`)** (default) atau **Lanjutan (`:::sh{...}:::`)**, cek pratinjau kartu langsung di dalam modal, lalu klik **Sisipkan Blok Afiliasi**:

```markdown
:::sh{id="shp-contoh-1" mode="card" hook="Ingin mulai melatih literasi AI di rumah bersama anak selama liburan sekolah?" desc="Panduan langkah demi langkah non-teknis (Rp24.950 · 5.010 terjual)." cta="Bekal Belajar di Rumah — Cek Sekarang" badge="Rekomendasi Topik"}:::
```

- **Indikator Visual di Tab Tulis:** Begitu blok `___sh___` / `:::sh{...}:::` ada di editor, panel konfirmasi hijau-oranye muncul tepat di atas footer tab **Tulis** (`N Blok Afiliasi Terbaca Valid`) menampilkan produk yang tersambung, ringkasan *hook*/CTA tiap blok, status fallback bila ID tidak ditemukan, serta tombol pintas **`Lihat Kartu di Pratinjau`**.
- Parameter yang didukung: `id`/`produk` (`#1`, `#kata-kunci`, ID produk, atau kosong/`auto`), `mode`/`gaya` (`auto` | `card` | `link`), `hook`/`pengantar` (maks 260 kar), `title`/`judul` (maks 140 kar), `desc`/`deskripsi` (maks 400 kar), `cta`/`tombol` (maks 80 kar), dan `badge`/`label` (maks 32 kar).
- Baik `___sh___` maupun `:::sh{...}:::` otomatis diabaikan oleh penghitung kata publik, ringkasan meta (`excerpt`), Edge SSR snippet, dan Daftar Isi (`TOC`). *(Parser tetap mendukung `:::shopee{...}:::` lama secara senyap demi kompatibilitas arsip lama.)*

---

## 6. Tips & Troubleshooting Jika Tidak Muncul di Halaman Artikel

Jika kartu atau link Shopee Affiliate belum muncul di artikel publik, periksa urutan berikut dari yang paling sering terjadi:

### 1. Saklar Utama Masih `false` atau Belum Tersinkron ke D1 / `public/config.js`
- **Gejala:** Di simulator Menu 9 muncul status *`⚠ Konten Lolos, Saklar Utama Belum Aktif`* (`reason: 'disabled'`).
- **Solusi:** Centang **"Aktifkan Rotasi Shopee Affiliate Cerdas"** di bagian paling atas Menu 9. Jika memakai Cloudflare D1, pastikan sesi admin masih aktif sehingga sinkronisasi `POST /api/config` berhasil; lalu perbarui juga `public/config.js` agar `"enabled": true` ikut permanen sebagai fallback.

### 2. `Shopee Affiliate ID` Kosong (Sementara Semua Link Berupa URL `shopee.co.id`)
- **Gejala:** Status gerbang menunjukkan `missing-affiliate-id`.
- **Solusi:** Isi kolom **Shopee Affiliate ID** (angka ID akun affiliate Anda). Tanpa ID ini, URL produk `shopee.co.id` biasa ditolak oleh gerbang agar klik pengunjung tidak hilang tanpa pelacakan komisi (kecuali jika produk memakai shortlink `shope.ee` / `s.shopee.co.id`).

### 3. Jumlah Kata Publik Artikel Kurang dari `minPublicWords` (Bawaan `300` Kata)
- **Gejala:** Status menunjukkan `below-min-words`. Sering terjadi pada artikel yang sebenarnya panjang, **tetapi sebagian besar isinya berada di dalam blok `:::locked:::` atau `:::widget:::`**, atau hanya berisi daftar tautan/gambar/kode.
- **Catatan Penting:** Penghitung kata afiliasi **hanya menghitung teks Markdown publik**. Blok `:::locked:::`, `:::widget:::`, code block, URL gambar, dan sintaks Markdown tidak dihitung.
- **Solusi:** Tambah paragraf penjelasan publik sebelum/sesudah blok terkunci, atau turunkan **Threshold Minimal Kata Artikel** (tersedia preset cepat `50`, `100`, `150`, `300`) di Menu 9.

### 4. Artikel Masih `Draft` atau Terkena Pengecualian (`Opt-Out`)
- **Periksa 4 tempat pengecualian:**
  1. Status catatan di editor harus **Published** (`status === 'published'`).
  2. Menu 9 → bagian **Kecualikan Artikel Terbit Tertentu**: pastikan artikel tidak dicentang (`excludedSlugs`).
  3. Menu 9 → **Tag Pengecualian Global (`excludedTags`)**: secara default berisi `kebijakan`, `edukasi-anak`, `opini-sensitif`. Jika artikel memakai salah satu tag ini, widget otomatis disembunyikan (kecuali Anda sengaja mengosongkannya atau menimpa visibilitas per artikel menjadi `Tampilkan`).
  4. **Editor Tulis → Visibilitas Artikel (`Shopee Affiliate`)** dan **Tampilan & Config → Aturan Visibilitas Fitur per Tag (`tagVisibilityRules`)**: pastikan tidak diset ke `Kecualikan` / `Sembunyikan`. Ingat, jika sebuah artikel memiliki 2 tag dan salah satunya diset `hide`, maka `hide` tetap menang.

### 5. Skor Matching < 65 dan Tidak Ada Fallback Aktif (`mode: 'none'`)
- **Gejala:** Artikel lolos 8 gerbang kata, tetapi di **Uji Skor Matching pada Artikel Terbit** tertulis: *`Belum ada item mencapai ≥ 65 poin dan belum ada Cadangan Global (Fail-safe: tidak tampil)`*.
- **Penyebab:** Topik produk di pool (misal aksesoris laptop) tidak relevan dengan topik artikel (misal parenting), seluruh produk memiliki `isFallbackGlobal: false`, dan opsi `fallbackToAllWhenNoTagMatch` masih nonaktif.
- **Solusi (pilih sesuai strategi Anda):**
  - **Cara Paling Relevan:** Tambahkan 2–5 kata kunci inti yang benar-benar dibahas di dalam teks/tag artikel ke kolom **`Tag Target`** produk (atau aktifkan pemecah keyword otomatis saat memakai Bookmarklet).
  - **Cara Aman Terkontrol:** Centang **`Cadangan Global`** (`isFallbackGlobal`) pada 2–3 produk umum yang cocok untuk pembaca blog Anda.
  - **Cara Merata ke Semua Artikel:** Centang opsi **"Semua artikel ≥ X kata boleh pasang widget (rotasi semua produk aktif jika skor < 65)"** (`fallbackToAllWhenNoTagMatch: true`).

### 6. Hanya Slot Tengah yang Hilang pada Mode `placement: "both"`
- **Gejala:** Kartu muncul di bagian bawah artikel (`bottom`), tetapi link callout di tengah artikel (`mid`) tidak muncul.
- **Penyebab:** Pada mode `both`, slot tengah sengaja hanya disisipkan jika artikel memiliki titik potong tengah yang aman (minimal 2 paragraf/blok HTML terpisah yang tidak memutus heading, atau minimal 2 segmen seperti Markdown + `:::locked`/`:::widget`), supaya kotak `mid` dan `bottom` tidak menumpuk berdempetan pada artikel 1 paragraf monolitik.
- **Solusi:** Pecah isi artikel panjang menjadi beberapa paragraf (`Enter` ganda) atau subheading `##` agar pemecah HTML memiliki blok paragraf yang cukup untuk menyisipkan slot tengah secara natural.

### 7. Produk Tampil Sebagai Strip Teks (Link Callout) Alih-Alih Kartu Gambar
- **Gejala:** Format sudah diset `Otomatis` atau `Kartu Gambar`, tetapi di artikel hanya muncul strip callout tanpa gambar.
- **Penyebab:** Kolom `url_gambar` kosong, tidak memakai protokol `http(s)://` / `/`, **atau** server CDN gambar gagal dimuat/diblokir di browser pembaca sehingga handler `onError` pada `<img>` sengaja menurunkan tampilan ke mode `link` agar layout tidak rusak oleh ikon gambar pecah.
- **Solusi:** Pastikan `url_gambar` diisi URL gambar langsung (misal `https://down-id.img.susercontent.com/file/...`) yang dapat diakses publik dan diuji terlebih dahulu di kotak **Pratinjau Langsung** Menu 9.

### 8. Perubahan Config Ditolak Worker (Payload Melebihi 256 KB) atau Batas Pool Terlampaui
- **Gejala:** Sinkronisasi `POST /api/config` gagal dengan error batas `256 KB`, atau Anda ingin menampung lebih dari 300 item produk.
- **Penyebab:**
  1. Pada **Mode A (`public/config.js` / GitHub)**, batas pool sengaja dijaga maksimal **300 item** agar berkas statis tidak membengkakkan waktu muat halaman.
  2. Pada **Mode B (Cloudflare D1)** mulai `v1.9.4`, katalog produk (hingga **2.000 item**) sudah dipisahkan ke tabel **`shopee_products`** dan `POST /api/config` hanya menyimpan pengaturan tanpa menyertakan `items` (`items: []`). Error `256 KB` pada Mode D1 hanya terjadi jika `worker.js` atau `schema.sql` di Cloudflare belum diperbarui ke versi terbaru, atau jika 10 slot `bannerRotator` berisi HTML sangat panjang.
- **Solusi:** Deploy ulang `worker.js` versi terbaru ke Cloudflare Worker (tabel `shopee_products` beserta indeks `idx_shopee_enabled_order` & `idx_shopee_sort_order` otomatis di-bootstrap saat `/api/health`, `/api/config`, atau saat membuka Menu 9, atau bisa dipicu via `POST /api/shopee/bootstrap` / menjalankan `schema.sql` di Console D1); setelah itu Anda dapat mengimpor hingga **2.000 produk** lewat endpoint `POST /api/shopee/products` (batas kirim 1 MB per batch) sementara pengunjung publik tetap menerima **Hot Pool 70 item** yang ringan. Untuk Mode A, jaga maksimal 300 item pilihan dengan deskripsi ringkas.

### 9. Cara Cepat Diagnosis Menggunakan Alat Audit Bawaan Menu 9
Sebelum mengecek ke halaman publik satu per satu, gunakan 2 alat bawaan di **Menu 9 → Bagian 2**:
1. **Uji Skor Matching pada Artikel Terbit:** Pilih judul artikel dari dropdown untuk langsung melihat **Status Gerbang**, jumlah kata publik aktual, mode yang terpilih (`Matched Pool ≥ 65` / `Cadangan Global` / `Semua Produk` / `None`), serta rincian skor `Tag` vs `Body` dan kata yang cocok.
2. **Audit Skor Tiap Artikel:** Gunakan filter **`≥ X Kata`** vs **`Semua Terbit`** untuk memindai seluruh artikel terbit sekaligus—mengurutkan dari skor tertinggi dan menandai artikel mana yang masih di bawah batas kata atau terkena pengecualian.
