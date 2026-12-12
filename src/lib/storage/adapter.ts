import type {
  AdminArticleComment,
  ArticleComment,
  CommentStatus,
  CommentsListResponse,
  CompressedImageResult,
  DevLogConfig,
  Note,
  VaultStats,
} from '../../types/note';
import {
  exportConfigJsContent,
  isDevPreviewEnvironment,
  markRemoteConfigSynced,
  normalizeWorkerBaseUrl,
} from '../config';
import { isEnglishLang } from '../i18n';
import {
  countLockedBlocks,
  parseMarkdownWithFrontmatter,
  serializeNoteToMarkdown,
} from '../markdown';
import { createInitialSeedNotes } from '../seedNotes';
import { generateRobotsTxt, generateSitemapXml } from '../seo';

const LOCAL_NOTES_KEY = 'mindlog_local_notes_v2';
const LOCAL_IMAGES_KEY = 'devlog_local_images_v1';
const LOCAL_STATS_KEY = 'devlog_local_stats_v1';
const PUBLIC_NOTES_CACHE_KEY = 'devlog_public_notes_cache_v1';

declare global {
  interface Window {
    __DEVLOG_INITIAL_NOTES__?: unknown;
  }
}

function buildPublicNotesCacheScope(config: DevLogConfig): string {
  if (config.storageMode === 'd1' && config.d1.workerUrl.trim()) {
    return `d1:${config.d1.workerUrl.trim().replace(/\/+$/, '')}`;
  }
  if (config.storageMode === 'github' && config.github.owner.trim() && config.github.repo.trim()) {
    return `github:${config.github.owner.trim()}/${config.github.repo.trim()}`;
  }
  return 'local';
}

function coercePreloadedNote(raw: unknown): Note | null {
  if (!raw || typeof raw !== 'object') return null;
  const item = raw as Partial<Note>;
  const slug = typeof item.slug === 'string' ? item.slug.trim() : '';
  const title = typeof item.title === 'string' ? item.title.trim() : '';
  if (!slug || !title) return null;

  const contentMd = typeof item.contentMd === 'string' ? item.contentMd : '';
  const detectedLocked = countLockedBlocks(contentMd);
  const lockedCount = Math.max(
    detectedLocked,
    Number.isFinite(Number(item.lockedCount)) ? Math.max(0, Math.floor(Number(item.lockedCount))) : 0
  );
  const nowIso = new Date().toISOString();

  return {
    id: typeof item.id === 'string' && item.id ? item.id : slug,
    slug,
    title,
    summary: typeof item.summary === 'string' ? item.summary : '',
    contentMd,
    tags: Array.isArray(item.tags)
      ? item.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
      : [],
    status: item.status === 'draft' ? 'draft' : 'published',
    hasLockedBlocks: Boolean(item.hasLockedBlocks) || lockedCount > 0,
    lockedCount,
    coverImage: typeof item.coverImage === 'string' ? item.coverImage : undefined,
    coverDisplayMode:
      item.coverDisplayMode === 'card-og-only' || item.coverDisplayMode === 'poster'
        ? item.coverDisplayMode
        : undefined,
    coverSource:
      item.coverSource === 'generated' ||
      item.coverSource === 'manual' ||
      item.coverSource === 'inline'
        ? item.coverSource
        : undefined,
    author: typeof item.author === 'string' && item.author ? item.author : 'Developer Owner',
    readingTimeMin:
      Number.isFinite(Number(item.readingTimeMin)) && Number(item.readingTimeMin) >= 1
        ? Math.floor(Number(item.readingTimeMin))
        : 1,
    createdAt: typeof item.createdAt === 'string' && item.createdAt ? item.createdAt : nowIso,
    updatedAt: typeof item.updatedAt === 'string' && item.updatedAt ? item.updatedAt : nowIso,
  };
}

export function readInitialPreloadedNotes(): Note[] {
  if (typeof window === 'undefined') return [];
  try {
    const rawList = window.__DEVLOG_INITIAL_NOTES__;
    if (!Array.isArray(rawList) || rawList.length === 0) return [];
    return rawList
      .map(coercePreloadedNote)
      .filter((n): n is Note => Boolean(n && n.status === 'published'))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } catch {
    return [];
  }
}

export function readCachedPublicNotes(config: DevLogConfig): Note[] {
  if (typeof window === 'undefined') return [];
  const scope = buildPublicNotesCacheScope(config);
  try {
    const raw = window.localStorage.getItem(PUBLIC_NOTES_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { scope?: string; notes?: unknown };
      if (parsed && parsed.scope === scope && Array.isArray(parsed.notes)) {
        const list = parsed.notes
          .map(coercePreloadedNote)
          .filter((n): n is Note => Boolean(n && n.status === 'published'))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        if (list.length > 0) return list;
      }
    }
    if (scope === 'local') {
      const localRaw = window.localStorage.getItem(LOCAL_NOTES_KEY);
      if (localRaw) {
        const parsedLocal = JSON.parse(localRaw) as unknown;
        if (Array.isArray(parsedLocal)) {
          return parsedLocal
            .map(coercePreloadedNote)
            .filter((n): n is Note => Boolean(n && n.status === 'published'))
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
      }
    }
  } catch {
    // ignore storage read errors
  }
  return [];
}

export function writeCachedPublicNotes(config: DevLogConfig, notes: Note[]): void {
  if (typeof window === 'undefined') return;
  const scope = buildPublicNotesCacheScope(config);
  const published = notes
    .filter((n) => n.status === 'published')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 40);

  try {
    window.localStorage.setItem(
      PUBLIC_NOTES_CACHE_KEY,
      JSON.stringify({
        scope,
        updatedAt: new Date().toISOString(),
        notes: published,
      })
    );
  } catch {
    // Fallback jika kuota localStorage penuh: simpan versi ringan tanpa body panjang
    try {
      const compact = published.map((n) => ({
        ...n,
        contentMd: '',
      }));
      window.localStorage.setItem(
        PUBLIC_NOTES_CACHE_KEY,
        JSON.stringify({
          scope,
          updatedAt: new Date().toISOString(),
          notes: compact,
        })
      );
    } catch {
      // ignore
    }
  }
}

