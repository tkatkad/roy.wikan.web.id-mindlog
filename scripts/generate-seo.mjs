#!/usr/bin/env node
/**
 * Skrip build-time untuk menghasilkan:
 *   1. public/sitemap.xml & public/robots.txt (serta dist/sitemap.xml & dist/robots.txt)
 *   2. Menyuntikkan Open Graph, Article meta, Twitter Cards, WhatsApp Social Hook,
 *      Featured Image & Schema.org JSON-LD ke dist/index.html
 *   3. Pre-render file statis HTTP 200 OK di dist/note/<slug>/index.html & halaman publik
 *      untuk GitHub Pages (Mode A) maupun fallback statis di Cloudflare Pages (Mode B).
 */
import fs from 'fs';
import path from 'path';

const rootDir = process.cwd();
const notesDir = path.join(rootDir, 'content', 'notes');
const publicDir = path.join(rootDir, 'public');
const distDir = path.join(rootDir, 'dist');

function readDevlogConfig() {
  const candidates = [
    path.join(distDir, 'config.js'),
    path.join(publicDir, 'config.js'),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    try {
      const raw = fs.readFileSync(file, 'utf8');
      const match = raw.match(/window\.DEVLOG_CONFIG\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
      if (match?.[1]) {
        return JSON.parse(match[1]);
      }
    } catch {
      // Abaikan error parsing dan lanjut kandidat berikutnya
    }
  }
  return {};
}

function stripLockedMarkdown(md) {
  return String(md || '')
    .replace(/^:::(?:locked|widget|sh|tp|shopee)(?:\{[^}]*\})?\s*\n[\s\S]*?^(?::::)\s*$/gm, '')
    .replace(/^:::(?:sh|tp|shopee)(?:\{[^}]*\})?\s*:::\s*$/gm, '')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{]|_{3,})[^\n]*_{3,}[ \t]*$/gim, '')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{])[^\n]*\n[\s\S]*?^(?::::|___+)[ \t]*$/gim, '');
}

function stripOuterQuotes(val) {
  let clean = String(val || '')
    .replace(/<[^>]+>/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  while (
    clean.length >= 2 &&
    ((clean.startsWith('"') && clean.endsWith('"')) ||
      (clean.startsWith("'") && clean.endsWith("'")) ||
      (clean.startsWith('“') && clean.endsWith('”')) ||
      (clean.startsWith('‘') && clean.endsWith('’')))
  ) {
    clean = clean.slice(1, -1).trim();
  }
  return clean;
}

function clampSentence(text, maxLen) {
  const clean = stripOuterQuotes(text);
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, Math.max(12, maxLen - 1));
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLen * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?\-"'“”‘’]+$/, '')}…`;
}

function slugifyTocTitle(title) {
  const cleaned = String(title || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned.length <= 80) return cleaned;
  const sliced = cleaned.slice(0, 80);
  const lastHyphen = sliced.lastIndexOf('-');
  return (lastHyphen >= 40 ? sliced.slice(0, lastHyphen) : sliced).replace(/-+$/g, '');
}

