import type {
  DevLogConfig,
  Note,
  NoteStatus,
} from '../types/note';
import {
  generateHeroSquareCover,
  type HeroCoverResolution,
} from './heroCoverGenerator';
import {
  RESERVED_SEO_SLUGS,
  calculateReadingTime,
  countLockedBlocks,
  extractPublicExcerpt,
  extractPublicImages,
  isValidSeoSlug,
  parseMarkdownWithFrontmatter,
  sanitizeBodyHeadingsH1,
  sanitizeSlug,
  slugifyTitle,
  suggestSmartTagsFromContent,
} from './markdown';
import { cleanAndFormatText, detectPasteSource } from './smartPaste';
import type { StorageAdapter } from './storage/adapter';

export type ImportInputFormat = 'auto' | 'json' | 'markdown';
export type ImportDuplicatePolicy = 'skip' | 'rename' | 'overwrite';
export type ImportStatusPolicy = 'per-item' | 'published' | 'draft';
export type ImportAutoCoverMode = 'missing-inline' | 'all-missing' | 'off';

export interface ImportOptions {
  format: ImportInputFormat;
  duplicatePolicy: ImportDuplicatePolicy;
  statusPolicy: ImportStatusPolicy;
  autoTitleFormat: boolean;
  autoFormatContent: boolean;
  autoFixBodyH1?: boolean;
  autoGenerateTags: boolean;
  autoGenerateSummary: boolean;
  autoCoverMode: ImportAutoCoverMode;
  coverResolution: HeroCoverResolution;
  batchChunkSize: number; // 0 = all sequentially, >0 = staged N items per run
  defaultAuthor: string;
  language: 'id-ID' | 'en-US';
  en: boolean;
}

export type ImportSourceInput =
  | {
      kind: 'text';
      rawText: string;
      sourceName?: string;
    }
  | {
      kind: 'file';
      fileName: string;
      fileSize: number;
      rawText: string;
    };

export interface ImportAutoAppliedFlags {
  titleExtracted: boolean;
  titleFormatted: boolean;
  slugAuto: boolean;
  slugRenamed: boolean;
  tagsAuto: boolean;
  summaryAuto: boolean;
  dateAuto: boolean;
  authorAuto: boolean;
  statusDefaulted: boolean;
  contentFormatted: boolean;
  bodyH1Removed: boolean;
  bodyH1DemotedCount: number;
}

export interface StagedImportItem {
  uid: string;
  index: number;
  sourceName: string;
  sourceFormat: 'json' | 'markdown';
  selected: boolean;
  valid: boolean;
  willOverwrite: boolean;
  errors: string[];
  warnings: string[];
  autoApplied: ImportAutoAppliedFlags;
  note: Note;
  hasInlineImages: boolean;
  needsHeroCover: boolean;
  execStatus: 'pending' | 'running' | 'success' | 'failed' | 'skipped';
  execMessage?: string;
  generatedCoverUrl?: string;
}

export interface FileValidationIssue {
  fileName: string;
  reason: string;
}

export interface ParseImportResult {
  fatalErrors: string[];
  fileErrors: FileValidationIssue[];
  items: StagedImportItem[];
  summaryStats: {
    total: number;
    valid: number;
    invalid: number;
    overwriteCount: number;
  };
}

interface RawCandidateArticle {
  sourceName: string;
  sourceFormat: 'json' | 'markdown';
  isInvalidRaw?: boolean;
  rawError?: string;
  id?: unknown;
  slug?: unknown;
  title?: unknown;
  summary?: unknown;
  contentMd?: unknown;
  tags?: unknown;
  status?: unknown;
  author?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  coverImage?: unknown;
  coverDisplayMode?: unknown;
  dateAutoHint?: boolean;
}

const ALLOWED_FILE_EXTS = ['.json', '.md', '.markdown', '.txt'];
const MAX_IMPORT_FILE_BYTES = 15 * 1024 * 1024; // 15 MB per file
const MAX_NOTE_PAYLOAD_SAFE_BYTES = 920 * 1024; // Safe under Worker 1 MB limit
const MAX_SLUG_LEN = 100;
const MIN_CONTENT_NON_WS_CHARS = 10;

export const IMPORT_JSON_TEMPLATE = JSON.stringify(
  {
    articles: [
      {
        title: 'Panduan Lengkap Deployment Edge Cache di Cloudflare Workers',
        slug: 'panduan-edge-cache-cloudflare-workers',
        tags: ['cloudflare', 'edge', 'performance'],
        status: 'published',
        summary:
          'Cara mengoptimalkan latency global di bawah 30ms menggunakan Cache API dan Stale-While-Revalidate di Cloudflare Workers.',
        author: 'Developer Owner',
        createdAt: '2026-12-10T09:00:00.000Z',
        contentMd:
          '## Mengapa Edge Caching Penting?\n\nMenempatkan respons statis dan semi-dinamis sedekat mungkin dengan pembaca memangkas waktu TTFB secara drastis.\n\n**Strategi Inti:**\n\n- Gunakan `Cache-Control: public, max-age=60, stale-while-revalidate=600`.\n- Pisahkan aset immutable berdasarkan hash versi.\n- Simpan konfigurasi ringan di D1 dengan lapisan fallback.',
      },
      {
        title: 'catatan cepat arsitektur modular react dan typescript',
        contentMd:
          'Artikel ini sengaja membiarkan slug, tags, ringkasan, tanggal, dan cover kosong untuk mendemonstrasikan **auto-fill** penuh oleh sistem impor Mind Log.\n\n*Prinsip Utama:*\n\nSetiap modul state harus memiliki batas tanggung jawab yang jelas agar mudah diuji secara terpisah tanpa menembak API jaringan.',
      },
    ],
  },
  null,
  2
);

export const IMPORT_JSON_TEMPLATE_EN = JSON.stringify(
  {
    articles: [
      {
        title: 'Complete Guide to Edge Caching on Cloudflare Workers',
        slug: 'complete-guide-edge-caching-workers',
        tags: ['cloudflare', 'edge', 'performance'],
        status: 'published',
        summary:
          'How to push global latency under 30ms using the Cache API and Stale-While-Revalidate patterns on Cloudflare Workers.',
        author: 'Developer Owner',
        createdAt: '2026-12-10T09:00:00.000Z',
        contentMd:
          '## Why Edge Caching Matters\n\nServing semi-dynamic responses right beside your readers dramatically slashes TTFB across regions.\n\n**Core Strategy:**\n\n- Use `Cache-Control: public, max-age=60, stale-while-revalidate=600`.\n- Separate immutable assets by build hash.\n- Keep lightweight settings in D1 with graceful fallbacks.',
      },
      {
        title: 'quick notes on modular react and typescript architecture',
        contentMd:
          'This article intentionally leaves slug, tags, summary, date, and cover empty to demonstrate Mind Log **full auto-enrichment** during batch import.\n\n*Key Principle:*\n\nEvery domain module should keep clear boundaries so business logic stays testable without network calls.',
      },
    ],
  },
  null,
  2
);