// Helper Base64 UTF-8 aman untuk GitHub Contents API
function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function base64ToUtf8(b64: string): string {
  const clean = b64.replace(/\s/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function normalizeNote(note: Note): Note {
  const lockedCount = countLockedBlocks(note.contentMd);
  return {
    ...note,
    hasLockedBlocks: lockedCount > 0,
    lockedCount,
  };
}

function detectBotFromUa(ua: string): { isBot: boolean; botName: string | null } {
  const lower = ua.toLowerCase();
  const bots: Array<[RegExp, string]> = [
    [/googlebot|adsbot-google|apis-google/, 'Googlebot'],
    [/bingbot|msnbot/, 'Bingbot'],
    [/yandexbot/, 'YandexBot'],
    [/duckduckbot/, 'DuckDuckBot'],
    [/baiduspider/, 'Baiduspider'],
    [/gptbot|chatgpt-user|oai-searchbot/, 'GPTBot'],
    [/claudebot|anthropic/, 'ClaudeBot'],
    [/ahrefsbot/, 'AhrefsBot'],
    [/semrushbot/, 'SemrushBot'],
    [/facebookexternalhit|twitterbot|whatsapp|telegrambot|slackbot/, 'SocialPreviewBot'],
    [/bot|crawl|spider|slurp/, 'CrawlerLainnya'],
  ];

  for (const [pattern, name] of bots) {
    if (pattern.test(lower)) {
      return { isBot: true, botName: name };
    }
  }
  return { isBot: false, botName: null };
}

export class StorageAdapter {
  private config: DevLogConfig;
  private githubToken?: string;
  private d1Token?: string;

  constructor(config: DevLogConfig, tokens?: { githubToken?: string; d1Token?: string }) {
    const normalizedWorkerUrl = normalizeWorkerBaseUrl(config.d1?.workerUrl);
    this.config =
      normalizedWorkerUrl !== (config.d1?.workerUrl || '')
        ? { ...config, d1: { ...config.d1, workerUrl: normalizedWorkerUrl } }
        : config;
    this.githubToken = tokens?.githubToken;
    this.d1Token = tokens?.d1Token;
  }

  private get isGitHubConfigured(): boolean {
    return (
      this.config.storageMode === 'github' &&
      Boolean(this.config.github.owner.trim() && this.config.github.repo.trim())
    );
  }

  private get isD1Configured(): boolean {
    return this.config.storageMode === 'd1' && Boolean(this.config.d1.workerUrl.trim());
  }

  private get isDevLocalD1Fallback(): boolean {
    return this.isD1Configured && !this.d1Token && isDevPreviewEnvironment();
  }

  private get en(): boolean {
    return isEnglishLang(this.config.site.language);
  }

  public getActiveBackendLabel(): string {
    if (this.isDevLocalD1Fallback) {
      return this.en ? 'Cloudflare D1 + Local Dev Preview' : 'Cloudflare D1 + Dev Preview Lokal';
    }
    if (this.isD1Configured) return 'Cloudflare D1 + Worker (Mode B)';
    if (this.isGitHubConfigured) return 'GitHub Repository (Mode A)';
    return this.en
      ? 'Local Browser Storage (Preview)'
      : 'Penyimpanan Browser Lokal (Pratinjau)';
  }

  /**
   * True jika backend aktif dapat menyimpan file WebP secara permanen (D1 ber-token, GitHub PAT, atau mode lokal penuh).
   */
  public canPersistMediaPermanently(): boolean {
    if (this.isD1Configured) {
      return !this.isDevLocalD1Fallback && Boolean(this.d1Token);
    }
    if (this.isGitHubConfigured) {
      return Boolean(this.githubToken);
    }
    return true;
  }

  // ---------------------------------------------------------------------------
  // LIST NOTES
  // ---------------------------------------------------------------------------
  async listNotes(includeDrafts = false): Promise<Note[]> {
    if (this.isDevLocalD1Fallback) {
      const local = await this.listLocalNotes();
      let remote: Note[] = [];
      try {
        remote = await this.listNotesFromD1(false);
      } catch {
        // Worker tidak dapat diakses (misal CORS di preview); pakai data lokal saja
      }
      const mergedMap = new Map<string, Note>();
      for (const n of remote) mergedMap.set(n.slug, n);
      for (const n of local) mergedMap.set(n.slug, n);
      const combined = Array.from(mergedMap.values()).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt)
      );
      writeCachedPublicNotes(this.config, combined);
      return includeDrafts ? combined : combined.filter((n) => n.status === 'published');
    }
    if (this.isD1Configured) {
      try {
        const notes = await this.listNotesFromD1(includeDrafts);
        writeCachedPublicNotes(this.config, notes);
        return notes;
      } catch (err) {
        console.warn('Gagal mengambil catatan dari Cloudflare D1, beralih ke cache lokal:', err);
      }
    }
    if (this.isGitHubConfigured) {
      try {
        const notes = await this.listNotesFromGitHub();
        if (notes.length > 0) {
          writeCachedPublicNotes(this.config, notes);
          return includeDrafts ? notes : notes.filter((n) => n.status === 'published');
        }
      } catch (err) {
        console.warn('Gagal mengambil catatan dari GitHub, beralih ke cache lokal:', err);
      }
    }
    const local = await this.listLocalNotes();
    writeCachedPublicNotes(this.config, local);
    return includeDrafts ? local : local.filter((n) => n.status === 'published');
  }

  // ---------------------------------------------------------------------------
  // GET SINGLE NOTE
  // ---------------------------------------------------------------------------
  async getNoteBySlug(slug: string, includeDrafts = false): Promise<Note | null> {
    if (this.isDevLocalD1Fallback) {
      const allLocal = await this.listLocalNotes();
      const foundLocal = allLocal.find(
        (n) => n.slug === slug && (includeDrafts || n.status === 'published')
      );
      if (foundLocal) return foundLocal;
    }

    if (this.isD1Configured) {
      try {
        const headers: Record<string, string> = {};
        if (includeDrafts && this.d1Token) {
          headers['Authorization'] = `Bearer ${this.d1Token}`;
        }
        const res = await fetch(
          `${this.config.d1.workerUrl}/api/notes/${encodeURIComponent(slug)}`,
          { headers }
        );
        if (res.status === 404) return null;
        if (!res.ok) {
          throw new Error(
            this.en
              ? 'Failed to load note from Cloudflare D1.'
              : 'Gagal memuat catatan dari Cloudflare D1.'
          );
        }
        const data = (await res.json()) as { note: Note };
        return normalizeNote(data.note);
      } catch (err) {
        console.warn('Gagal memuat detail catatan dari Cloudflare D1, beralih ke cache lokal:', err);
      }
    }

    const all = await this.listNotes(includeDrafts);
    return all.find((n) => n.slug === slug) ?? null;
  }

  // ---------------------------------------------------------------------------
  // SAVE (CREATE / UPDATE) NOTE
  // ---------------------------------------------------------------------------
  async saveNote(note: Note): Promise<Note> {
    const clean = normalizeNote({
      ...note,
      updatedAt: new Date().toISOString(),
    });

    if (this.isD1Configured && !this.isDevLocalD1Fallback) {
      if (!this.d1Token) {
        throw new Error(
          this.en
            ? 'Worker Admin Token is required to save to Cloudflare D1.'
            : 'Token Admin Worker diperlukan untuk menyimpan ke Cloudflare D1.'
        );
      }
      const res = await fetch(`${this.config.d1.workerUrl}/api/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.d1Token}`,
        },
        body: JSON.stringify(clean),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errBody.error ||
            (this.en
              ? 'Failed to save note to Cloudflare D1.'
              : 'Gagal menyimpan catatan ke Cloudflare D1.')
        );
      }
      const data = (await res.json()) as { note: Note };
      return normalizeNote(data.note);
    }

    if (this.isGitHubConfigured && this.githubToken) {
      const saved = await this.saveNoteToGitHub(clean);
      // Simpan juga salinan lokal untuk respon instan
      await this.saveLocalNote(saved);
      return saved;
    }

    return this.saveLocalNote(clean);
  }

  // ---------------------------------------------------------------------------
  // DELETE NOTE
  // ---------------------------------------------------------------------------
  async deleteNote(slug: string): Promise<void> {
    if (this.isD1Configured && !this.isDevLocalD1Fallback) {
      if (!this.d1Token) {
        throw new Error(
          this.en
            ? 'Worker Admin Token is required to delete notes in D1.'
            : 'Token Admin Worker diperlukan untuk menghapus catatan di D1.'
        );
      }
      const res = await fetch(
        `${this.config.d1.workerUrl}/api/notes/${encodeURIComponent(slug)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${this.d1Token}`,
          },
        }
      );
      if (!res.ok) {
        throw new Error(
          this.en
            ? 'Failed to delete note from Cloudflare D1.'
            : 'Gagal menghapus catatan dari Cloudflare D1.'
        );
      }
      return;
    }

    let coverToCleanup = '';
    try {
      const target = await this.getNoteBySlug(slug, true);
      coverToCleanup = target?.coverImage?.trim() || '';
    } catch {
      // ignore
    }

    if (this.isGitHubConfigured && this.githubToken) {
      await this.deleteNoteFromGitHub(slug);
    }
    await this.deleteLocalNote(slug);

    if (coverToCleanup) {
      await this.deleteImageByUrl(coverToCleanup, { excludeSlug: slug }).catch(() => {});
    }
  }

  // ---------------------------------------------------------------------------
  // UPLOAD IMAGE (WebP Compressed)
  // ---------------------------------------------------------------------------
  async uploadImage(img: CompressedImageResult): Promise<string> {
    if (this.isD1Configured && !this.isDevLocalD1Fallback) {
      if (!this.d1Token) {
        throw new Error(
          this.en
            ? 'Worker Admin login is required to upload images to D1.'
            : 'Login Admin Worker diperlukan untuk mengunggah gambar ke D1.'
        );
      }
      const res = await fetch(`${this.config.d1.workerUrl}/api/images`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.d1Token}`,
        },
        body: JSON.stringify({
          filename: img.filename,
          mimeType: img.mimeType,
          base64Data: img.base64,
          sizeBytes: img.sizeBytes,
        }),
      });
      if (!res.ok) {
        const errBody = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(
          errBody.error ||
            (this.en
              ? 'Failed to upload image to Cloudflare D1.'
              : 'Gagal mengunggah gambar ke Cloudflare D1.')
        );
      }
      const data = (await res.json()) as { url: string };
      return data.url.startsWith('http') ? data.url : `${this.config.d1.workerUrl}${data.url}`;
    }

    if (this.isGitHubConfigured && this.githubToken) {
      return this.uploadImageToGitHub(img);
    }

    // Fallback lokal: simpan Data URL WebP ke localStorage (hanya untuk preview lokal)
    try {
      const raw = localStorage.getItem(LOCAL_IMAGES_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, string>) : {};
      map[img.filename] = img.dataUrl;
      localStorage.setItem(LOCAL_IMAGES_KEY, JSON.stringify(map));
    } catch {
      // Abaikan jika kuota localStorage penuh; tetap kembalikan dataUrl
    }
    return img.dataUrl;
  }

  // ---------------------------------------------------------------------------
  // DELETE IMAGE (Hapus featured image lama agar tidak menumpuk sampah)
  // ---------------------------------------------------------------------------
  async deleteImageByUrl(
    imageUrl: string,
    options?: { excludeSlug?: string; existingNotes?: Note[] }
  ): Promise<boolean> {
    const targetUrl = (imageUrl || '').trim();
    if (!targetUrl) return false;

    const cleanNotes = options?.existingNotes;
    if (cleanNotes && cleanNotes.length > 0) {
      const stillReferencedByAnotherNote = cleanNotes.some(
        (n) =>
          n.slug !== options?.excludeSlug &&
          (n.coverImage?.trim() === targetUrl || n.contentMd.includes(targetUrl))
      );
      if (stillReferencedByAnotherNote) {
        return false;
      }
    }

    // 1. Bersihkan dari cache localStorage jika ada
    try {
      const raw = localStorage.getItem(LOCAL_IMAGES_KEY);
      if (raw) {
        const map = JSON.parse(raw) as Record<string, string>;
        let changed = false;
        for (const [k, v] of Object.entries(map)) {
          if (v === targetUrl || targetUrl.endsWith(`/${k}`)) {
            delete map[k];
            changed = true;
          }
        }
        if (changed) {
          localStorage.setItem(LOCAL_IMAGES_KEY, JSON.stringify(map));
        }
      }
    } catch {
      // ignore localStorage cleanup errors
    }

    if (targetUrl.startsWith('data:')) {
      return true;
    }

    // 2. Hapus dari Cloudflare D1 (/api/images/:id)
    if (this.isD1Configured && !this.isDevLocalD1Fallback && this.d1Token) {
      const d1Match = targetUrl.match(/\/api\/images\/([a-zA-Z0-9._-]+)(?:[?#].*)?$/);
      if (d1Match?.[1]) {
        const cleanId = d1Match[1].replace(/\.(?:webp|jpe?g|png|gif|avif|svg)$/i, '');
        const qs = options?.excludeSlug
          ? `?excludeSlug=${encodeURIComponent(options.excludeSlug)}`
          : '';
        const res = await fetch(
          `${this.config.d1.workerUrl}/api/images/${encodeURIComponent(cleanId)}${qs}`,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${this.d1Token}`,
            },
          }
        );
        return res.ok;
      }
    }

    // 3. Hapus dari GitHub Repository (hanya file di folder imagesPath repo aktif)
    if (this.isGitHubConfigured && this.githubToken) {
      const deleted = await this.deleteImageFromGitHubByUrl(targetUrl, options?.excludeSlug);
      return deleted;
    }

    return true;
  }

  // ---------------------------------------------------------------------------
  // PUBLISH SITEMAP, ROBOTS & ADS.TXT TO GITHUB (Mode A)
  // ---------------------------------------------------------------------------
  async syncSeoFilesToGitHub(notes: Note[]): Promise<void> {
    if (!this.isGitHubConfigured || !this.githubToken) {
      throw new Error(
        this.en
          ? 'GitHub repository config & token are required to sync SEO files.'
          : 'Konfigurasi GitHub & Token diperlukan untuk sinkronisasi file SEO ke repo.'
      );
    }
    const baseUrl = this.config.site.baseUrl || window.location.origin;
    const sitemapXml = generateSitemapXml(notes, baseUrl);
    const robotsTxt = generateRobotsTxt(baseUrl);

    await this.putGitHubFile('public/sitemap.xml', sitemapXml, 'chore(seo): update sitemap.xml');
    await this.putGitHubFile('public/robots.txt', robotsTxt, 'chore(seo): update robots.txt');
  }

  async syncAdsTxtToGitHub(adsTxtContent: string): Promise<void> {
    if (!this.isGitHubConfigured || !this.githubToken) {
      throw new Error(
        this.en
          ? 'GitHub repository config & token are required to commit public/ads.txt.'
          : 'Konfigurasi GitHub & Token diperlukan untuk commit public/ads.txt ke repo.'
      );
    }
    await this.putGitHubFile('public/ads.txt', adsTxtContent, 'chore(adsense): update public/ads.txt');
  }

  // ---------------------------------------------------------------------------
  // REMOTE SITE CONFIG SYNC (D1 & GITHUB)
  // ---------------------------------------------------------------------------
  async loadRemoteConfig(): Promise<{
    config: {
      site?: Partial<DevLogConfig['site']>;
      adsense?: Partial<DevLogConfig['adsense']>;
      comments?: Partial<DevLogConfig['comments']>;
    };
    updatedAt: string | null;
  } | null> {
    if (this.isD1Configured) {
      try {
        const res = await fetch(`${this.config.d1.workerUrl}/api/config`, {
          cache: 'no-store',
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          config?: {
            site?: Partial<DevLogConfig['site']>;
            adsense?: Partial<DevLogConfig['adsense']>;
            comments?: Partial<DevLogConfig['comments']>;
          } | null;
          updatedAt?: string | null;
        };
        if (data && data.config) {
          return {
            config: data.config,
            updatedAt: data.updatedAt || null,
          };
        }
      } catch {
        // Abaikan kegagalan jaringan/CORS saat mengambil config D1
      }
      return null;
    }

    if (this.isGitHubConfigured) {
      try {
        const { owner, repo, branch } = this.config.github;
        const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
          repo
        )}/contents/public/config.js?ref=${encodeURIComponent(branch || 'main')}`;
        const res = await fetch(apiUrl, { headers: this.getGitHubHeaders() });
        if (!res.ok) return null;
        const json = (await res.json()) as { content?: string };
        if (!json.content) return null;
        const rawText = base64ToUtf8(json.content);
        const match = rawText.match(/window\.DEVLOG_CONFIG\s*=\s*(\{[\s\S]*\})\s*;?/);
        if (!match?.[1]) return null;
        const parsed = JSON.parse(match[1]) as Partial<DevLogConfig>;
        return {
          config: {
            site: parsed.site,
            adsense: parsed.adsense,
            comments: parsed.comments,
          },
          updatedAt: null,
        };
      } catch {
        return null;
      }
    }

    return null;
  }

  async saveRemoteConfig(cfg: DevLogConfig): Promise<{
    synced: boolean;
    target: 'd1' | 'github' | 'local-only';
    updatedAt?: string | null;
    workerNeedsRedeploy?: boolean;
    reason?: 'no-d1-token' | 'no-github-token' | 'no-remote-backend';
    error?: string;
  }> {
    const cleanTargetD1 =
      cfg.storageMode === 'd1' && Boolean(cfg.d1.workerUrl.trim());
    const cleanTargetGitHub =
      cfg.storageMode === 'github' && Boolean(cfg.github.owner.trim() && cfg.github.repo.trim());

    if (cleanTargetD1) {
      if (!this.d1Token) {
        return {
          synced: false,
          target: 'local-only',
          reason: 'no-d1-token',
        };
      }
      const workerBase = cfg.d1.workerUrl.trim().replace(/\/+$/, '');
      try {
        const res = await fetch(`${workerBase}/api/config`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.d1Token}`,
          },
          body: JSON.stringify({
            site: cfg.site,
            adsense: cfg.adsense,
            comments: cfg.comments,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          const enCfg = isEnglishLang(cfg.site.language);
          return {
            synced: false,
            target: 'd1',
            error:
              errBody.error ||
              (enCfg
                ? `Worker rejected saving config (${res.status}).`
                : `Worker menolak penyimpanan config (${res.status}).`),
          };
        }
        const data = (await res.json()) as {
          config?: {
            site?: Partial<DevLogConfig['site']>;
            adsense?: Partial<DevLogConfig['adsense']>;
            comments?: Partial<DevLogConfig['comments']>;
          };
          updatedAt?: string | null;
        };
        const sentHeroAd = cfg.adsense?.heroArticleAd;
        const sentHeroHasConfig = Boolean(
          sentHeroAd &&
            (sentHeroAd.enabled ||
              (sentHeroAd.mode && sentHeroAd.mode !== 'off') ||
              (sentHeroAd.slotId || '').trim() ||
              (sentHeroAd.customHtml || '').trim() ||
              (sentHeroAd.customSlots || []).some((s) => Boolean(s?.enabled || (s?.html || '').trim())))
        );
        const workerReturnedHeroAd = Boolean(
          data.config?.adsense &&
            Object.prototype.hasOwnProperty.call(data.config.adsense, 'heroArticleAd')
        );
        const workerNeedsRedeploy = sentHeroHasConfig && !workerReturnedHeroAd;

        const syncedPayload = {
          site: data.config?.site || cfg.site,
          adsense: workerNeedsRedeploy
            ? {
                ...(data.config?.adsense || cfg.adsense),
                heroArticleAd: cfg.adsense.heroArticleAd,
              }
            : data.config?.adsense || cfg.adsense,
          comments: data.config?.comments || cfg.comments,
        };
        markRemoteConfigSynced(syncedPayload, data.updatedAt);
        return {
          synced: true,
          target: 'd1',
          updatedAt: data.updatedAt || null,
          workerNeedsRedeploy,
        };
      } catch {
        const enCfg = isEnglishLang(cfg.site.language);
        return {
          synced: false,
          target: 'd1',
          error: enCfg
            ? 'Connection to Cloudflare Worker failed while syncing config (check CORS ALLOWED_ORIGIN).'
            : 'Koneksi ke Cloudflare Worker gagal saat sinkronisasi config (periksa CORS ALLOWED_ORIGIN).',
        };
      }
    }

    if (cleanTargetGitHub) {
      if (!this.githubToken) {
        return {
          synced: false,
          target: 'local-only',
          reason: 'no-github-token',
        };
      }
      try {
        const tempAdapter = new StorageAdapter(cfg, {
          githubToken: this.githubToken,
          d1Token: this.d1Token,
        });
        await tempAdapter.putGitHubFile(
          'public/config.js',
          exportConfigJsContent(cfg),
          'chore(config): update site appearance & identity'
        );
        const nowIso = new Date().toISOString();
        markRemoteConfigSynced({ site: cfg.site, adsense: cfg.adsense }, nowIso);
        return {
          synced: true,
          target: 'github',
          updatedAt: nowIso,
        };
      } catch (err) {
        const enCfg = isEnglishLang(cfg.site.language);
        return {
          synced: false,
          target: 'github',
          error:
            err instanceof Error
              ? err.message
              : enCfg
              ? 'Failed to commit public/config.js to GitHub repository.'
              : 'Gagal commit public/config.js ke repository GitHub.',
        };
      }
    }

    return {
      synced: false,
      target: 'local-only',
      reason: 'no-remote-backend',
    };
  }

  // ---------------------------------------------------------------------------
  // STATS & BOT CRAWLER TRACKING
  // ---------------------------------------------------------------------------
  async trackView(slug: string): Promise<void> {
    if (!slug) return;
    if (this.isD1Configured) {
      try {
        await fetch(`${this.config.d1.workerUrl}/api/track`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ slug, referer: document.referrer || '' }),
        });
      } catch {
        // Jangan ganggu pembaca jika tracking gagal
      }
      return;
    }

    // Fallback ringan di browser lokal
    try {
      const ua = navigator.userAgent || '';
      const { isBot, botName } = detectBotFromUa(ua);
      const raw = localStorage.getItem(LOCAL_STATS_KEY);
      const logs: Array<{
        slug: string;
        viewerType: 'human' | 'bot';
        botName: string | null;
        viewedAt: string;
      }> = raw ? JSON.parse(raw) : [];

      logs.unshift({
        slug,
        viewerType: isBot ? 'bot' : 'human',
        botName,
        viewedAt: new Date().toISOString(),
      });
      localStorage.setItem(LOCAL_STATS_KEY, JSON.stringify(logs.slice(0, 300)));
    } catch {
      // ignore
    }
  }

  async getStats(notes: Note[]): Promise<VaultStats> {
    if (this.isD1Configured && this.d1Token) {
      const res = await fetch(`${this.config.d1.workerUrl}/api/stats`, {
        headers: {
          Authorization: `Bearer ${this.d1Token}`,
        },
      });
      if (res.ok) {
        return (await res.json()) as VaultStats;
      }
    }

    // Fallback stats lokal (Mode A / Preview)
    const raw = localStorage.getItem(LOCAL_STATS_KEY);
    const logs: Array<{
      slug: string;
      viewerType: 'human' | 'bot';
      botName: string | null;
      viewedAt: string;
    }> = raw ? JSON.parse(raw) : [];

    const titleMap = new Map(notes.map((n) => [n.slug, n.title]));
    const crawlerMap = new Map<string, { count: number; lastSeen: string }>();
    const noteMap = new Map<string, { views: number; botViews: number; humanViews: number }>();

    let humanViews = 0;
    let botViews = 0;

    for (const log of logs) {
      if (log.viewerType === 'bot') {
        botViews++;
        const bName = log.botName || (this.en ? 'OtherCrawler' : 'CrawlerLainnya');
        const prev = crawlerMap.get(bName);
        crawlerMap.set(bName, {
          count: (prev?.count || 0) + 1,
          lastSeen: prev?.lastSeen && prev.lastSeen > log.viewedAt ? prev.lastSeen : log.viewedAt,
        });
      } else {
        humanViews++;
      }

      const nStat = noteMap.get(log.slug) || { views: 0, botViews: 0, humanViews: 0 };
      nStat.views++;
      if (log.viewerType === 'bot') nStat.botViews++;
      else nStat.humanViews++;
      noteMap.set(log.slug, nStat);
    }

    return {
      source: 'local-session',
      totalViews: logs.length,
      humanViews,
      botViews,
      crawlers: Array.from(crawlerMap.entries())
        .map(([botName, v]) => ({ botName, ...v }))
        .sort((a, b) => b.count - a.count),
      topNotes: Array.from(noteMap.entries())
        .map(([slug, v]) => ({
          slug,
          title: titleMap.get(slug) || slug,
          ...v,
        }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 8),
      recentLogs: logs.slice(0, 20),
    };
  }

  // ---------------------------------------------------------------------------
  // PRIVATE: LOCAL STORAGE IMPLEMENTATION
  // ---------------------------------------------------------------------------
  private async listLocalNotes(): Promise<Note[]> {
    const raw = localStorage.getItem(LOCAL_NOTES_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as Note[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .map(normalizeNote)
            .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        }
      } catch {
        // reset to seed if corrupted
      }
    }

    const seed = await createInitialSeedNotes();
    localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(seed));
    return seed;
  }

  private async saveLocalNote(note: Note): Promise<Note> {
    const existing = await this.listLocalNotes();
    const idx = existing.findIndex((n) => n.slug === note.slug || n.id === note.id);
    if (idx >= 0) {
      existing[idx] = note;
    } else {
      existing.unshift(note);
    }
    localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(existing));
    return note;
  }

  private async deleteLocalNote(slug: string): Promise<void> {
    const existing = await this.listLocalNotes();
    const next = existing.filter((n) => n.slug !== slug);
    localStorage.setItem(LOCAL_NOTES_KEY, JSON.stringify(next));
  }

  // ---------------------------------------------------------------------------
  // PRIVATE: GITHUB CONTENTS API IMPLEMENTATION (MODE A)
  // ---------------------------------------------------------------------------
  private getGitHubHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
    };
    if (this.githubToken) {
      headers['Authorization'] = `Bearer ${this.githubToken}`;
    }
    return headers;
  }

  private async listNotesFromGitHub(): Promise<Note[]> {
    const { owner, repo, branch, notesPath } = this.config.github;
    const cleanPath = notesPath.replace(/^\/+|\/+$/g, '');
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${cleanPath}?ref=${encodeURIComponent(branch || 'main')}`;

    const res = await fetch(url, { headers: this.getGitHubHeaders() });
    if (res.status === 404) return [];
    if (!res.ok) throw new Error(`GitHub API Error (${res.status})`);

    const items = (await res.json()) as Array<{
      name: string;
      path: string;
      sha: string;
      type: string;
      download_url?: string;
    }>;

    const mdFiles = items.filter((item) => item.type === 'file' && item.name.endsWith('.md'));

    const loaded = await Promise.all(
      mdFiles.map(async (file) => {
        const fileRes = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
            repo
          )}/contents/${file.path}?ref=${encodeURIComponent(branch || 'main')}`,
          { headers: this.getGitHubHeaders() }
        );
        if (!fileRes.ok) return null;
        const json = (await fileRes.json()) as { content: string; sha: string };
        const rawText = base64ToUtf8(json.content);
        const slugFallback = file.name.replace(/\.md$/, '');
        const parsed = parseMarkdownWithFrontmatter(rawText, slugFallback, this.en);
        parsed.sha = json.sha;
        return normalizeNote(parsed);
      })
    );

    return loaded
      .filter((n): n is Note => Boolean(n))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  private async putGitHubFile(
    repoPath: string,
    rawContentOrBase64: string,
    message: string,
    isAlreadyBase64 = false
  ): Promise<string> {
    const { owner, repo, branch } = this.config.github;
    const cleanPath = repoPath.replace(/^\/+/, '');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${cleanPath}`;

    // Cek apakah file sudah ada untuk mendapatkan SHA terbaru
    let sha: string | undefined;
    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch || 'main')}`, {
      headers: this.getGitHubHeaders(),
    });
    if (checkRes.ok) {
      const existing = (await checkRes.json()) as { sha?: string };
      sha = existing.sha;
    }

    const res = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        ...this.getGitHubHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message,
        content: isAlreadyBase64 ? rawContentOrBase64 : utf8ToBase64(rawContentOrBase64),
        branch: branch || 'main',
        ...(sha ? { sha } : {}),
      }),
    });

    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(
        err.message ||
          (this.en
            ? `Failed to write ${cleanPath} to GitHub.`
            : `Gagal menulis file ${cleanPath} ke GitHub.`)
      );
    }

    const result = (await res.json()) as { content?: { sha?: string } };
    return result.content?.sha || '';
  }

  private async saveNoteToGitHub(note: Note): Promise<Note> {
    const notesPath = this.config.github.notesPath.replace(/^\/+|\/+$/g, '');
    const filePath = `${notesPath}/${note.slug}.md`;
    const mdContent = serializeNoteToMarkdown(note);
    const newSha = await this.putGitHubFile(
      filePath,
      mdContent,
      `docs(note): simpan "${note.title}"`
    );
    return { ...note, sha: newSha };
  }

  private async deleteNoteFromGitHub(slug: string): Promise<void> {
    const { owner, repo, branch, notesPath } = this.config.github;
    const cleanPath = `${notesPath.replace(/^\/+|\/+$/g, '')}/${slug}.md`;
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${cleanPath}`;

    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch || 'main')}`, {
      headers: this.getGitHubHeaders(),
    });
    if (!checkRes.ok) return;
    const existing = (await checkRes.json()) as { sha: string };

    const res = await fetch(apiUrl, {
      method: 'DELETE',
      headers: {
        ...this.getGitHubHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `docs(note): hapus "${slug}"`,
        sha: existing.sha,
        branch: branch || 'main',
      }),
    });

    if (!res.ok) {
      throw new Error(
        this.en
          ? 'Failed to delete note file from GitHub repository.'
          : 'Gagal menghapus file catatan dari repository GitHub.'
      );
    }
  }

  private async uploadImageToGitHub(img: CompressedImageResult): Promise<string> {
    const { owner, repo, branch, imagesPath } = this.config.github;
    const cleanDir = imagesPath.replace(/^\/+|\/+$/g, '');
    const filePath = `${cleanDir}/${img.filename}`;
    await this.putGitHubFile(
      filePath,
      img.base64,
      `chore(media): unggah gambar ${img.filename}`,
      true
    );
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/${encodeURIComponent(branch || 'main')}/${filePath}`;
  }

  private async deleteImageFromGitHubByUrl(
    rawUrl: string,
    excludeSlug?: string
  ): Promise<boolean> {
    const { owner, repo, branch, imagesPath } = this.config.github;
    const cleanBranch = branch || 'main';
    const cleanDir = imagesPath.replace(/^\/+|\/+$/g, '');

    const encodedPrefix = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/${encodeURIComponent(cleanBranch)}/`;
    const plainPrefix = `https://raw.githubusercontent.com/${owner}/${repo}/${cleanBranch}/`;

    let repoRelPath = '';
    if (rawUrl.startsWith(encodedPrefix)) {
      try {
        repoRelPath = decodeURIComponent(rawUrl.slice(encodedPrefix.length));
      } catch {
        repoRelPath = rawUrl.slice(encodedPrefix.length);
      }
    } else if (rawUrl.startsWith(plainPrefix)) {
      repoRelPath = rawUrl.slice(plainPrefix.length);
    } else {
      return false;
    }

    // Lindungi file lain di luar folder imagesPath
    if (!cleanDir || !repoRelPath.startsWith(`${cleanDir}/`)) {
      return false;
    }

    // Cek catatan GitHub lain agar tidak menghapus gambar yang masih dipakai artikel lain
    try {
      const allNotes = await this.listNotesFromGitHub();
      const usedElsewhere = allNotes.some(
        (n) =>
          n.slug !== excludeSlug &&
          (n.coverImage?.trim() === rawUrl || n.contentMd.includes(rawUrl))
      );
      if (usedElsewhere) return false;
    } catch {
      // Jika list catatan gagal, lanjutkan hanya jika gambar memang file hero-cover
      if (!repoRelPath.includes('/hero-cover-')) return false;
    }

    const encodedPath = repoRelPath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${encodedPath}`;

    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(cleanBranch)}`, {
      headers: this.getGitHubHeaders(),
    });
    if (!checkRes.ok) return false;
    const existing = (await checkRes.json()) as { sha?: string };
    if (!existing.sha) return false;

    const delRes = await fetch(apiUrl, {
      method: 'DELETE',
      headers: {
        ...this.getGitHubHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: `chore(media): hapus cover lama ${repoRelPath.split('/').pop() || 'image'}`,
        sha: existing.sha,
        branch: cleanBranch,
      }),
    });
    return delRes.ok;
  }

  // ---------------------------------------------------------------------------
  // PRIVATE: CLOUDFLARE D1 IMPLEMENTATION (MODE B)
  // ---------------------------------------------------------------------------
  private async listNotesFromD1(includeDrafts: boolean): Promise<Note[]> {
    const headers: Record<string, string> = {};
    if (includeDrafts && this.d1Token) {
      headers['Authorization'] = `Bearer ${this.d1Token}`;
    }
    const qs = includeDrafts ? '?includeDrafts=1' : '';
    const res = await fetch(`${this.config.d1.workerUrl}/api/notes${qs}`, { headers });
    if (!res.ok) {
      throw new Error(
        this.en
          ? 'Failed to fetch notes from Cloudflare D1.'
          : 'Gagal mengambil catatan dari Cloudflare D1.'
      );
    }
    const data = (await res.json()) as { notes: Note[] };
    return (data.notes || []).map(normalizeNote);
  }

  // ---------------------------------------------------------------------------
  // COMMENTS & MODERATION (CLOUDFLARE D1 + SEO VALUE GATE)
  // ---------------------------------------------------------------------------
  async listPublicComments(
    slug: string,
    options?: {
      limit?: number;
      cursorCreatedAt?: string;
      cursorId?: string;
      fresh?: boolean;
    }
  ): Promise<CommentsListResponse> {
    if (!this.isD1Configured) {
      return { comments: [], totalCount: 0, hasMore: false, nextCursor: null };
    }
    const params = new URLSearchParams({
      slug: slug.trim().toLowerCase(),
      limit: String(options?.limit || 15),
    });
    if (options?.cursorCreatedAt && options?.cursorId) {
      params.set('cursorCreatedAt', options.cursorCreatedAt);
      params.set('cursorId', options.cursorId);
    }
    if (options?.fresh) {
      params.set('fresh', '1');
    }
    const res = await fetch(`${this.config.d1.workerUrl}/api/comments?${params.toString()}`, {
      cache: options?.fresh ? 'no-store' : 'default',
    });
    if (!res.ok) {
      throw new Error(
        this.en ? 'Failed to load reader comments.' : 'Gagal memuat komentar pembaca.'
      );
    }
    return (await res.json()) as CommentsListResponse;
  }

  async submitPublicComment(payload: {
    articleSlug: string;
    parentId?: string | null;
    authorName: string;
    content: string;
    turnstileToken?: string;
    website?: string;
  }): Promise<{
    ok: boolean;
    status: 'pending' | 'approved';
    message: string;
    comment: ArticleComment | null;
  }> {
    if (!this.isD1Configured) {
      throw new Error(
        this.en
          ? 'Reader comments require Cloudflare D1 + Worker active.'
          : 'Komentar pembaca membutuhkan koneksi aktif ke Cloudflare D1 + Worker.'
      );
    }
    const res = await fetch(`${this.config.d1.workerUrl}/api/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: 'pending' | 'approved';
      message?: string;
      comment?: ArticleComment | null;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (this.en
            ? 'Your comment could not be submitted.'
            : 'Komentar Anda belum memenuhi ketentuan atau gagal dikirim.')
      );
    }
    return {
      ok: Boolean(data.ok),
      status: data.status === 'approved' ? 'approved' : 'pending',
      message:
        data.message ||
        (this.en
          ? 'Your comment has been received.'
          : 'Terima kasih, komentar Anda telah diterima.'),
      comment: data.comment || null,
    };
  }

  async listAdminComments(options?: {
    status?: CommentStatus | 'all';
    slug?: string;
    q?: string;
    limit?: number;
  }): Promise<{
    items: AdminArticleComment[];
    counts: { pending: number; approved: number; spam: number; total: number };
  }> {
    if (!this.isD1Configured || !this.d1Token) {
      throw new Error(
        this.en
          ? 'Cloudflare D1 Worker & Admin Token are required to moderate comments.'
          : 'Koneksi Cloudflare D1 Worker & Token Admin diperlukan untuk moderasi komentar.'
      );
    }
    const params = new URLSearchParams();
    if (options?.status) params.set('status', options.status);
    if (options?.slug) params.set('slug', options.slug);
    if (options?.q) params.set('q', options.q);
    if (options?.limit) params.set('limit', String(options.limit));

    const res = await fetch(
      `${this.config.d1.workerUrl}/api/admin/comments?${params.toString()}`,
      {
        headers: {
          Authorization: `Bearer ${this.d1Token}`,
        },
        cache: 'no-store',
      }
    );
    const data = (await res.json().catch(() => ({}))) as {
      items?: AdminArticleComment[];
      counts?: { pending: number; approved: number; spam: number; total: number };
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (this.en ? 'Failed to load comments queue.' : 'Gagal memuat antrean komentar.')
      );
    }
    return {
      items: data.items || [],
      counts: data.counts || { pending: 0, approved: 0, spam: 0, total: 0 },
    };
  }

  async moderateAdminComment(
    action: 'approve' | 'spam' | 'pin' | 'unpin' | 'delete' | 'purge-spam',
    id?: string
  ): Promise<{ ok: boolean; deleted?: number }> {
    if (!this.isD1Configured || !this.d1Token) {
      throw new Error(
        this.en
          ? 'Cloudflare D1 Worker & Admin Token are required.'
          : 'Koneksi Cloudflare D1 Worker & Token Admin diperlukan.'
      );
    }
    const res = await fetch(`${this.config.d1.workerUrl}/api/admin/comments/action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.d1Token}`,
      },
      body: JSON.stringify({ action, id }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      deleted?: number;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (this.en ? 'Moderation action failed.' : 'Aksi moderasi komentar gagal dijalankan.')
      );
    }
    return { ok: Boolean(data.ok), deleted: data.deleted };
  }

  async replyAdminComment(payload: {
    parentId: string;
    content: string;
    authorName?: string;
  }): Promise<{ ok: boolean; reply?: ArticleComment }> {
    if (!this.isD1Configured || !this.d1Token) {
      throw new Error(
        this.en
          ? 'Cloudflare D1 Worker & Admin Token are required.'
          : 'Koneksi Cloudflare D1 Worker & Token Admin diperlukan.'
      );
    }
    const res = await fetch(`${this.config.d1.workerUrl}/api/admin/comments/reply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.d1Token}`,
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      reply?: ArticleComment;
      error?: string;
    };
    if (!res.ok) {
      throw new Error(
        data.error ||
          (this.en ? 'Failed to send admin reply.' : 'Gagal mengirim balasan admin.')
      );
    }
    return { ok: Boolean(data.ok), reply: data.reply };
  }
}

export async function verifyGitHubToken(
  token: string,
  en = false
): Promise<{ login: string; name?: string }> {
  const res = await fetch('https://api.github.com/user', {
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token.trim()}`,
    },
  });
  if (!res.ok) {
    throw new Error(
      en
        ? 'Invalid or expired GitHub Personal Access Token.'
        : 'GitHub Personal Access Token tidak valid atau kedaluwarsa.'
    );
  }
  return (await res.json()) as { login: string; name?: string };
}