function clampTocTitleRtrim(raw, maxLen) {
  const clean = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;
  const limit = Math.max(16, maxLen - 1);
  const sliced = clean.slice(0, limit).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const wordBounded = lastSpace >= Math.floor(limit * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  const rtrimmed = wordBounded.replace(/[\s.,;:!?/\\\-–—([{"'`‘“]+$/u, '').trimEnd();
  return `${rtrimmed || sliced.trimEnd()}…`;
}

function cleanInlineMdForToc(raw) {
  return String(raw || '')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[*_~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasLeadInColonForToc(raw) {
  const rtrimmed = String(raw || '').replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return withoutUrlsAndTimes.includes(':');
}

function endsWithLeadInColonForToc(raw) {
  const rtrimmed = String(raw || '').replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return /:\s*$/.test(withoutUrlsAndTimes);
}

function extractEmphasizedSubPointFromMdLine(trimmedLine) {
  const line = String(trimmedLine || '').trim();
  if (!line) return null;

  let tag = null;
  let innerRaw = '';
  let colonOutside = false;

  if (/^<(?:b|strong|em)(?:\s|>)/i.test(line)) {
    const m = line.match(/^<(b|strong|em)(?:\s[^>]*)?>([\s\S]*?)<\/\1>(?:\s*(:))?/i);
    if (!m) return null;
    tag = m[1].toLowerCase();
    innerRaw = m[2];
    colonOutside = Boolean(m[3]);
  } else if (/^(?:\*\*\*|___)/.test(line)) {
    const m = line.match(/^(\*\*\*|___)(?!\s)([^\n]+?)\1(?:\s*(:))?/);
    if (!m || /\s$/.test(m[2])) return null;
    tag = 'em';
    innerRaw = m[2];
    colonOutside = Boolean(m[3]);
  } else if (/^(?:\*\*|__)/.test(line)) {
    const m = line.startsWith('**')
      ? line.match(/^\*\*(?!\s)([^\n]+?)\*\*(?!\*)(?:\s*(:))?/)
      : line.match(/^__(?!\s)([^\n]+?)__(?!_)(?:\s*(:))?/);
    if (!m || /\s$/.test(m[1])) return null;
    tag = 'strong';
    innerRaw = m[1];
    colonOutside = Boolean(m[2]);
  } else if (/^(?:\*|_)/.test(line)) {
    const m = line.startsWith('*')
      ? line.match(/^\*(?!\s)((?:\*\*[^\n]+?\*\*|[^\n*])+?)\*(?!\*)(?:\s*(:))?/)
      : line.match(/^_(?!\s)((?:__[^\n]+?__|[^\n_])+?)_(?!_)(?:\s*(:))?/);
    if (!m || /\s$/.test(m[1])) return null;
    tag = 'em';
    innerRaw = m[1];
    colonOutside = Boolean(m[2]);
  }

  if (!tag || !innerRaw) return null;
  const cleanText = cleanInlineMdForToc(innerRaw);
  if (!cleanText) return null;

  const withoutUrlsAndTimes = cleanText
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  const colonInside = /:\s*$/.test(withoutUrlsAndTimes);
  if (!colonInside && !colonOutside) return null;

  const seed = cleanText.replace(/[:\s]+$/u, '').trimEnd();
  if (!seed || seed.length > 140) return null;
  return { tag, seed };
}

function extractPublicTocItemsForSeo(contentMd) {
  const publicMd = stripLockedMarkdown(contentMd).replace(/\r\n/g, '\n');
  if (!publicMd) return [];
  const lines = publicMd.split('\n');
  const blocks = [];
  let inCodeFence = false;
  let quoteBuf = [];
  let paraBuf = [];
  let inUl = false;
  let inNestedSublist = false;
  let ulDirectLis = [];

  const flushQuoteBlock = () => {
    if (quoteBuf.length === 0) return;
    blocks.push({ type: 'quote', lines: quoteBuf });
    quoteBuf = [];
  };

  const flushParaBlock = () => {
    if (paraBuf.length === 0) return;
    blocks.push({ type: 'para', lines: paraBuf });
    paraBuf = [];
  };

  const flushUlBlock = () => {
    if (!inUl) return;
    if (ulDirectLis.length > 0) {
      blocks.push({ type: 'ul', directLis: ulDirectLis });
    }
    inUl = false;
    inNestedSublist = false;
    ulDirectLis = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^(?:```|~~~)/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      flushQuoteBlock();
      inCodeFence = !inCodeFence;
      blocks.push({ type: 'other' });
      continue;
    }
    if (inCodeFence) continue;

    if (!trimmed) {
      flushQuoteBlock();
      flushParaBlock();
      if (inUl) {
        inNestedSublist = false;
      }
      continue;
    }

    if (trimmed.startsWith('>')) {
      flushUlBlock();
      flushParaBlock();
      const qContent = trimmed.replace(/^>\s?/, '').trim();
      if (qContent) quoteBuf.push(qContent);
      continue;
    }
    flushQuoteBlock();

    const hMatch = trimmed.match(/^(#{2,6})\s+(.+?)\s*#*$/);
    if (hMatch) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({
        type: 'heading',
        depth: Math.max(0, Math.min(4, hMatch[1].length - 2)),
        tag: `h${hMatch[1].length}`,
        raw: hMatch[2],
      });
      continue;
    }

    if (/^(?:[-*_]\s*){3,}$/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'hr' });
      continue;
    }

    if (/^#\s+/.test(trimmed) || /^\|/.test(trimmed)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'other' });
      continue;
    }

    const isBulletLine = /^ {0,3}[-*+]\s+(.+)$/.test(line);
    const nestedBulletOrOl = /^ {2,}(?:[-*+]|\d+\.)\s+/.test(line);

    if (inUl) {
      if (nestedBulletOrOl) {
        inNestedSublist = true;
        continue;
      }
      const topLiMatch = line.match(/^ {0,1}[-*+]\s+(.+)$/);
      if (topLiMatch) {
        inNestedSublist = false;
        ulDirectLis.push(topLiMatch[1].trim());
        continue;
      }
      if (/^ {2,}\S/.test(line) && ulDirectLis.length > 0 && !inNestedSublist) {
        ulDirectLis[ulDirectLis.length - 1] = `${ulDirectLis[ulDirectLis.length - 1]} ${trimmed}`;
        continue;
      }
      flushUlBlock();
    }

    if (!inUl && isBulletLine) {
      flushParaBlock();
      const liMatch = line.match(/^ {0,3}[-*+]\s+(.+)$/);
      if (liMatch) {
        inUl = true;
        inNestedSublist = false;
        ulDirectLis = [liMatch[1].trim()];
        continue;
      }
    }

    if (/^ {0,3}\d+\.\s+/.test(line)) {
      flushUlBlock();
      flushParaBlock();
      blocks.push({ type: 'other' });
      continue;
    }

    paraBuf.push(trimmed);
  }

  flushUlBlock();
  flushParaBlock();
  flushQuoteBlock();

  const usedIds = new Set();
  const items = [];
  let currentHeadingDepth = 0;
  let hasHeadingSeen = false;
  let activeLeadInLevel = null;

  const allocUniqueId = (baseId) => {
    let uniqueId = baseId;
    let suffix = 2;
    while (usedIds.has(uniqueId)) {
      uniqueId = `${baseId}-${suffix++}`;
    }
    usedIds.add(uniqueId);
    return uniqueId;
  };

  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];

    if (block.type === 'hr') {
      activeLeadInLevel = null;
      continue;
    }

    if (block.type === 'quote') {
      const rawText = cleanInlineMdForToc(block.lines.join(' '));
      if (!rawText) continue;
      const text = clampTocTitleRtrim(rawText, 64);
      if (!text) continue;
      activeLeadInLevel = null;
      const slugged = slugifyTocTitle(rawText.split(/\s+/).slice(0, 7).join(' '));
      const baseId = slugged ? `quote-${slugged}` : `quote-${items.length + 1}`;
      const uniqueId = allocUniqueId(baseId);
      items.push({
        id: uniqueId,
        text,
        tag: 'blockquote',
        level: Math.min(2, currentHeadingDepth),
        isQuote: true,
      });
      continue;
    }

    if (block.type === 'heading') {
      const rawText = cleanInlineMdForToc(block.raw);
      if (!rawText) continue;
      const text = clampTocTitleRtrim(rawText, 72);
      if (!text) continue;
      activeLeadInLevel = null;
      const uniqueId = allocUniqueId(slugifyTocTitle(rawText) || `section-${items.length + 1}`);
      currentHeadingDepth = block.depth;
      hasHeadingSeen = true;
      items.push({
        id: uniqueId,
        text,
        tag: block.tag,
        level: block.depth,
        isQuote: false,
      });
      continue;
    }

    if (block.type === 'para') {
      const subPoints = block.lines.map((ln) => extractEmphasizedSubPointFromMdLine(ln));
      const hasSubPoints = subPoints.some(Boolean);
      const nextBlock = blocks[i + 1];

      if (!hasSubPoints && nextBlock && nextBlock.type === 'ul') {
        const joinedP = cleanInlineMdForToc(block.lines.join(' '));
        if (joinedP && hasLeadInColonForToc(joinedP)) {
          const rtrimmedP = joinedP.replace(/[:\s]+$/u, '').trimEnd() || joinedP;
          const pText = clampTocTitleRtrim(rtrimmedP, 72);
          if (pText) {
            const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
            const pSlug = slugifyTocTitle(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
            const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
            items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });

            const liLevel = Math.min(4, pLevel + 1);
            for (const rawLi of nextBlock.directLis) {
              const cleanLi = cleanInlineMdForToc(rawLi);
              if (!cleanLi) continue;
              const rtrimmedLi = cleanLi.replace(/[:\s]+$/u, '').trimEnd() || cleanLi;
              const liText = clampTocTitleRtrim(rtrimmedLi, 64);
              if (!liText) continue;
              const liSlug = slugifyTocTitle(rtrimmedLi.split(/\s+/).slice(0, 7).join(' '));
              const liId = allocUniqueId(liSlug || `item-${items.length + 1}`);
              items.push({ id: liId, text: liText, tag: 'li', level: liLevel, isQuote: false });
            }
            activeLeadInLevel = null;
            i += 1;
          }
        }
        continue;
      }

      if (!hasSubPoints && nextBlock && nextBlock.type === 'para') {
        const joinedP = cleanInlineMdForToc(block.lines.join(' '));
        if (
          joinedP &&
          endsWithLeadInColonForToc(joinedP) &&
          nextBlock.lines.length > 0 &&
          extractEmphasizedSubPointFromMdLine(nextBlock.lines[0])
        ) {
          const rtrimmedP = joinedP.replace(/[:\s]+$/u, '').trimEnd() || joinedP;
          const pText = clampTocTitleRtrim(rtrimmedP, 72);
          if (pText) {
            const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
            const pSlug = slugifyTocTitle(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
            const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
            items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });
            activeLeadInLevel = pLevel;
          }
        }
        continue;
      }

      if (hasSubPoints) {
        for (let lIdx = 0; lIdx < block.lines.length; lIdx += 1) {
          const sub = subPoints[lIdx];
          if (lIdx === 0 && !sub && block.lines.length > 1 && subPoints[1]) {
            const firstLineText = cleanInlineMdForToc(block.lines[0]);
            if (firstLineText && endsWithLeadInColonForToc(firstLineText)) {
              const rtrimmedP = firstLineText.replace(/[:\s]+$/u, '').trimEnd() || firstLineText;
              const pText = clampTocTitleRtrim(rtrimmedP, 72);
              if (pText) {
                const pLevel = hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0;
                const pSlug = slugifyTocTitle(rtrimmedP.split(/\s+/).slice(0, 8).join(' '));
                const pId = allocUniqueId(pSlug || `section-${items.length + 1}`);
                items.push({ id: pId, text: pText, tag: 'p', level: pLevel, isQuote: false });
                activeLeadInLevel = pLevel;
              }
            }
          }

          if (sub) {
            const subLevel =
              activeLeadInLevel !== null
                ? Math.min(4, activeLeadInLevel + 1)
                : hasHeadingSeen
                ? Math.min(4, currentHeadingDepth + 1)
                : 0;
            const subText = clampTocTitleRtrim(sub.seed, 64);
            if (!subText) continue;
            const subSlug = slugifyTocTitle(sub.seed.split(/\s+/).slice(0, 7).join(' '));
            const subId = allocUniqueId(subSlug || `item-${items.length + 1}`);
            items.push({
              id: subId,
              text: subText,
              tag: sub.tag,
              level: subLevel,
              isQuote: false,
            });
          }
        }
      }
    }
  }

  return items;
}

function markdownToSnippet(md, maxLen = 190) {
  const plain = stripLockedMarkdown(md)
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '';
  return clampSentence(plain, maxLen);
}

function extractFirstPublicImage(contentMd) {
  const publicMd = stripLockedMarkdown(contentMd);
  if (!publicMd) return '';
  const mdImgRegex = /!\[[^\]]*\]\(([^)\s]+)(?:\s+["'][^"']*["'])?\)/g;
  let m;
  while ((m = mdImgRegex.exec(publicMd)) !== null) {
    const candidate = String(m[1] || '').trim();
    if (candidate && !candidate.startsWith('data:')) return candidate;
  }
  const htmlImgRegex = /<img[^>]+src=["']([^"']+)["']/gi;
  while ((m = htmlImgRegex.exec(publicMd)) !== null) {
    const candidate = String(m[1] || '').trim();
    if (candidate && !candidate.startsWith('data:')) return candidate;
  }
  return '';
}

function inferImageMimeType(url) {
  const clean = String(url || '').split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

function inferSquareDimFromUrl(url, fallbackIfFrontpage = false) {
  const clean = String(url || '').trim();
  if (!clean) return null;
  const m = clean.match(/(?:frontpage-hero|hero-cover)-(\d{3,4})-/);
  if (m?.[1]) {
    const dim = Number(m[1]);
    if (dim === 540 || dim === 720 || dim === 1080) return dim;
  }
  return fallbackIfFrontpage ? 1080 : null;
}

function parseMeta(raw, fallbackSlug) {
  const normalized = raw.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return {
      slug: fallbackSlug,
      title: fallbackSlug,
      summary: '',
      contentMd: normalized,
      tags: [],
      coverImage: '',
      author: '',
      readingTimeMin: 1,
      status: 'published',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
  const meta = {};
  for (const line of match[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (kv) {
      meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
    }
  }

  let tags = [];
  if (meta.tags) {
    try {
      const parsed = JSON.parse(meta.tags);
      if (Array.isArray(parsed)) tags = parsed.map((t) => String(t));
    } catch {
      tags = meta.tags
        .replace(/^\[|\]$/g, '')
        .split(',')
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean);
    }
  }

  return {
    slug: meta.slug || fallbackSlug,
    title: meta.title || fallbackSlug,
    summary: meta.summary || '',
    contentMd: match[2] || '',
    tags,
    coverImage: meta.coverImage || '',
    author: meta.author || '',
    readingTimeMin: Math.max(1, Number(meta.readingTimeMin || 1)),
    status: meta.status || 'published',
    createdAt: meta.createdAt || meta.updatedAt || new Date().toISOString(),
    updatedAt: meta.updatedAt || meta.createdAt || new Date().toISOString(),
  };
}

function resolveAbsImg(rawUrl, baseUrl, workerUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/api/images/') && workerUrl) {
    return `${String(workerUrl).replace(/\/+$/, '')}${clean}`;
  }
  const base = String(baseUrl || '').replace(/\/+$/, '');
  if (!base) return clean.startsWith('/') ? clean : `/${clean}`;
  return clean.startsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}

function escapeHtmlAttr(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtmlText(val) {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildArticleCopy(note, site) {
  const siteTitle = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const en = String(site.language || 'id-ID').toLowerCase().startsWith('en');
  const cleanTitle = stripOuterQuotes(note.title || '') || siteTitle;
  const rawBody = stripOuterQuotes(note.summary || '') || markdownToSnippet(note.contentMd, 175);
  const tagText = (Array.isArray(note.tags) ? note.tags : [])
    .slice(0, 3)
    .map((t) => `#${String(t).trim().replace(/\s+/g, '')}`)
    .join(' ');
  const readingMin = Math.max(1, Number(note.readingTimeMin || 1));

  const metaDescription = clampSentence(
    rawBody
      ? rawBody
      : en
      ? `Read "${cleanTitle}" (${readingMin} min read) on ${siteTitle}.`
      : `Baca "${cleanTitle}" (estimasi ${readingMin} menit baca) di ${siteTitle}.`,
    160
  );

  const rawHook = rawBody
    ? en
      ? `${rawBody} — ${readingMin} min read.${tagText ? ` ${tagText}` : ''}`
      : `${rawBody} — ${readingMin} menit baca.${tagText ? ` ${tagText}` : ''}`
    : en
    ? `Worth reading on ${siteTitle}: "${cleanTitle}" (${readingMin} min read).`
    : `Bacaan menarik di ${siteTitle}: "${cleanTitle}" (${readingMin} menit baca).`;

  return {
    metaTitle: clampSentence(`${cleanTitle} — ${siteTitle}`, 85),
    ogTitle: cleanTitle,
    metaDescription,
    socialHook: clampSentence(rawHook, 220),
  };
}

function buildFrontpageCopy(site, publishedNotes) {
  const siteTitle = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const rawDesc = stripOuterQuotes(site.description || '');
  const heroHeadline = stripOuterQuotes(site.heroTitle || '');
  const en = String(site.language || 'id-ID').toLowerCase().startsWith('en');
  const sorted = [...publishedNotes].sort((a, b) =>
    String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
  );
  const titles = sorted
    .slice(0, 3)
    .map((n) => stripOuterQuotes(n.title || ''))
    .filter(Boolean);
  const count = sorted.length;

  const useCached = count === 0;
  const metaTitle =
    (useCached && site.frontpageSeoTitle) ||
    (rawDesc
      ? clampSentence(`${siteTitle} — ${rawDesc}`, 72)
      : `${siteTitle} — ${count > 0 ? `${count} ${en ? 'Curated Articles' : 'Artikel & Catatan'}` : siteTitle}`);

  const ogTitle =
    (useCached && site.frontpageOgTitle) ||
    (count > 0 && titles[0]
      ? `${siteTitle} · ${titles[0]}${count > 1 ? ` (+${count - 1} ${en ? 'More' : 'Artikel Lainnya'})` : ''}`
      : heroHeadline && heroHeadline.toLowerCase() !== siteTitle.toLowerCase()
      ? `${siteTitle} — ${heroHeadline}`
      : siteTitle);

  let metaDescription = (useCached && site.frontpageSeoDescription) || '';
  if (!metaDescription) {
    if (count >= 3) {
      metaDescription = en
        ? `${count} articles on ${siteTitle}, including "${titles[0]}", "${titles[1]}", and "${titles[2]}".`
        : `${count} artikel di ${siteTitle}, antara lain "${titles[0]}", "${titles[1]}", & "${titles[2]}".`;
    } else if (count === 2) {
      metaDescription = en
        ? `Explore "${titles[0]}" & "${titles[1]}" on ${siteTitle}.`
        : `Jelajahi "${titles[0]}" & "${titles[1]}" di ${siteTitle}.`;
    } else if (count === 1) {
      metaDescription = en
        ? `Featured on ${siteTitle}: "${titles[0]}". ${rawDesc}`
        : `Sorotan utama di ${siteTitle}: "${titles[0]}". ${rawDesc}`;
    } else {
      metaDescription = rawDesc || siteTitle;
    }
  }

  let socialHook = (useCached && site.frontpageSocialHook) || '';
  if (!socialHook) {
    if (count >= 2) {
      socialHook = en
        ? `Trending on ${siteTitle}: "${titles[0]}" & "${titles[1]}" (${count} articles).`
        : `Rekomendasi bacaan di ${siteTitle}: "${titles[0]}" hingga "${titles[1]}" (${count} artikel aktif).`;
    } else if (count === 1) {
      socialHook = en
        ? `Must-read on ${siteTitle}: "${titles[0]}".`
        : `Bacaan pilihan di ${siteTitle}: "${titles[0]}".`;
    } else {
      socialHook = rawDesc || siteTitle;
    }
  }

  return {
    metaTitle,
    ogTitle,
    metaDescription: clampSentence(metaDescription, 165),
    socialHook: clampSentence(socialHook, 220),
  };
}

function buildPageJsonLd(meta, baseUrl, publishedNotes) {
  const siteName = meta.siteName || 'Mind Log';
  const inLang = meta.shortLang === 'en' ? 'en-US' : 'id-ID';
  const en = meta.shortLang === 'en';
  const homeUrl = baseUrl ? `${baseUrl}/` : '/';

  if (meta.kind === 'note') {
    const tocItems = Array.isArray(meta.tocItems) ? meta.tocItems : [];
    const headingItems = tocItems.filter((item) => !item.isQuote && item.tag !== 'li');
    const primaryH2Sections = headingItems.filter((item) => item.level === 0);
    const articleSections = (primaryH2Sections.length > 0 ? primaryH2Sections : headingItems)
      .slice(0, 10)
      .map((item) => item.text);
    const canonical = meta.canonicalUrl || '/';
    const webPageParts = tocItems.slice(0, 25).map((item) => ({
      '@type': 'WebPageElement',
      name: item.text,
      url: `${canonical}#${item.id}`,
    }));

    const graphNodes = [
      {
        '@type': 'TechArticle',
        '@id': `${canonical}#article`,
        headline: meta.ogTitle || meta.title,
        description: meta.description,
        author: {
          '@type': 'Person',
          name: meta.author || siteName,
        },
        publisher: {
          '@type': 'Organization',
          name: siteName,
        },
        datePublished: meta.publishedTime || meta.modifiedTime || undefined,
        dateModified: meta.modifiedTime || meta.updatedTime || undefined,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonical,
          ...(webPageParts.length > 0 ? { hasPart: webPageParts } : {}),
        },
        url: canonical,
        inLanguage: inLang,
        ...(Array.isArray(meta.tags) && meta.tags.length > 0 ? { keywords: meta.tags.join(', ') } : {}),
        ...(articleSections.length > 0 ? { articleSection: articleSections } : {}),
        ...(meta.ogImage ? { image: meta.ogImage } : {}),
        isAccessibleForFree: true,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: en ? 'Home' : 'Beranda',
            item: homeUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: meta.ogTitle || meta.title,
            item: canonical,
          },
        ],
      },
    ];

    if (tocItems.length > 0) {
      graphNodes.push({
        '@type': 'ItemList',
        '@id': `${canonical}#toc`,
        name: en ? 'Page Contents' : 'Isi Artikel',
        url: canonical,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: tocItems.length,
        itemListElement: tocItems.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.text,
          url: `${canonical}#${item.id}`,
        })),
      });
    }

    return {
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    };
  }

  if (meta.kind === 'home') {
    return {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          name: siteName,
          description: meta.description,
          url: homeUrl,
          inLanguage: inLang,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${homeUrl}?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Blog',
          name: meta.title,
          description: meta.ogDescription || meta.description,
          url: homeUrl,
          inLanguage: inLang,
          ...(meta.ogImage ? { image: meta.ogImage } : {}),
          blogPost: (publishedNotes || []).slice(0, 12).map((n) => ({
            '@type': 'BlogPosting',
            headline: stripOuterQuotes(n.title),
            url: baseUrl ? `${baseUrl}/note/${encodeURIComponent(n.slug)}` : `/note/${encodeURIComponent(n.slug)}`,
            dateModified: n.updatedAt,
            author: {
              '@type': 'Person',
              name: n.author || meta.author || siteName,
            },
          })),
        },
      ],
    };
  }

  if (meta.kind === 'tags') {
    const tagCounts = new Map();
    for (const n of publishedNotes || []) {
      const seen = new Set();
      for (const raw of Array.isArray(n.tags) ? n.tags : []) {
        const clean = String(raw || '').trim();
        if (!clean || seen.has(clean)) continue;
        seen.add(clean);
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
    const tagEntries = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));

    const collectionEntity = {
      '@type': 'CollectionPage',
      '@id': `${meta.canonicalUrl}#webpage`,
      name: meta.title,
      description: meta.description,
      url: meta.canonicalUrl,
      inLanguage: inLang,
      ...(tagEntries.length > 0
        ? {
            keywords: tagEntries
              .slice(0, 12)
              .map((item) => item.tag)
              .join(', '),
            mainEntity: {
              '@type': 'ItemList',
              '@id': `${meta.canonicalUrl}#topics`,
              name: en ? 'Topic & Tag Directory' : 'Direktori Topik & Tag',
              numberOfItems: tagEntries.length,
              itemListElement: tagEntries.slice(0, 50).map((item, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                name: `#${item.tag} (${item.count})`,
                url: `${homeUrl}?tag=${encodeURIComponent(item.tag)}`,
              })),
            },
          }
        : {}),
    };

    const graphNodes = [collectionEntity];
    if (Array.isArray(publishedNotes) && publishedNotes.length > 0) {
      graphNodes.push({
        '@type': 'ItemList',
        '@id': `${meta.canonicalUrl}#notes`,
        name: en ? 'Indexed Notes' : 'Catatan Terindeks',
        numberOfItems: publishedNotes.length,
        itemListElement: publishedNotes.slice(0, 25).map((n, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: stripOuterQuotes(n.title),
          url: baseUrl
            ? `${baseUrl}/note/${encodeURIComponent(n.slug)}`
            : `/note/${encodeURIComponent(n.slug)}`,
        })),
      });
    }
    graphNodes.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: en ? 'Home' : 'Beranda',
          item: homeUrl,
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: en ? 'Tag Archive' : 'Arsip Tag',
          item: meta.canonicalUrl,
        },
      ],
    });

    return {
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        name: meta.title,
        description: meta.description,
        url: meta.canonicalUrl,
        inLanguage: inLang,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: en ? 'Home' : 'Beranda',
            item: homeUrl,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: meta.ogTitle || meta.title,
            item: meta.canonicalUrl,
          },
        ],
      },
    ],
  };
}