export const IMPORT_MARKDOWN_TEMPLATE = `---
title: Checklist Audit Keamanan Frontend Sebelum Rilis Produksi
slug: checklist-audit-keamanan-frontend
tags: [security, frontend, checklist]
status: published
summary: Daftar pemeriksaan praktis mulai dari sanitasi DOMPurify, CSP header, hingga validasi tautan eksternal sebelum rilis aplikasi web.
author: Developer Owner
---

## Sanitasi & Perlindungan XSS

Pastikan seluruh konten Markdown pihak ketiga disanitasi sebelum dirender ke DOM.

**Langkah Wajib:**

1. Jalankan DOMPurify pada HTML hasil render.
2. Blokir skema URL berbahaya seperti \`javascript:\` dan \`data:text/html\`.
3. Terapkan header keamanan \`X-Content-Type-Options: nosniff\`.

===ARTICLE===

# Membangun Workflow Dokumentasi Tanpa Friksi

Dokumen Markdown polos tanpa frontmatter pun bisa langsung diimpor. Judul otomatis diambil dari Heading H1 pertama, sedangkan slug, tag, ringkasan SEO, tanggal, dan cover bujur sangkar dibuat otomatis.

*Manfaat Utama:*

- Menulis cepat tanpa pusing mengisi metadata berulang-ulang.
- Konsisten dengan gaya visual dan tipografi situs Anda.
`;

export const IMPORT_MARKDOWN_TEMPLATE_EN = `---
title: Frontend Security Audit Checklist Before Production Release
slug: frontend-security-audit-checklist
tags: [security, frontend, checklist]
status: published
summary: Practical pre-release checklist covering DOMPurify sanitization, CSP headers, and external URL validation for modern web apps.
author: Developer Owner
---

## Sanitization & XSS Defense

Ensure every user-supplied Markdown block is sanitized prior to rendering.

**Essential Steps:**

1. Run DOMPurify over rendered HTML output.
2. Reject unsafe URL schemes such as \`javascript:\` and \`data:text/html\`.
3. Serve strict \`X-Content-Type-Options: nosniff\` response headers.

===ARTICLE===

# Building a Frictionless Technical Writing Workflow

Plain Markdown documents without frontmatter can also be imported directly. The importer extracts the first H1 heading as the title and automatically fills the slug, smart tags, SEO meta description, timestamp, and square cover.

*Key Benefits:*

- Draft faster without repetitive metadata overhead.
- Consistent visual branding across your entire archive.
`;

export function validateImportFiles(
  files: File[],
  en: boolean
): { accepted: File[]; rejected: FileValidationIssue[] } {
  const accepted: File[] = [];
  const rejected: FileValidationIssue[] = [];

  for (const f of files) {
    const lowerName = f.name.toLowerCase();
    const hasAllowedExt = ALLOWED_FILE_EXTS.some((ext) => lowerName.endsWith(ext));
    if (!hasAllowedExt) {
      rejected.push({
        fileName: f.name,
        reason: en
          ? `Unsupported file format. Only .json, .md, .markdown, and .txt files are supported.`
          : `Format file tidak didukung. Hanya file .json, .md, .markdown, dan .txt yang dapat diproses.`,
      });
      continue;
    }
    if (f.size === 0) {
      rejected.push({
        fileName: f.name,
        reason: en ? 'File is empty (0 bytes).' : 'File kosong (0 byte).',
      });
      continue;
    }
    if (f.size > MAX_IMPORT_FILE_BYTES) {
      const mb = (f.size / (1024 * 1024)).toFixed(1);
      rejected.push({
        fileName: f.name,
        reason: en
          ? `File size (${mb} MB) exceeds the 15 MB per-file safety limit.`
          : `Ukuran file (${mb} MB) melebihi batas aman 15 MB per file.`,
      });
      continue;
    }
    accepted.push(f);
  }

  return { accepted, rejected };
}