export async function verifyD1Secret(
  workerUrl: string,
  token: string,
  en = false
): Promise<boolean> {
  const cleanUrl = normalizeWorkerBaseUrl(workerUrl);
  let res: Response;
  try {
    res = await fetch(`${cleanUrl}/api/auth/verify`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token.trim()}`,
      },
    });
  } catch {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    throw new Error(
      en
        ? `Connection to Worker (${cleanUrl}) was blocked by CORS or network error. Ensure ALLOWED_ORIGIN in Cloudflare Worker includes "${origin}" (or "*" temporarily for testing).`
        : `Koneksi ke Worker (${cleanUrl}) diblokir oleh CORS atau jaringan. Pastikan variabel ALLOWED_ORIGIN di Cloudflare Worker sudah menyertakan "${origin}" (atau "*" sementara untuk uji coba).`
    );
  }
  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 429) {
      throw new Error(
        errBody.error ||
          (en
            ? 'Too many failed login attempts. Access temporarily blocked by server.'
            : 'Terlalu banyak percobaan login gagal. Akses diblokir sementara oleh server.')
      );
    }
    throw new Error(
      errBody.error ||
        (en
          ? 'Worker Editor Room token rejected by Cloudflare server.'
          : 'Token Editor Room Worker ditolak oleh server Cloudflare.')
    );
  }
  return true;
}