function replaceMetaTag(html, attrName, attrVal, content) {
  const re = new RegExp(
    `<meta\\s+${attrName}="${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*\\/?>`,
    'i'
  );
  const replacement = `<meta ${attrName}="${attrVal}" content="${escapeHtmlAttr(content)}" />`;
  return re.test(html) ? html.replace(re, replacement) : html;
}

function removeMetaTag(html, attrName, attrVal) {
  const re = new RegExp(
    `\\s*<meta\\s+${attrName}="${attrVal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*\\/?>`,
    'gi'
  );
  return html.replace(re, '');
}

function computeSnippetSignature(raw) {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  let hash = 0x811c9dc5;
  for (let i = 0; i < clean.length; i++) {
    hash ^= clean.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function applySeoToHtml(templateHtml, meta, jsonLdObj, customSnippets = null) {
  let out = templateHtml;
  out = out.replace(/<html([^>]*)lang="[^"]*"/i, `<html$1lang="${escapeHtmlAttr(meta.shortLang || 'id')}"`);
  out = out.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlText(meta.title)}</title>`);
  out = replaceMetaTag(out, 'name', 'description', meta.description || '');
  out = replaceMetaTag(out, 'name', 'author', meta.author || meta.siteName || 'Mind Log');
  out = replaceMetaTag(out, 'name', 'robots', meta.robots || 'index, follow');
  out = replaceMetaTag(out, 'property', 'og:type', meta.ogType || 'website');
  out = replaceMetaTag(out, 'property', 'og:locale', meta.locale || 'id_ID');
  out = replaceMetaTag(out, 'property', 'og:url', meta.canonicalUrl || '');
  out = replaceMetaTag(out, 'property', 'og:site_name', meta.siteName || 'Mind Log');
  if (meta.updatedTime) {
    out = replaceMetaTag(out, 'property', 'og:updated_time', meta.updatedTime);
  } else {
    out = removeMetaTag(out, 'property', 'og:updated_time');
  }
  out = replaceMetaTag(out, 'property', 'og:title', meta.ogTitle || meta.title || '');
  out = replaceMetaTag(out, 'property', 'og:description', meta.ogDescription || meta.description || '');
  out = replaceMetaTag(out, 'name', 'twitter:url', meta.canonicalUrl || '');
  out = replaceMetaTag(out, 'name', 'twitter:title', meta.ogTitle || meta.title || '');
  out = replaceMetaTag(out, 'name', 'twitter:description', meta.ogDescription || meta.description || '');

  const ogImg = String(meta.ogImage || '').trim();
  const hasImg = Boolean(ogImg);
  if (hasImg) {
    out = replaceMetaTag(out, 'property', 'og:image', ogImg);
    if (ogImg.startsWith('https://')) {
      out = replaceMetaTag(out, 'property', 'og:image:secure_url', ogImg);
    } else {
      out = removeMetaTag(out, 'property', 'og:image:secure_url');
    }
    out = replaceMetaTag(
      out,
      'property',
      'og:image:type',
      meta.imageType || inferImageMimeType(ogImg)
    );
    if (meta.ogImageWidth && meta.ogImageHeight) {
      out = replaceMetaTag(out, 'property', 'og:image:width', String(meta.ogImageWidth));
      out = replaceMetaTag(out, 'property', 'og:image:height', String(meta.ogImageHeight));
    } else {
      out = removeMetaTag(out, 'property', 'og:image:width');
      out = removeMetaTag(out, 'property', 'og:image:height');
    }
    out = replaceMetaTag(out, 'property', 'og:image:alt', meta.imageAlt || meta.ogTitle || meta.siteName);
    out = replaceMetaTag(out, 'name', 'twitter:image', ogImg);
    out = replaceMetaTag(out, 'name', 'twitter:image:alt', meta.imageAlt || meta.ogTitle || meta.siteName);
  } else {
    out = removeMetaTag(out, 'property', 'og:image');
    out = removeMetaTag(out, 'property', 'og:image:secure_url');
    out = removeMetaTag(out, 'property', 'og:image:type');
    out = removeMetaTag(out, 'property', 'og:image:width');
    out = removeMetaTag(out, 'property', 'og:image:height');
    out = removeMetaTag(out, 'property', 'og:image:alt');
    out = removeMetaTag(out, 'name', 'twitter:image');
    out = removeMetaTag(out, 'name', 'twitter:image:alt');
  }

  out = out.replace(
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl || '')}" />`
  );
  if (meta.faviconUrl) {
    out = out.replace(
      /<link\s+id="mindlog-favicon"[^>]*>/i,
      `<link id="mindlog-favicon" rel="icon" type="image/x-icon" href="${escapeHtmlAttr(meta.faviconUrl)}" />`
    );
  }

  if (jsonLdObj) {
    const safeJson = JSON.stringify(jsonLdObj, null, 2).replace(/</g, '\\u003c');
    out = out.replace(
      /<script\s+id="devlog-jsonld"[^>]*>[\s\S]*?<\/script>/i,
      `<script id="devlog-jsonld" type="application/ld+json">\n${safeJson}\n    </script>`
    );
  }

  if (meta.ogType === 'article') {
    const extraArticleMeta = [
      meta.publishedTime
        ? `<meta property="article:published_time" content="${escapeHtmlAttr(meta.publishedTime)}" data-mindlog-article-meta="1" />`
        : '',
      meta.modifiedTime
        ? `<meta property="article:modified_time" content="${escapeHtmlAttr(meta.modifiedTime)}" data-mindlog-article-meta="1" />`
        : '',
      meta.author
        ? `<meta property="article:author" content="${escapeHtmlAttr(meta.author)}" data-mindlog-article-meta="1" />`
        : '',
      ...(Array.isArray(meta.tags)
        ? meta.tags
            .slice(0, 6)
            .map(
              (t) =>
                `<meta property="article:tag" content="${escapeHtmlAttr(String(t))}" data-mindlog-article-meta="1" />`
            )
        : []),
    ]
      .filter(Boolean)
      .join('\n    ');

    if (extraArticleMeta) {
      out = out.replace('</head>', `    ${extraArticleMeta}\n  </head>`);
    }
  }

  if (customSnippets && customSnippets.enabled) {
    const headHtml = String(customSnippets.headHtml || '').trim();
    const bodyHtml = String(customSnippets.bodyHtml || '').trim();
    const headSig = computeSnippetSignature(headHtml);
    const bodySig = computeSnippetSignature(bodyHtml);

    if (headHtml && headSig) {
      out = out.replace(
        '</head>',
        `    <meta name="mindlog-ssr-snippets-head" content="${headSig}" />\n    ${headHtml}\n  </head>`
      );
    }
    if (bodyHtml && bodySig) {
      out = out.replace(
        '</head>',
        `    <meta name="mindlog-ssr-snippets-body" content="${bodySig}" />\n  </head>`
      );
      out = out.replace('</body>', `    ${bodyHtml}\n  </body>`);
    }
  }

  if (Array.isArray(meta.initialNotes) && meta.initialNotes.length > 0) {
    const safeNotes = JSON.stringify(meta.initialNotes).replace(/</g, '\\u003c');
    out = out.replace(
      '</head>',
      `    <script id="devlog-initial-notes">window.__DEVLOG_INITIAL_NOTES__=${safeNotes};</script>\n  </head>`
    );
  }

  return out;
}

