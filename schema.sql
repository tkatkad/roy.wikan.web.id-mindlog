-- ============================================================================
-- Mind Log — Skema Database Cloudflare D1 (SQLite)
-- Digunakan pada Mode B (Opsional Cloudflare D1 + Worker).
-- Jalankan perintah:
--   npx wrangler d1 execute mindlog-db --remote --file=./schema.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  content_md TEXT NOT NULL,
  tags_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft', 'published')),
  has_locked_blocks INTEGER NOT NULL DEFAULT 0,
  locked_count INTEGER NOT NULL DEFAULT 0,
  cover_image TEXT,
  cover_display_mode TEXT NOT NULL DEFAULT 'poster',
  visibility_json TEXT NOT NULL DEFAULT '{}',
  author TEXT NOT NULL DEFAULT 'Developer Owner',
  reading_time_min INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_slug ON notes(slug);
CREATE INDEX IF NOT EXISTS idx_notes_status_updated ON notes(status, updated_at DESC);

CREATE TABLE IF NOT EXISTS images (
  id TEXT PRIMARY KEY,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  base64_data TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS page_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL,
  viewer_type TEXT NOT NULL CHECK (viewer_type IN ('human', 'bot')),
  bot_name TEXT,
  user_agent TEXT,
  country TEXT,
  referer TEXT,
  viewed_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_views_slug ON page_views(slug);
CREATE INDEX IF NOT EXISTS idx_views_type_bot ON page_views(viewer_type, bot_name);
CREATE INDEX IF NOT EXISTS idx_views_time ON page_views(viewed_at DESC);

-- Gudang arsip harian statistik (>30 hari) agar kuota & rows read D1 tetap ringan
CREATE TABLE IF NOT EXISTS page_views_daily_archive (
  day_date TEXT NOT NULL,
  slug TEXT NOT NULL,
  viewer_type TEXT NOT NULL CHECK (viewer_type IN ('human', 'bot')),
  bot_name TEXT NOT NULL DEFAULT '',
  sample_user_agent TEXT NOT NULL DEFAULT '',
  hit_count INTEGER NOT NULL DEFAULT 0,
  last_seen_at TEXT NOT NULL,
  archived_at TEXT NOT NULL,
  PRIMARY KEY (day_date, slug, viewer_type, bot_name)
);

CREATE INDEX IF NOT EXISTS idx_archive_day ON page_views_daily_archive(day_date DESC);
CREATE INDEX IF NOT EXISTS idx_archive_slug ON page_views_daily_archive(slug, day_date DESC);

-- Tabel pembatasan laju autentikasi (anti brute-force Editor Room)
CREATE TABLE IF NOT EXISTS auth_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  failures INTEGER NOT NULL DEFAULT 0,
  window_start TEXT NOT NULL,
  locked_until TEXT
);

-- Tabel konfigurasi tampilan & identitas situs (disinkronkan otomatis dari Editor Room)
CREATE TABLE IF NOT EXISTS site_config (
  id TEXT PRIMARY KEY,
  config_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Tabel komentar pembaca & moderasi (disaring SEO Value Gate sebelum disimpan)
CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  article_slug TEXT NOT NULL,
  parent_id TEXT DEFAULT NULL,
  author_name TEXT NOT NULL,
  author_role TEXT NOT NULL DEFAULT 'guest' CHECK (author_role IN ('guest', 'admin')),
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'spam')),
  is_pinned INTEGER NOT NULL DEFAULT 0,
  flag_reason TEXT DEFAULT NULL,
  ip_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comments_public
  ON comments(article_slug, status, is_pinned DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_status_time
  ON comments(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_ip_time
  ON comments(ip_hash, created_at DESC);

-- Katalog produk Shopee Affiliate berskala besar (terpisah dari site_config 256 KB;
-- Hot Pool 70 item paling relevan dengan 50 artikel terpopuler + 20 artikel terbaru di-cache ke site_config)
CREATE TABLE IF NOT EXISTS shopee_products (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  product_url TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  target_tags_json TEXT NOT NULL DEFAULT '[]',
  cta_label TEXT NOT NULL DEFAULT 'Cek Harga di Shopee',
  badge TEXT NOT NULL DEFAULT '',
  is_fallback_global INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_shopee_enabled_order
  ON shopee_products(enabled, sort_order ASC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_shopee_sort_order
  ON shopee_products(sort_order ASC, created_at ASC);