function formatAutoTitle(rawTitle: string, enabled: boolean): { title: string; changed: boolean } {
  let clean = String(rawTitle || '')
    .replace(/\r?\n/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const original = clean;

  if (!enabled || !clean) {
    return { title: clean, changed: false };
  }

  // Strip leading markdown heading hashes if copied directly
  clean = clean.replace(/^#{1,6}\s+/, '').trim();
  // Strip wrapping quotes
  if (
    clean.length >= 2 &&
    ((clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'")) ||
      (clean.startsWith('“') && clean.endsWith('”')))
  ) {
    clean = clean.slice(1, -1).trim();
  }

  // If title is entirely lowercase (excluding tech tokens starting with / or `), smart-titlecase minor words safely
  const hasUppercase = /[A-Z]/.test(clean);
  if (!hasUppercase && clean.length > 0) {
    const minorWords = new Set([
      'dan',
      'atau',
      'di',
      'ke',
      'dari',
      'yang',
      'untuk',
      'pada',
      'dengan',
      'dalam',
      'and',
      'or',
      'in',
      'on',
      'at',
      'to',
      'for',
      'of',
      'with',
      'the',
      'a',
      'an',
      'by',
    ]);
    clean = clean
      .split(' ')
      .map((word, idx) => {
        if (!word) return word;
        if (idx > 0 && minorWords.has(word.toLowerCase())) {
          return word.toLowerCase();
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }

  if (clean.length > 220) {
    clean = clean.slice(0, 220).trim();
  }

  return { title: clean, changed: clean !== original };
}

function extractLeadingH1Title(contentMd: string): {
  extractedTitle: string;
  remainingBody: string;
} {
  const lines = contentMd.replace(/\r\n/g, '\n').split('\n');
  for (let i = 0; i < Math.min(lines.length, 8); i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // 1. ATX H1 (# Judul)
    const h1 = trimmed.match(/^#(?!#)\s+(.+?)\s*#*$/);
    if (h1) {
      const remaining = [...lines.slice(0, i), ...lines.slice(i + 1)]
        .join('\n')
        .replace(/^\n+/, '')
        .trim();
      return {
        extractedTitle: h1[1].trim(),
        remainingBody: remaining,
      };
    }

    // 2. HTML <h1>Judul</h1>
    const htmlH1 = trimmed.match(/^<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>$/i);
    if (htmlH1) {
      const cleanTitle = htmlH1[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleanTitle) {
        const remaining = [...lines.slice(0, i), ...lines.slice(i + 1)]
          .join('\n')
          .replace(/^\n+/, '')
          .trim();
        return {
          extractedTitle: cleanTitle,
          remainingBody: remaining,
        };
      }
    }

    // 3. Setext H1 (Judul\n====)
    const nextTrimmed = lines[i + 1]?.trim() || '';
    if (/^={3,}$/.test(nextTrimmed) && !/^[-*+>#`]/.test(trimmed)) {
      const remaining = [...lines.slice(0, i), ...lines.slice(i + 2)]
        .join('\n')
        .replace(/^\n+/, '')
        .trim();
      return {
        extractedTitle: trimmed,
        remainingBody: remaining,
      };
    }

    break;
  }
  return { extractedTitle: '', remainingBody: contentMd };
}

function splitMarkdownDocuments(rawText: string): string[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  // 1. Explicit multi-article delimiter lines: ===ARTICLE===, <!-- ARTICLE -->, ---ARTICLE---
  const explicitDelimiterRe =
    /^[ \t]*(?:={3,}\s*ARTICLE\s*={3,}|<!--\s*ARTICLE\s*-->|-{3,}\s*ARTICLE\s*-{3,})[ \t]*$/gim;
  if (explicitDelimiterRe.test(normalized)) {
    return normalized
      .split(/^[ \t]*(?:={3,}\s*ARTICLE\s*={3,}|<!--\s*ARTICLE\s*-->|-{3,}\s*ARTICLE\s*-{3,})[ \t]*$/gim)
      .map((part) => part.trim())
      .filter(Boolean);
  }

  // 2. Multi-frontmatter document stream (`---\ntitle: ...\n---` appearing again later in the text)
  const fmStartPattern =
    /(?:^|\n)(---\s*\n(?=[\s\S]*?\b(?:title|slug|judul)\s*:)[\s\S]*?\n---\s*(?:\n|$))/gi;
  const matches = Array.from(normalized.matchAll(fmStartPattern));
  if (matches.length >= 2) {
    const docs: string[] = [];
    for (let i = 0; i < matches.length; i++) {
      const startIdx = matches[i].index ?? 0;
      const cleanStart =
        startIdx > 0 && normalized[startIdx] === '\n' ? startIdx + 1 : startIdx;
      const endIdx =
        i + 1 < matches.length ? matches[i + 1].index ?? normalized.length : normalized.length;
      const chunk = normalized.slice(cleanStart, endIdx).trim();
      if (chunk) docs.push(chunk);
    }
    if (docs.length > 0) return docs;
  }

  return [normalized];
}

function hasFrontmatterHeader(doc: string): boolean {
  return /^---\s*\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/.test(doc.trimStart());
}

function parseJsonSourceToCandidates(
  rawText: string,
  sourceName: string,
  en: boolean
): { fatalError?: string; candidates: RawCandidateArticle[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      fatalError: en
        ? `${sourceName}: Invalid JSON syntax (${msg}).`
        : `${sourceName}: Sintaks JSON tidak valid (${msg}).`,
      candidates: [],
    };
  }

  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.articles)) {
      list = obj.articles;
    } else if (Array.isArray(obj.notes)) {
      list = obj.notes;
    } else if (Array.isArray(obj.items)) {
      list = obj.items;
    } else if (Array.isArray(obj.posts)) {
      list = obj.posts;
    } else if (
      'title' in obj ||
      'judul' in obj ||
      'contentMd' in obj ||
      'content' in obj ||
      'body' in obj ||
      'markdown' in obj
    ) {
      list = [obj];
    } else {
      return {
        fatalError: en
          ? `${sourceName}: JSON object must either be a single article object (with title/contentMd) or contain an array under "articles", "notes", "items", or "posts".`
          : `${sourceName}: Objek JSON harus berupa 1 objek artikel (berisi title/contentMd) atau array di bawah properti "articles", "notes", "items", maupun "posts".`,
        candidates: [],
      };
    }
  } else {
    return {
      fatalError: en
        ? `${sourceName}: JSON root must be an array ([...]) or an object ({...}).`
        : `${sourceName}: Root JSON harus berupa array ([...]) atau objek ({...}).`,
      candidates: [],
    };
  }

  if (list.length === 0) {
    return {
      fatalError: en
        ? `${sourceName}: JSON array is empty (0 articles found).`
        : `${sourceName}: Array JSON kosong (0 artikel ditemukan).`,
      candidates: [],
    };
  }

  const candidates: RawCandidateArticle[] = list.map((entry, idx) => {
    const label = list.length > 1 ? `${sourceName} [#${idx + 1}]` : sourceName;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return {
        sourceName: label,
        sourceFormat: 'json',
        isInvalidRaw: true,
        rawError: en
          ? `Item #${idx + 1} is not a JSON object (found ${entry === null ? 'null' : typeof entry}).`
          : `Item ke-${idx + 1} bukan objek JSON (ditemukan ${entry === null ? 'null' : typeof entry}).`,
      };
    }

    const r = entry as Record<string, unknown>;
    return {
      sourceName: label,
      sourceFormat: 'json',
      id: r.id,
      slug: r.slug,
      title: r.title ?? r.judul ?? r.headline,
      summary: r.summary ?? r.metaDescription ?? r.description ?? r.excerpt ?? r.ringkasan,
      contentMd:
        r.contentMd ?? r.content ?? r.markdown ?? r.body ?? r.konten ?? r.isi,
      tags: r.tags ?? r.keywords ?? r.categories ?? r.label,
      status: r.status,
      author: r.author ?? r.penulis,
      createdAt: r.createdAt ?? r.publishedAt ?? r.date ?? r.tanggal,
      updatedAt: r.updatedAt,
      coverImage: r.coverImage ?? r.featuredImage ?? r.image ?? r.thumbnail,
      coverDisplayMode: r.coverDisplayMode,
    };
  });

  return { candidates };
}

function parseMarkdownSourceToCandidates(
  rawText: string,
  sourceName: string,
  fromFileName: string | undefined,
  en: boolean
): { fatalError?: string; candidates: RawCandidateArticle[] } {
  const docs = splitMarkdownDocuments(rawText);
  if (docs.length === 0) {
    return {
      fatalError: en
        ? `${sourceName}: Input is empty or contains only whitespace.`
        : `${sourceName}: Input kosong atau hanya berisi spasi.`,
      candidates: [],
    };
  }

  const fileSlugFallback = fromFileName
    ? fromFileName.replace(/\.(?:md|markdown|txt)$/i, '').trim()
    : '';

  const candidates: RawCandidateArticle[] = docs.map((doc, idx) => {
    const label = docs.length > 1 ? `${sourceName} [#${idx + 1}]` : sourceName;

    if (hasFrontmatterHeader(doc)) {
      // Parse with parseMarkdownWithFrontmatter using sentinel to know which fields were explicitly provided
      const parsed = parseMarkdownWithFrontmatter(doc, '__AUTO_SLUG_SENTINEL__', en);
      const fmBlockMatch = doc.trimStart().match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
      const fmRaw = fmBlockMatch?.[1] || '';
      const hasExplicitTitle = /(?:^|\n)\s*title\s*:/i.test(fmRaw);
      const hasExplicitSlug = /(?:^|\n)\s*slug\s*:/i.test(fmRaw);
      const hasExplicitSummary = /(?:^|\n)\s*summary\s*:/i.test(fmRaw);
      const hasExplicitTags = /(?:^|\n)\s*tags\s*:/i.test(fmRaw);
      const hasExplicitStatus = /(?:^|\n)\s*status\s*:/i.test(fmRaw);
      const hasExplicitAuthor = /(?:^|\n)\s*author\s*:/i.test(fmRaw);
      const hasExplicitCreatedAt = /(?:^|\n)\s*createdAt\s*:/i.test(fmRaw);
      const hasExplicitDate = /(?:^|\n)\s*date\s*:/i.test(fmRaw);

      // Extract raw date string separately so invalid dates don't get silently swallowed
      let rawDateValue: unknown = undefined;
      if (hasExplicitCreatedAt || hasExplicitDate) {
        const dMatch = fmRaw.match(/^(?:createdAt|date)\s*:\s*(.+)$/im);
        if (dMatch) {
          rawDateValue = dMatch[1].trim().replace(/^['"]|['"]$/g, '');
        }
      }

      let rawStatusValue: unknown = undefined;
      if (hasExplicitStatus) {
        const sMatch = fmRaw.match(/^status\s*:\s*(.+)$/im);
        if (sMatch) {
          rawStatusValue = sMatch[1].trim().replace(/^['"]|['"]$/g, '');
        }
      }

      let rawCoverDisplayMode: unknown = undefined;
      const cdmMatch = fmRaw.match(/^coverDisplayMode\s*:\s*(.+)$/im);
      if (cdmMatch) {
        rawCoverDisplayMode = cdmMatch[1].trim().replace(/^['"]|['"]$/g, '');
      }

      let rawTitleValue: unknown = hasExplicitTitle ? parsed.title : '';
      let rawBody = parsed.contentMd;
      if (!hasExplicitTitle) {
        const h1 = extractLeadingH1Title(rawBody);
        if (h1.extractedTitle) {
          rawTitleValue = h1.extractedTitle;
          rawBody = h1.remainingBody;
        } else if (docs.length === 1 && fileSlugFallback) {
          rawTitleValue = fileSlugFallback.replace(/[-_]+/g, ' ');
        }
      }

      return {
        sourceName: label,
        sourceFormat: 'markdown',
        id: hasExplicitSlug ? parsed.id : undefined,
        slug:
          hasExplicitSlug && parsed.slug !== '__auto_slug_sentinel__'
            ? parsed.slug
            : undefined,
        title: rawTitleValue,
        summary: hasExplicitSummary ? parsed.summary : undefined,
        contentMd: rawBody,
        tags: hasExplicitTags ? parsed.tags : undefined,
        status: hasExplicitStatus ? rawStatusValue : undefined,
        author: hasExplicitAuthor ? parsed.author : undefined,
        createdAt: rawDateValue,
        updatedAt: parsed.updatedAt,
        coverImage: parsed.coverImage,
        coverDisplayMode: rawCoverDisplayMode ?? parsed.coverDisplayMode,
      };
    }

    // Plain Markdown / TXT without frontmatter
    const h1 = extractLeadingH1Title(doc);
    const titleCandidate =
      h1.extractedTitle ||
      (docs.length === 1 && fileSlugFallback ? fileSlugFallback.replace(/[-_]+/g, ' ') : '');
    const bodyCandidate = h1.extractedTitle ? h1.remainingBody : doc;

    return {
      sourceName: label,
      sourceFormat: 'markdown',
      title: titleCandidate,
      contentMd: bodyCandidate,
    };
  });

  return { candidates };
}

function hasUnclosedLockedBlock(contentMd: string): boolean {
  const lines = String(contentMd || '').replace(/\r\n/g, '\n').split('\n');
  let insideLocked = false;
  for (const line of lines) {
    if (!insideLocked && /^:::locked(?:\{[^}]*\})?\s*$/.test(line.trim())) {
      insideLocked = true;
    } else if (insideLocked && /^:::\s*$/.test(line.trim())) {
      insideLocked = false;
    }
  }
  return insideLocked;
}

function normalizeTagList(rawTags: unknown): string[] {
  let list: string[] = [];
  if (Array.isArray(rawTags)) {
    list = rawTags.map((t) => String(t ?? ''));
  } else if (typeof rawTags === 'string') {
    list = rawTags.split(/[,;|]+/);
  }
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const raw of list) {
    const normalized = raw
      .trim()
      .replace(/^#+/, '')
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9-_]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }
  return clean.slice(0, 12);
}

function parseImportStatus(
  rawStatus: unknown,
  policy: ImportStatusPolicy,
  en: boolean
): { status: NoteStatus; defaulted: boolean; error?: string } {
  if (policy === 'published') {
    return { status: 'published', defaulted: rawStatus === undefined || rawStatus === '' };
  }
  if (policy === 'draft') {
    return { status: 'draft', defaulted: rawStatus === undefined || rawStatus === '' };
  }

  if (rawStatus === undefined || rawStatus === null || String(rawStatus).trim() === '') {
    return { status: 'published', defaulted: true };
  }
  const s = String(rawStatus).trim().toLowerCase();
  if (s === 'published' || s === 'publish' || s === 'public' || s === 'terbit') {
    return { status: 'published', defaulted: false };
  }
  if (s === 'draft' || s === 'draf' || s === 'private' || s === 'konsep') {
    return { status: 'draft', defaulted: false };
  }

  return {
    status: 'draft',
    defaulted: false,
    error: en
      ? `Unknown status "${String(rawStatus)}". Allowed values: "published" or "draft".`
      : `Nilai status tidak dikenal: "${String(rawStatus)}". Gunakan "published" atau "draft".`,
  };
}

function isSafeCoverUrl(url: string): boolean {
  const clean = url.trim();
  if (!clean) return true;
  if (/^https?:\/\//i.test(clean)) return true;
  if (/^\/(?!\/)/.test(clean)) return true;
  if (/^data:image\/(?:webp|jpeg|jpg|png|gif|avif);base64,/i.test(clean)) return true;
  return false;
}

function estimateUtf8ByteLength(str: string): number {
  try {
    return new TextEncoder().encode(str).length;
  } catch {
    return str.length * 2;
  }
}

export function parseAndVerifyImportInputs(
  inputs: ImportSourceInput[],
  existingNotes: Note[],
  siteConfig: DevLogConfig['site'] | undefined,
  options: ImportOptions
): ParseImportResult {
  const { en } = options;
  const fatalErrors: string[] = [];
  const fileErrors: FileValidationIssue[] = [];
  const allRawCandidates: RawCandidateArticle[] = [];

  if (!inputs || inputs.length === 0) {
    return {
      fatalErrors: [
        en
          ? 'No input data or files provided.'
          : 'Belum ada teks atau file artikel yang dimasukkan.',
      ],
      fileErrors: [],
      items: [],
      summaryStats: { total: 0, valid: 0, invalid: 0, overwriteCount: 0 },
    };
  }

  for (const inp of inputs) {
    const sourceName =
      inp.kind === 'file'
        ? inp.fileName
        : inp.sourceName || (en ? 'Pasted Input' : 'Input Teks');
    const raw = inp.rawText || '';

    if (!raw.trim()) {
      if (inp.kind === 'file') {
        fileErrors.push({
          fileName: inp.fileName,
          reason: en ? 'File contains only whitespace.' : 'Isi file kosong / hanya spasi.',
        });
      } else {
        fatalErrors.push(
          en ? 'Pasted input is empty.' : 'Kotak teks impor masih kosong.'
        );
      }
      continue;
    }

    let detectedFmt: 'json' | 'markdown' = 'markdown';
    if (options.format === 'json') {
      detectedFmt = 'json';
    } else if (options.format === 'markdown') {
      detectedFmt = 'markdown';
    } else {
      if (inp.kind === 'file' && inp.fileName.toLowerCase().endsWith('.json')) {
        detectedFmt = 'json';
      } else {
        const trimmed = raw.trimStart();
        if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
          detectedFmt = 'json';
        } else {
          detectedFmt = 'markdown';
        }
      }
    }

    if (detectedFmt === 'json') {
      const res = parseJsonSourceToCandidates(raw, sourceName, en);
      if (res.fatalError) {
        if (inp.kind === 'file') {
          fileErrors.push({ fileName: inp.fileName, reason: res.fatalError });
        } else {
          fatalErrors.push(res.fatalError);
        }
        continue;
      }
      allRawCandidates.push(...res.candidates);
    } else {
      const res = parseMarkdownSourceToCandidates(
        raw,
        sourceName,
        inp.kind === 'file' ? inp.fileName : undefined,
        en
      );
      if (res.fatalError) {
        if (inp.kind === 'file') {
          fileErrors.push({ fileName: inp.fileName, reason: res.fatalError });
        } else {
          fatalErrors.push(res.fatalError);
        }
        continue;
      }
      allRawCandidates.push(...res.candidates);
    }
  }

  const existingSlugSet = new Set(existingNotes.map((n) => n.slug.trim().toLowerCase()));
  const existingTagsPool = Array.from(
    new Set(existingNotes.flatMap((n) => n.tags || []))
  );
  const batchSlugMap = new Map<string, number>(); // slug -> first index (1-based)
  const baseNowMs = Date.now();

  const items: StagedImportItem[] = allRawCandidates.map((raw, zeroIdx) => {
    const index = zeroIdx + 1;
    const uid = `imp-${index}-${Math.random().toString(36).slice(2, 7)}`;
    const errors: string[] = [];
    const warnings: string[] = [];

    const autoApplied: ImportAutoAppliedFlags = {
      titleExtracted: false,
      titleFormatted: false,
      slugAuto: false,
      slugRenamed: false,
      tagsAuto: false,
      summaryAuto: false,
      dateAuto: false,
      authorAuto: false,
      statusDefaulted: false,
      contentFormatted: false,
      bodyH1Removed: false,
      bodyH1DemotedCount: 0,
    };

    if (raw.isInvalidRaw) {
      errors.push(
        raw.rawError ||
          (en ? 'Malformed article entry.' : 'Entri artikel tidak valid.')
      );
      const dummyNote: Note = {
        id: `invalid-${index}`,
        slug: `invalid-${index}`,
        title: en ? `Invalid Entry #${index}` : `Entri Tidak Valid #${index}`,
        summary: '',
        contentMd: '',
        tags: [],
        status: 'draft',
        hasLockedBlocks: false,
        lockedCount: 0,
        author: options.defaultAuthor || 'Developer Owner',
        readingTimeMin: 1,
        createdAt: new Date(baseNowMs).toISOString(),
        updatedAt: new Date(baseNowMs).toISOString(),
      };
      return {
        uid,
        index,
        sourceName: raw.sourceName,
        sourceFormat: raw.sourceFormat,
        selected: false,
        valid: false,
        willOverwrite: false,
        errors,
        warnings,
        autoApplied,
        note: dummyNote,
        hasInlineImages: false,
        needsHeroCover: false,
        execStatus: 'skipped',
      };
    }

    // 1. Resolve & Validate Content Body
    let contentMd =
      typeof raw.contentMd === 'string'
        ? raw.contentMd.replace(/\r\n/g, '\n').trim()
        : raw.contentMd === undefined || raw.contentMd === null
        ? ''
        : String(raw.contentMd).trim();

    if (!contentMd) {
      errors.push(
        en
          ? 'Article content (contentMd / body) is missing or empty.'
          : 'Konten artikel (contentMd / body) kosong atau tidak ditemukan.'
      );
    }

    // Extract title from leading H1 if title field was absent in JSON/Markdown
    let rawTitleStr =
      typeof raw.title === 'string'
        ? raw.title
        : raw.title === undefined || raw.title === null
        ? ''
        : String(raw.title);

    if (!rawTitleStr.trim() && contentMd) {
      const h1 = extractLeadingH1Title(contentMd);
      if (h1.extractedTitle) {
        rawTitleStr = h1.extractedTitle;
        contentMd = h1.remainingBody;
        autoApplied.titleExtracted = true;
      }
    }

    // Auto-format title
    const formattedTitleRes = formatAutoTitle(rawTitleStr, options.autoTitleFormat);
    const title = formattedTitleRes.title;
    if (formattedTitleRes.changed) {
      autoApplied.titleFormatted = true;
    }

    if (!title) {
      errors.push(
        en
          ? 'Article title is missing (no "title" field or # H1 heading found).'
          : 'Judul artikel tidak ditemukan (tambahkan properti "title" atau heading # H1).'
      );
    } else if (title.length < 3) {
      errors.push(
        en
          ? `Title "${title}" is too short (minimum 3 characters).`
          : `Judul "${title}" terlalu pendek (minimal 3 karakter).`
      );
    }

    // Apply safe smart-paste cleanup if enabled
    if (options.autoFormatContent && contentMd) {
      const detected = detectPasteSource(contentMd);
      // Only rewrite WhatsApp bold/italic syntax when source actually looks like WhatsApp chat;
      // otherwise preserve valid Markdown *italic* (which can also trigger TOC sub-points).
      const pasteMode = detected === 'whatsapp' ? 'auto' : 'ai';
      const cleaned = cleanAndFormatText(contentMd, pasteMode, {
        stripWaHeaders: detected === 'whatsapp',
        unwrapLines: false,
        en,
      });
      if (cleaned.changed && cleaned.output.trim()) {
        contentMd = cleaned.output.trim();
        autoApplied.contentFormatted = true;
      }
    }

    // Automatically remove duplicate leading H1 (# / <h1>) and demote any remaining body H1s to H2 (##)
    if (options.autoFixBodyH1 !== false && contentMd) {
      const h1Sanitized = sanitizeBodyHeadingsH1(contentMd, title);
      if (h1Sanitized.removedLeadingH1 || h1Sanitized.demotedCount > 0) {
        contentMd = h1Sanitized.contentMd;
        autoApplied.bodyH1Removed = h1Sanitized.removedLeadingH1;
        autoApplied.bodyH1DemotedCount = h1Sanitized.demotedCount;

        if (h1Sanitized.removedLeadingH1) {
          warnings.push(
            en
              ? 'Removed duplicate H1 (# / <h1>) heading matching the title at top of body (only 1 H1 is allowed per article).'
              : 'Otomatis menghapus 1 heading H1 (# / <h1>) duplikat di awal isi karena tag H1 utama dibuat otomatis dari judul artikel.'
          );
        }
        if (h1Sanitized.demotedCount > 0) {
          warnings.push(
            en
              ? `Converted ${h1Sanitized.demotedCount} body H1 (# / <h1>) heading(s) to H2 (##) for valid single-H1 SEO structure.`
              : `Otomatis mengubah ${h1Sanitized.demotedCount} heading H1 (# / <h1>) di dalam isi artikel menjadi H2 (##) agar struktur SEO tetap 1 H1.`
          );
        }
      }
    }

    const nonWsLen = contentMd.replace(/\s+/g, '').length;
    if (contentMd && nonWsLen < MIN_CONTENT_NON_WS_CHARS) {
      errors.push(
        en
          ? `Content is too short (${nonWsLen} chars; minimum ${MIN_CONTENT_NON_WS_CHARS} non-space characters).`
          : `Konten terlalu pendek (${nonWsLen} karakter; minimal ${MIN_CONTENT_NON_WS_CHARS} karakter non-spasi).`
      );
    }

    if (contentMd && hasUnclosedLockedBlock(contentMd)) {
      errors.push(
        en
          ? 'Malformed encryption block: found :::locked{...} opener without closing ::: line.'
          : 'Blok enkripsi rusak: ditemukan pembuka :::locked{...} tanpa penutup :::.'
      );
    }

    // 2. Resolve & Validate Slug + Duplicate Policy
    const rawSlugProvided =
      typeof raw.slug === 'string' ? raw.slug.trim() : '';
    let candidateSlug = '';

    if (rawSlugProvided) {
      candidateSlug = sanitizeSlug(rawSlugProvided).slice(0, MAX_SLUG_LEN).replace(/-+$/g, '');
      if (!candidateSlug || !/^[a-z0-9]/.test(candidateSlug)) {
        errors.push(
          en
            ? `Provided slug "${rawSlugProvided}" contains no valid alphanumeric URL characters.`
            : `Slug "${rawSlugProvided}" tidak valid (harus memuat huruf/angka a-z atau 0-9).`
        );
      }
    } else if (title) {
      candidateSlug = slugifyTitle(title).slice(0, MAX_SLUG_LEN).replace(/-+$/g, '');
      autoApplied.slugAuto = true;
    }

    if (candidateSlug && (RESERVED_SEO_SLUGS as ReadonlySet<string>).has(candidateSlug)) {
      if (rawSlugProvided) {
        errors.push(
          en
            ? `Slug "/${candidateSlug}" is a reserved system route and cannot be used.`
            : `Slug "/${candidateSlug}" adalah rute sistem terproteksi dan tidak dapat digunakan.`
        );
      } else {
        candidateSlug = `${candidateSlug.slice(0, MAX_SLUG_LEN - 5)}-note`;
        autoApplied.slugRenamed = true;
      }
    }

    let willOverwrite = false;
    if (candidateSlug && errors.length === 0) {
      const firstBatchIdx = batchSlugMap.get(candidateSlug);
      const existsInDb = existingSlugSet.has(candidateSlug);

      if (firstBatchIdx !== undefined || existsInDb) {
        if (options.duplicatePolicy === 'skip') {
          if (firstBatchIdx !== undefined) {
            errors.push(
              en
                ? `Duplicate slug "/${candidateSlug}" already appeared earlier in this import queue (item #${firstBatchIdx}).`
                : `Duplikat slug "/${candidateSlug}" sudah muncul di antrean impor baris #${firstBatchIdx}.`
            );
          } else {
            errors.push(
              en
                ? `Slug "/${candidateSlug}" already exists in the database (duplicate policy: Skip).`
                : `Slug "/${candidateSlug}" sudah ada di database (kebijakan duplikat: Lewati).`
            );
          }
        } else if (options.duplicatePolicy === 'rename') {
          const baseSlug = candidateSlug.slice(0, MAX_SLUG_LEN - 6).replace(/-+$/g, '');
          let suffix = 2;
          let renamed = `${baseSlug}-${suffix}`;
          while (
            existingSlugSet.has(renamed) ||
            batchSlugMap.has(renamed) ||
            (RESERVED_SEO_SLUGS as ReadonlySet<string>).has(renamed)
          ) {
            suffix += 1;
            renamed = `${baseSlug}-${suffix}`;
          }
          warnings.push(
            en
              ? `Slug renamed from "/${candidateSlug}" to "/${renamed}" to avoid collision.`
              : `Slug otomatis diubah dari "/${candidateSlug}" ke "/${renamed}" agar tidak bentrok.`
          );
          candidateSlug = renamed;
          autoApplied.slugRenamed = true;
        } else if (options.duplicatePolicy === 'overwrite') {
          if (firstBatchIdx !== undefined) {
            errors.push(
              en
                ? `Duplicate slug "/${candidateSlug}" appears twice inside this import batch (item #${firstBatchIdx}).`
                : `Duplikat slug "/${candidateSlug}" muncul dua kali di dalam batch impor yang sama (baris #${firstBatchIdx}).`
            );
          } else {
            willOverwrite = true;
            warnings.push(
              en
                ? `Will overwrite existing note "/${candidateSlug}" in database.`
                : `Akan menimpa artikel lama "/${candidateSlug}" di database.`
            );
          }
        }
      }
    }

    if (candidateSlug && !isValidSeoSlug(candidateSlug) && errors.length === 0) {
      errors.push(
        en
          ? `Normalized slug "/${candidateSlug}" failed SEO URL validation.`
          : `Slug "/${candidateSlug}" gagal validasi format URL SEO.`
      );
    }

    // Reserve slug in batch map only if valid so far
    if (candidateSlug && errors.length === 0 && !batchSlugMap.has(candidateSlug)) {
      batchSlugMap.set(candidateSlug, index);
    }

    // 3. Status Resolution
    const statusRes = parseImportStatus(raw.status, options.statusPolicy, en);
    if (statusRes.error) {
      errors.push(statusRes.error);
    }
    if (statusRes.defaulted) {
      autoApplied.statusDefaulted = true;
    }

    // 4. Tags (Manual or Smart Auto-Tags)
    let finalTags = normalizeTagList(raw.tags);
    if (finalTags.length === 0 && options.autoGenerateTags && (title || contentMd)) {
      const mergedPool = Array.from(new Set([...existingTagsPool, ...finalTags]));
      finalTags = suggestSmartTagsFromContent(title, contentMd, 3, mergedPool, en);
      if (finalTags.length > 0) {
        autoApplied.tagsAuto = true;
      }
    }

    // 5. Meta Description / Auto Summary
    let finalSummary =
      typeof raw.summary === 'string'
        ? raw.summary.replace(/\s+/g, ' ').trim().slice(0, 320)
        : '';
    if (!finalSummary && options.autoGenerateSummary && contentMd) {
      finalSummary = extractPublicExcerpt(contentMd, 158);
      if (finalSummary) {
        autoApplied.summaryAuto = true;
      }
    }

    // 6. Dates (Staggered auto-timestamps in batch so newest sort order stays clean)
    const staggeredIso = new Date(baseNowMs - zeroIdx * 1000).toISOString();
    let createdAtIso = staggeredIso;
    if (raw.createdAt !== undefined && raw.createdAt !== null && String(raw.createdAt).trim() !== '') {
      const rawDateStr = String(raw.createdAt).trim();
      const parsedTs = Date.parse(rawDateStr);
      if (Number.isNaN(parsedTs)) {
        errors.push(
          en
            ? `Invalid createdAt date format: "${rawDateStr}". Use ISO 8601 (e.g. 2026-12-10T09:00:00Z) or YYYY-MM-DD.`
            : `Format tanggal createdAt tidak valid: "${rawDateStr}". Gunakan ISO 8601 atau YYYY-MM-DD.`
        );
      } else {
        createdAtIso = new Date(parsedTs).toISOString();
      }
    } else {
      autoApplied.dateAuto = true;
    }

    let updatedAtIso = staggeredIso;
    if (raw.updatedAt !== undefined && raw.updatedAt !== null && String(raw.updatedAt).trim() !== '') {
      const parsedUpTs = Date.parse(String(raw.updatedAt).trim());
      if (!Number.isNaN(parsedUpTs)) {
        updatedAtIso = new Date(parsedUpTs).toISOString();
      }
    } else if (!autoApplied.dateAuto) {
      updatedAtIso = createdAtIso;
    }

    // 7. Author
    const rawAuthorStr =
      typeof raw.author === 'string' ? raw.author.trim().slice(0, 120) : '';
    const finalAuthor =
      rawAuthorStr || options.defaultAuthor.trim() || siteConfig?.author?.trim() || 'Developer Owner';
    if (!rawAuthorStr) {
      autoApplied.authorAuto = true;
    }

    // 8. Cover Image & Display Mode
    const rawCoverStr =
      typeof raw.coverImage === 'string' ? raw.coverImage.trim() : '';
    if (rawCoverStr && !isSafeCoverUrl(rawCoverStr)) {
      errors.push(
        en
          ? `Unsafe or unsupported coverImage URL ("${rawCoverStr.slice(0, 60)}"). Must start with https://, http://, /, or data:image/.`
          : `URL coverImage tidak valid/aman ("${rawCoverStr.slice(0, 60)}"). Gunakan https://, http://, /, atau data:image/.`
      );
    }

    const inlineImages = extractPublicImages(contentMd);
    const hasInlineImages = inlineImages.length > 0;
    const lockedCount = countLockedBlocks(contentMd);
    const readingTimeMin = calculateReadingTime(contentMd);

    const willGenerateHero =
      !rawCoverStr &&
      (options.autoCoverMode === 'all-missing' ||
        (options.autoCoverMode === 'missing-inline' && !hasInlineImages));

    const explicitDisplayMode =
      raw.coverDisplayMode === 'card-og-only' || raw.coverDisplayMode === 'poster'
        ? raw.coverDisplayMode
        : undefined;
    const computedDisplayMode =
      explicitDisplayMode || (hasInlineImages ? 'card-og-only' : 'poster');

    const finalId =
      typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : candidateSlug || `import-${index}`;

    const candidateNote: Note = {
      id: finalId,
      slug: candidateSlug || `invalid-${index}`,
      title: title || (en ? `Untitled #${index}` : `Tanpa Judul #${index}`),
      summary: finalSummary,
      contentMd,
      tags: finalTags,
      status: statusRes.status,
      hasLockedBlocks: lockedCount > 0,
      lockedCount,
      coverImage: rawCoverStr || undefined,
      coverDisplayMode: computedDisplayMode,
      author: finalAuthor,
      readingTimeMin,
      createdAt: createdAtIso,
      updatedAt: updatedAtIso,
    };

    // 9. Payload Byte Limit Guard (Worker POST /api/notes has 1 MB JSON body limit)
    const approxBytes = estimateUtf8ByteLength(JSON.stringify(candidateNote));
    if (approxBytes > MAX_NOTE_PAYLOAD_SAFE_BYTES) {
      const kb = Math.round(approxBytes / 1024);
      errors.push(
        en
          ? `Article payload (${kb} KB) exceeds safe 920 KB limit per note.`
          : `Ukuran payload artikel (${kb} KB) melebihi batas aman 920 KB per catatan.`
      );
    }

    const valid = errors.length === 0;

    return {
      uid,
      index,
      sourceName: raw.sourceName,
      sourceFormat: raw.sourceFormat,
      selected: valid,
      valid,
      willOverwrite: valid && willOverwrite,
      errors,
      warnings,
      autoApplied,
      note: candidateNote,
      hasInlineImages,
      needsHeroCover: valid && willGenerateHero,
      execStatus: valid ? 'pending' : 'skipped',
    };
  });

  const validCount = items.filter((i) => i.valid).length;
  const overwriteCount = items.filter((i) => i.valid && i.willOverwrite).length;

  return {
    fatalErrors,
    fileErrors,
    items,
    summaryStats: {
      total: items.length,
      valid: validCount,
      invalid: items.length - validCount,
      overwriteCount,
    },
  };
}

export interface BatchRunCallbacks {
  onItemUpdate: (
    uid: string,
    patch: Partial<Pick<StagedImportItem, 'execStatus' | 'execMessage' | 'generatedCoverUrl'>>
  ) => void;
  onProgress: (progress: {
    processed: number;
    total: number;
    succeeded: number;
    failed: number;
  }) => void;
  getControlSignal: () => 'run' | 'pause' | 'stop';
}

export interface BatchRunResult {
  succeededNotes: Note[];
  failedCount: number;
  stoppedByUser: boolean;
  pausedByUser: boolean;
  remainingPending: number;
}

export async function runStagedImportBatch(
  stagedItems: StagedImportItem[],
  options: ImportOptions,
  storage: StorageAdapter,
  siteConfig: DevLogConfig['site'] | undefined,
  isDark: boolean,
  callbacks: BatchRunCallbacks
): Promise<BatchRunResult> {
  const { en } = options;
  const queue = stagedItems.filter(
    (it) => it.valid && it.selected && (it.execStatus === 'pending' || it.execStatus === 'failed')
  );

  const stageLimit =
    options.batchChunkSize > 0 ? Math.min(queue.length, options.batchChunkSize) : queue.length;
  const targetBatch = queue.slice(0, stageLimit);

  const succeededNotes: Note[] = [];
  let failedCount = 0;
  let processed = 0;
  let stoppedByUser = false;
  let pausedByUser = false;

  for (const item of targetBatch) {
    const signal = callbacks.getControlSignal();
    if (signal === 'stop') {
      stoppedByUser = true;
      break;
    }
    if (signal === 'pause') {
      pausedByUser = true;
      break;
    }

    callbacks.onItemUpdate(item.uid, {
      execStatus: 'running',
      execMessage: item.needsHeroCover
        ? en
          ? 'Generating Square Hero Cover & saving...'
          : 'Membuat Cover Hero & menyimpan...'
        : en
        ? 'Saving article...'
        : 'Menyimpan artikel...',
    });

    try {
      let noteToSave: Note = { ...item.note };
      let uploadedCoverUrl: string | undefined;

      if (item.needsHeroCover) {
        const compressed = await generateHeroSquareCover({
          title: noteToSave.title,
          summary:
            noteToSave.summary ||
            extractPublicExcerpt(noteToSave.contentMd, 115) ||
            '',
          tags: noteToSave.tags,
          author: noteToSave.author,
          dateIso: noteToSave.createdAt,
          siteTitle: siteConfig?.title || 'Mind Log',
          siteBaseUrl: siteConfig?.baseUrl || '',
          heroStyle: siteConfig?.heroStyle || 'default',
          heroFont: siteConfig?.heroFont || 'auto',
          heroAccentOverride: siteConfig?.heroAccentOverride,
          paletteId: siteConfig?.palette || 'professional',
          bgMode: isDark ? 'dark' : siteConfig?.paletteMode || 'light',
          language: options.language,
          readingTimeMin: noteToSave.readingTimeMin,
          size: options.coverResolution,
        });

        uploadedCoverUrl = await storage.uploadImage(compressed);
        noteToSave = {
          ...noteToSave,
          coverImage: uploadedCoverUrl,
          coverDisplayMode: item.hasInlineImages ? 'card-og-only' : 'poster',
        };
      }

      const savedNote = await storage.saveNote(noteToSave);
      succeededNotes.push(savedNote);
      callbacks.onItemUpdate(item.uid, {
        execStatus: 'success',
        generatedCoverUrl: uploadedCoverUrl,
        execMessage: uploadedCoverUrl
          ? en
            ? 'Imported + Square Cover'
            : 'Berhasil + Cover Hero'
          : en
          ? 'Imported'
          : 'Berhasil diimpor',
      });
    } catch (err) {
      failedCount += 1;
      const reason =
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to persist article to storage.'
          : 'Gagal menyimpan artikel ke database.';
      callbacks.onItemUpdate(item.uid, {
        execStatus: 'failed',
        execMessage: reason,
      });
    }

    processed += 1;
    callbacks.onProgress({
      processed,
      total: targetBatch.length,
      succeeded: succeededNotes.length,
      failed: failedCount,
    });

    // Brief micro-yield to keep UI responsive & avoid hammering API/browser main thread on 100-item runs
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }

  const remainingPending = Math.max(0, queue.length - processed);

  return {
    succeededNotes,
    failedCount,
    stoppedByUser,
    pausedByUser,
    remainingPending,
  };
}