async function tryFetchJson(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function main() {
  let cfg = readDevlogConfig();
  const workerUrl = String(cfg?.d1?.workerUrl || '').trim().replace(/\/+$/, '');

  // Jika menggunakan Mode B (Cloudflare D1), coba tarik config & daftar catatan published terbaru
  if (cfg.storageMode === 'd1' && workerUrl) {
    const remoteCfg = await tryFetchJson(`${workerUrl}/api/config`);
    if (remoteCfg?.config?.site) {
      cfg = {
        ...cfg,
        site: {
          ...cfg.site,
          ...remoteCfg.config.site,
        },
        adsense: {
          ...(cfg.adsense || {}),
          ...(remoteCfg.config.adsense || {}),
        },
      };
    }
  }

  const site = cfg.site || {};
  const baseUrl = (process.env.SITE_BASE_URL || site.baseUrl || '').replace(/\/+$/, '');

  let localNotes = [];
  if (fs.existsSync(notesDir)) {
    const files = fs.readdirSync(notesDir).filter((f) => f.endsWith('.md'));
    for (const file of files) {
      const raw = fs.readFileSync(path.join(notesDir, file), 'utf8');
      const parsed = parseMeta(raw, file.replace(/\.md$/, ''));
      if (parsed.status === 'published') {
        localNotes.push(parsed);
      }
    }
  }

  if (cfg.storageMode === 'd1' && workerUrl) {
    const remoteNotesRes = await tryFetchJson(`${workerUrl}/api/notes`);
    if (Array.isArray(remoteNotesRes?.notes) && remoteNotesRes.notes.length > 0) {
      const merged = new Map();
      for (const n of localNotes) merged.set(n.slug, n);
      for (const n of remoteNotesRes.notes) {
        if (n?.slug && n.status === 'published') {
          merged.set(n.slug, n);
        }
      }
      localNotes = Array.from(merged.values());
    }
  }

  const urls = [];
  const today = new Date().toISOString().split('T')[0];

  urls.push({ loc: `${baseUrl}/`, lastmod: today, changefreq: 'daily', priority: '1.0' });
  for (const view of ['tags', 'about', 'privacy', 'terms', 'disclaimer', 'contact', 'guide', 'seo']) {
    urls.push({
      loc: `${baseUrl}/${view}`,
      lastmod: today,
      changefreq: view === 'tags' || view === 'seo' ? 'weekly' : 'monthly',
      priority: view === 'tags' ? '0.7' : view === 'about' || view === 'contact' ? '0.6' : '0.5',
    });
  }

  for (const note of localNotes) {
    urls.push({
      loc: `${baseUrl}/note/${encodeURIComponent(note.slug)}`,
      lastmod: String(note.updatedAt || today).split('T')[0],
      changefreq: 'weekly',
      priority: '0.8',
    });
  }

  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${u.lastmod}</lastmod>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>
`;

  const robotsTxt = `User-agent: *
Allow: /
Disallow: /admin

Sitemap: ${baseUrl}/sitemap.xml
`;

  if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });
  fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemapXml, 'utf8');
  fs.writeFileSync(path.join(publicDir, 'robots.txt'), robotsTxt, 'utf8');

  const distIndexPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(distIndexPath)) {
    console.log(`Generated sitemap.xml (${urls.length} URLs) and robots.txt in public/`);
    return;
  }

  fs.writeFileSync(path.join(distDir, 'sitemap.xml'), sitemapXml, 'utf8');
  fs.writeFileSync(path.join(distDir, 'robots.txt'), robotsTxt, 'utf8');

  const templateHtml = fs.readFileSync(distIndexPath, 'utf8');
  const en = String(site.language || 'id-ID').toLowerCase().startsWith('en');
  const shortLang = en ? 'en' : 'id';
  const locale = en ? 'en_US' : 'id_ID';
  const siteName = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const siteAuthor = String(site.author || siteName).trim() || siteName;
  const frontpageCopy = buildFrontpageCopy(site, localNotes);
  const hasGenFrontpage = Boolean(String(site.frontpageOgImage || '').trim());
  const frontpageImg =
    resolveAbsImg(site.frontpageOgImage, baseUrl, workerUrl) ||
    resolveAbsImg(site.heroBgImageUrl, baseUrl, workerUrl);
  const frontpageDim = inferSquareDimFromUrl(frontpageImg, hasGenFrontpage);
  const frontpageMime = frontpageImg ? inferImageMimeType(frontpageImg) : '';
  const latestUpdatedIso = localNotes[0]?.updatedAt || new Date().toISOString();

  const toPreloadCardNote = (n) => {
    const inlineImg = !n.coverImage ? extractFirstPublicImage(n.contentMd) : '';
    return {
      id: n.id || n.slug,
      slug: n.slug,
      title: n.title,
      summary: n.summary || markdownToSnippet(n.contentMd || '', 175),
      contentMd: inlineImg ? `![](${inlineImg})` : '',
      tags: Array.isArray(n.tags) ? n.tags : [],
      status: n.status === 'draft' ? 'draft' : 'published',
      hasLockedBlocks: Boolean(n.hasLockedBlocks),
      lockedCount: Number(n.lockedCount || 0),
      coverImage: n.coverImage || undefined,
      coverDisplayMode: n.coverDisplayMode === 'card-og-only' ? 'card-og-only' : 'poster',
      author: n.author || siteAuthor,
      readingTimeMin: Number(n.readingTimeMin || 1),
      createdAt: n.createdAt || n.updatedAt || new Date().toISOString(),
      updatedAt: n.updatedAt || n.createdAt || new Date().toISOString(),
    };
  };

  let homeMeta = null;
  if (cfg.storageMode === 'd1' && workerUrl) {
    homeMeta = await tryFetchJson(
      `${workerUrl}/api/seo-meta?path=${encodeURIComponent('/')}&origin=${encodeURIComponent(baseUrl)}`
    );
  }
  if (!homeMeta) {
    homeMeta = {
      kind: 'home',
      title: frontpageCopy.metaTitle,
      ogTitle: frontpageCopy.ogTitle,
      description: frontpageCopy.metaDescription,
      ogDescription: frontpageCopy.socialHook,
      ogImage: frontpageImg,
      imageType: frontpageMime,
      ogImageWidth: frontpageDim,
      ogImageHeight: frontpageDim,
      imageAlt: frontpageCopy.ogTitle || siteName,
      ogType: 'website',
      canonicalUrl: baseUrl ? `${baseUrl}/` : '/',
      robots: 'index, follow',
      siteName,
      author: siteAuthor,
      updatedTime: latestUpdatedIso,
      locale,
      shortLang,
      faviconUrl: String(site.faviconUrl || '').trim(),
      initialNotes: localNotes.slice(0, 40).map(toPreloadCardNote),
    };
  } else {
    homeMeta = {
      ...homeMeta,
      faviconUrl: homeMeta.faviconUrl || String(site.faviconUrl || '').trim(),
      ...(!Array.isArray(homeMeta.initialNotes) && localNotes.length > 0
        ? { initialNotes: localNotes.slice(0, 40).map(toPreloadCardNote) }
        : {}),
    };
  }

  const activeStaticSnippets =
    site.customSnippets && site.customSnippets.enabled ? site.customSnippets : null;

  fs.writeFileSync(
    distIndexPath,
    applySeoToHtml(
      templateHtml,
      homeMeta,
      buildPageJsonLd(homeMeta, baseUrl, localNotes),
      activeStaticSnippets
    ),
    'utf8'
  );

  const tagCountsForBuild = new Map();
  for (const n of localNotes) {
    const seen = new Set();
    for (const raw of Array.isArray(n.tags) ? n.tags : []) {
      const clean = String(raw || '').trim();
      if (!clean || seen.has(clean)) continue;
      seen.add(clean);
      tagCountsForBuild.set(clean, (tagCountsForBuild.get(clean) || 0) + 1);
    }
  }
  const sortedBuildTags = Array.from(tagCountsForBuild.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);
  const topTagSampleForBuild = sortedBuildTags
    .slice(0, 4)
    .map((t) => `#${t}`)
    .join(', ');

  let prerenderCount = 1;
  // Pre-render halaman statis publik (tags, about, contact, dll.) agar berstatus HTTP 200 OK
  const viewConfigs = {
    tags: {
      title:
        sortedBuildTags.length > 0
          ? en
            ? `Tag Archive (${sortedBuildTags.length} Topics)`
            : `Arsip Tag (${sortedBuildTags.length} Topik)`
          : en
          ? 'Tag Archive'
          : 'Arsip Tag',
      description:
        sortedBuildTags.length > 0
          ? clampSentence(
              en
                ? `Browse ${localNotes.length} curated notes across ${sortedBuildTags.length} topics on ${siteName}, including ${topTagSampleForBuild}. Structured tag index for fast topic discovery.`
                : `Jelajahi ${localNotes.length} catatan dalam ${sortedBuildTags.length} topik di ${siteName}, termasuk ${topTagSampleForBuild}. Direktori tag terstruktur untuk navigasi cepat.`,
              158
            )
          : en
          ? `Browse all ${siteName} technical notes and developer guides organized cleanly by topic and tags for structured discovery.`
          : `Jelajahi seluruh catatan teknis dan panduan developer di ${siteName} yang dikelompokkan rapi berdasarkan topik dan tag.`,
    },
    about: {
      title: en ? 'About Us' : 'Tentang Kami',
      description: en
        ? `About ${siteName}, editorial vision, and author profile (${siteAuthor}).`
        : `Tentang ${siteName}, visi penulisan, dan profil penulis (${siteAuthor}).`,
    },
    privacy: {
      title: en ? 'Privacy Policy' : 'Kebijakan Privasi',
      description: en
        ? `Privacy policy, client-side encryption standards, and data protection on ${siteName}.`
        : `Kebijakan privasi, enkripsi catatan, dan pengelolaan data pengunjung di ${siteName}.`,
    },
    terms: {
      title: en ? 'Terms & Conditions' : 'Syarat & Ketentuan',
      description: en
        ? `Terms of use, content licensing, and reading guidelines on ${siteName}.`
        : `Syarat & ketentuan penggunaan, hak cipta tulisan, dan pedoman akses di ${siteName}.`,
    },
    disclaimer: {
      title: 'Disclaimer',
      description: en
        ? `Editorial disclaimer and technical information scope on ${siteName}.`
        : `Sangkalan editorial dan batas tanggung jawab informasi pada ${siteName}.`,
    },
    contact: {
      title: en ? 'Contact' : 'Kontak',
      description: en
        ? `Reach the author of ${siteName} for collaboration, feedback, or questions.`
        : `Hubungi pengelola ${siteName} untuk kolaborasi, masukan, atau pertanyaan.`,
    },
    guide: {
      title: en ? 'Deployment Guide' : 'Panduan Deploy',
      description: en
        ? `Step-by-step guide to deploy ${siteName} to GitHub Pages, Cloudflare Pages, and Cloudflare D1.`
        : `Panduan lengkap deploy ${siteName} ke GitHub Pages, Cloudflare Pages, dan Cloudflare D1.`,
    },
    seo: {
      title: 'Sitemap & JSON-LD',
      description: en
        ? `Inspect live JSON-LD TechArticle schema, hreflang tags, and sitemap.xml output for ${siteName}.`
        : `Inspeksi JSON-LD TechArticle, tag hreflang, dan generator sitemap.xml otomatis di ${siteName}.`,
    },
  };

  for (const [view, info] of Object.entries(viewConfigs)) {
    const viewDir = path.join(distDir, view);
    fs.mkdirSync(viewDir, { recursive: true });
    const pageMeta = {
      ...homeMeta,
      kind: view === 'tags' ? 'tags' : 'page',
      title: `${info.title} — ${siteName}`,
      ogTitle: `${info.title} — ${siteName}`,
      description: info.description,
      ogDescription: info.description,
      imageAlt: `${info.title} — ${siteName}`,
      canonicalUrl: baseUrl ? `${baseUrl}/${view}` : `/${view}`,
    };
    fs.writeFileSync(
      path.join(viewDir, 'index.html'),
      applySeoToHtml(
        templateHtml,
        pageMeta,
        buildPageJsonLd(pageMeta, baseUrl, localNotes),
        activeStaticSnippets
      ),
      'utf8'
    );
    prerenderCount++;
  }

  // Pre-render setiap artikel publik (HTTP 200 OK + OG Artikel + Article JSON-LD)
  for (const note of localNotes) {
    const articleCopy = buildArticleCopy(note, site);
    const inlineImg = extractFirstPublicImage(note.contentMd);
    const articleImg =
      resolveAbsImg(note.coverImage, baseUrl, workerUrl) ||
      resolveAbsImg(inlineImg, baseUrl, workerUrl) ||
      homeMeta.ogImage ||
      '';
    const articleDim = inferSquareDimFromUrl(
      articleImg,
      !note.coverImage && !inlineImg && hasGenFrontpage
    );
    const noteMeta = {
      kind: 'note',
      title: articleCopy.metaTitle,
      ogTitle: articleCopy.ogTitle,
      description: articleCopy.metaDescription,
      ogDescription: articleCopy.socialHook,
      ogImage: articleImg,
      imageType: articleImg ? inferImageMimeType(articleImg) : '',
      ogImageWidth: articleDim,
      ogImageHeight: articleDim,
      imageAlt: note.title,
      ogType: 'article',
      canonicalUrl: baseUrl
        ? `${baseUrl}/note/${encodeURIComponent(note.slug)}`
        : `/note/${encodeURIComponent(note.slug)}`,
      robots: 'index, follow',
      siteName,
      author: note.author || siteAuthor,
      publishedTime: note.createdAt || note.updatedAt,
      modifiedTime: note.updatedAt,
      updatedTime: note.updatedAt,
      tags: Array.isArray(note.tags) ? note.tags : [],
      tocItems: extractPublicTocItemsForSeo(note.contentMd),
      locale,
      shortLang,
    };

    const noteDir = path.join(distDir, 'note', note.slug);
    fs.mkdirSync(noteDir, { recursive: true });
    fs.writeFileSync(
      path.join(noteDir, 'index.html'),
      applySeoToHtml(
        templateHtml,
        noteMeta,
        buildPageJsonLd(noteMeta, baseUrl, localNotes),
        activeStaticSnippets
      ),
      'utf8'
    );
    prerenderCount++;
  }

  console.log(
    `Generated sitemap.xml (${urls.length} URLs), robots.txt, and pre-rendered ${prerenderCount} HTML entrypoints with full OG & JSON-LD.`
  );
}

main().catch((err) => {
  console.error('Failed to generate SEO files:', err);
  process.exit(1);
});
