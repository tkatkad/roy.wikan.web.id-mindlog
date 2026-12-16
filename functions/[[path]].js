/**
 * Cloudflare Pages Edge Function (Catch-All SPA + Live OG/WhatsApp Meta Injector)
 * -------------------------------------------------------------------------------
 * Menyajikan HTTP 200 OK untuk seluruh route publik (`/`, `/note/:slug`, `/tags`, `/about`, dll.)
 * dan menyuntikkan <title>, <meta name="description">, Open Graph (og:image 540/720/1080,
 * og:image:secure_url, og:image:type, og:updated_time, article:*, og:description hook),
 * Twitter Card, Canonical, dan Schema.org JSON-LD secara langsung di Edge agar crawler
 * WhatsApp, Telegram, Facebook, X, LinkedIn, dan Googlebot langsung menampilkan pratinjau kaya.
 */

const STATIC_EXT_RE =
  /\.(css|js|mjs|cjs|json|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|eot|otf|xml|txt|pdf|mp4|webm)$/i;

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
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildArticleSsrCommentsHtml(meta) {
  if (meta.ogType !== 'article' || meta.kind !== 'note') return '';
  const list = Array.isArray(meta.initialComments) ? meta.initialComments : [];
  if (list.length === 0) return '';
  const en = meta.shortLang === 'en';
  const total = Number(meta.approvedCommentCount || list.length || 0);
  const heading = en ? `Reader Discussion (${total})` : `Diskusi Pembaca (${total})`;
  const itemsHtml = list
    .slice(0, 15)
    .map((c) => {
      const author = escapeHtmlText(c.authorName || (en ? 'Reader' : 'Pembaca'));
      const roleLabel = c.authorRole === 'admin' ? (en ? ' — Author' : ' — Penulis') : '';
      const dateStr = c.createdAt ? escapeHtmlText(String(c.createdAt).slice(0, 10)) : '';
      const content = escapeHtmlText(c.content || '');
      return `<article itemscope itemtype="https://schema.org/Comment"><header><strong>${author}</strong><span>${roleLabel}</span>${
        dateStr ? ` <time datetime="${escapeHtmlAttr(c.createdAt)}">${dateStr}</time>` : ''
      }</header><p itemprop="text">${content}</p></article>`;
    })
    .join('\n');
  return `<section id="ssr-article-comments" aria-label="${escapeHtmlAttr(heading)}"><h2>${escapeHtmlText(heading)}</h2>${itemsHtml}</section>`;
}

function parseFrontmatterNote(rawText, slugFallback) {
  const normalized = String(rawText || '').replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return {
      slug: slugFallback,
      title: slugFallback,
      summary: '',
      contentMd: normalized,
      status: 'published',
      tags: [],
      coverImage: '',
      author: '',
      createdAt: '',
      updatedAt: '',
      readingTimeMin: 1,
    };
  }

  const meta = {};
  for (const line of match[1].split('\n')) {
    const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    meta[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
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
    slug: meta.slug || slugFallback,
    title: meta.title || slugFallback,
    summary: meta.summary || '',
    contentMd: match[2] || '',
    status: meta.status === 'draft' ? 'draft' : 'published',
    tags,
    coverImage: meta.coverImage || '',
    author: meta.author || '',
    createdAt: meta.createdAt || meta.updatedAt || '',
    updatedAt: meta.updatedAt || meta.createdAt || '',
    readingTimeMin: Math.max(1, Number(meta.readingTimeMin || 1)),
  };
}

function resolveAbsImg(rawUrl, baseUrl, workerUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.startsWith('data:')) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/api/images/') && workerUrl) {
    return `${workerUrl.replace(/\/+$/, '')}${clean}`;
  }
  const base = String(baseUrl || '').replace(/\/+$/, '');
  if (!base) return '';
  return clean.startsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}

async function loadStaticSiteConfig(context, origin) {
  try {
    const cfgRes = await context.env.ASSETS.fetch(
      new Request(`${origin}/config.js`, { method: 'GET' })
    );
    if (!cfgRes.ok) return {};
    const raw = await cfgRes.text();
    const match = raw.match(/window\.DEVLOG_CONFIG\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
    if (!match?.[1]) return {};
    return JSON.parse(match[1]) || {};
  } catch {
    return {};
  }
}

async function resolveFallbackMeta(url, devlogCfg, workerUrl) {
  const site = (devlogCfg && devlogCfg.site) || {};
  const baseUrl = (site.baseUrl || url.origin).replace(/\/+$/, '');
  const siteName = String(site.title || 'Mind Log').trim() || 'Mind Log';
  const siteAuthor = String(site.author || siteName).trim() || siteName;
  const rawDesc = stripOuterQuotes(site.description || '');
  const isEn = String(site.language || 'id-ID').toLowerCase().startsWith('en');
  const shortLang = isEn ? 'en' : 'id';
  const locale = isEn ? 'en_US' : 'id_ID';
  const cleanPath = url.pathname.replace(/\/+$/, '') || '/';
  const tagPathMatch = cleanPath.match(/^\/tag\/([^/?#]+)$/);
  const tagFilter = (
    tagPathMatch?.[1] ? decodeURIComponent(tagPathMatch[1]) : String(url.searchParams.get('tag') || '')
  )
    .replace(/^#+/, '')
    .trim();
  const queryFilter = String(url.searchParams.get('q') || '').trim();

  const hasGenFrontpageImg = Boolean(String(site.frontpageOgImage || '').trim());
  const frontpageImg =
    resolveAbsImg(site.frontpageOgImage, baseUrl, workerUrl) ||
    resolveAbsImg(site.heroBgImageUrl, baseUrl, workerUrl);
  const frontpageDim = inferSquareDimFromUrl(frontpageImg, hasGenFrontpageImg);
  const frontpageMime = frontpageImg ? inferImageMimeType(frontpageImg) : '';

  const noteMatch = cleanPath.match(/^\/note\/([^/?#]+)$/);
  if (
    noteMatch?.[1] &&
    devlogCfg?.storageMode === 'github' &&
    devlogCfg?.github?.owner &&
    devlogCfg?.github?.repo
  ) {
    const slug = decodeURIComponent(noteMatch[1]).trim().toLowerCase();
    const owner = encodeURIComponent(devlogCfg.github.owner);
    const repo = encodeURIComponent(devlogCfg.github.repo);
    const branch = encodeURIComponent(devlogCfg.github.branch || 'main');
    const notesPath = String(devlogCfg.github.notesPath || 'content/notes').replace(/^\/+|\/+$/g, '');
    const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${notesPath}/${encodeURIComponent(
      slug
    )}.md`;
    try {
      const ghRes = await fetch(rawUrl, { signal: AbortSignal.timeout(2500) });
      if (ghRes.ok) {
        const mdRaw = await ghRes.text();
        const note = parseFrontmatterNote(mdRaw, slug);
        if (note.status === 'published') {
          const snippet = stripOuterQuotes(note.summary) || markdownToSnippet(note.contentMd, 175);
          const tagText = note.tags
            .slice(0, 3)
            .map((t) => `#${t.trim().replace(/\s+/g, '')}`)
            .join(' ');
          const hookRaw = snippet
            ? `${snippet} — ${note.readingTimeMin} ${isEn ? 'min read' : 'menit baca'}.${
                tagText ? ` ${tagText}` : ''
              }`
            : `${note.title} — ${siteName}`;
          const inlineImg = extractFirstPublicImage(note.contentMd);
          const noteImg =
            resolveAbsImg(note.coverImage, baseUrl, workerUrl) ||
            resolveAbsImg(inlineImg, baseUrl, workerUrl) ||
            frontpageImg;
          const noteDim = inferSquareDimFromUrl(
            noteImg,
            !note.coverImage && !inlineImg && hasGenFrontpageImg
          );

          return {
            kind: 'note',
            title: clampSentence(`${note.title} — ${siteName}`, 85),
            ogTitle: note.title,
            description: clampSentence(snippet || note.title, 160),
            ogDescription: clampSentence(hookRaw, 220),
            ogImage: noteImg,
            imageType: noteImg ? inferImageMimeType(noteImg) : '',
            ogImageWidth: noteDim,
            ogImageHeight: noteDim,
            imageAlt: note.title,
            ogType: 'article',
            canonicalUrl: `${baseUrl}/note/${encodeURIComponent(note.slug)}`,
            robots: 'index, follow',
            siteName,
            author: note.author || siteAuthor,
            publishedTime: note.createdAt || note.updatedAt || '',
            modifiedTime: note.updatedAt || '',
            updatedTime: note.updatedAt || '',
            tags: note.tags,
            tocItems: extractPublicTocItemsForSeo(note.contentMd),
            locale,
            shortLang,
          };
        }
      }
    } catch {
      // Lanjut ke metadata fallback situs
    }
  }

  const staticPages = {
    '/tags': {
      title: `${isEn ? 'Tag Archive' : 'Arsip Tag'} — ${siteName}`,
      description: isEn
        ? `Browse all ${siteName} technical notes organized by topic and tags.`
        : `Jelajahi seluruh catatan di ${siteName} berdasarkan topik dan tag.`,
    },
    '/about': {
      title: `${isEn ? 'About Us' : 'Tentang Kami'} — ${siteName}`,
      description: isEn
        ? `About ${siteName}, editorial vision, and author profile (${siteAuthor}).`
        : `Tentang ${siteName}, visi penulisan, dan profil penulis (${siteAuthor}).`,
    },
    '/privacy': {
      title: `${isEn ? 'Privacy Policy' : 'Kebijakan Privasi'} — ${siteName}`,
      description: isEn
        ? `Privacy policy, client-side encryption standards, and data protection on ${siteName}.`
        : `Kebijakan privasi, enkripsi catatan, dan pengelolaan data pengunjung di ${siteName}.`,
    },
    '/terms': {
      title: `${isEn ? 'Terms & Conditions' : 'Syarat & Ketentuan'} — ${siteName}`,
      description: isEn
        ? `Terms of use, content licensing, and reading guidelines on ${siteName}.`
        : `Syarat & ketentuan penggunaan, hak cipta tulisan, dan pedoman akses di ${siteName}.`,
    },
    '/disclaimer': {
      title: `Disclaimer — ${siteName}`,
      description: isEn
        ? `Editorial disclaimer and technical information scope on ${siteName}.`
        : `Sangkalan editorial dan batas tanggung jawab informasi pada ${siteName}.`,
    },
    '/contact': {
      title: `${isEn ? 'Contact' : 'Kontak'} — ${siteName}`,
      description: isEn
        ? `Reach the author of ${siteName} for collaboration, feedback, or questions.`
        : `Hubungi pengelola ${siteName} untuk kolaborasi, masukan, atau pertanyaan.`,
    },
    '/guide': {
      title: `${isEn ? 'Deployment Guide' : 'Panduan Deploy'} — ${siteName}`,
      description: isEn
        ? `Step-by-step guide to deploy ${siteName} to GitHub Pages, Cloudflare Pages, and Cloudflare D1.`
        : `Panduan lengkap deploy ${siteName} ke GitHub Pages, Cloudflare Pages, dan Cloudflare D1.`,
    },
    '/seo': {
      title: `Sitemap & JSON-LD — ${siteName}`,
      description: isEn
        ? `Inspect live JSON-LD TechArticle schema, hreflang tags, and sitemap.xml output for ${siteName}.`
        : `Inspeksi JSON-LD TechArticle, tag hreflang, dan generator sitemap.xml otomatis di ${siteName}.`,
    },
    '/admin': {
      title: `Editor Room — ${siteName}`,
      description: rawDesc || `${siteName} — Editor Room`,
    },
  };

  if ((cleanPath === '/' || Boolean(tagPathMatch)) && tagFilter) {
    const tagKey = tagFilter.toLowerCase();
    const tagDescMap =
      site && site.tagDescriptions && typeof site.tagDescriptions === 'object'
        ? site.tagDescriptions
        : {};
    let customTagDesc = String(tagDescMap[tagKey] || '').trim();
    if (!customTagDesc) {
      for (const [k, v] of Object.entries(tagDescMap)) {
        if (String(k || '').trim().replace(/^#+/, '').toLowerCase() === tagKey && String(v || '').trim()) {
          customTagDesc = String(v).trim();
          break;
        }
      }
    }
    const tagTitle = isEn
      ? `Topic #${tagFilter} — ${siteName}`
      : `Topik #${tagFilter} — ${siteName}`;
    const tagDesc = customTagDesc
      ? clampSentence(customTagDesc, 160)
      : isEn
      ? `Curated notes and guides tagged #${tagFilter} on ${siteName}.`
      : `Kumpulan catatan dan panduan bertopik #${tagFilter} di ${siteName}.`;
    return {
      kind: 'tag-filter',
      title: tagTitle,
      ogTitle: tagTitle,
      description: tagDesc,
      ogDescription: customTagDesc ? clampSentence(customTagDesc, 220) : tagDesc,
      ogImage: frontpageImg,
      imageType: frontpageMime,
      ogImageWidth: frontpageDim,
      ogImageHeight: frontpageDim,
      imageAlt: `${siteName} #${tagFilter}`,
      ogType: 'website',
      canonicalUrl: `${baseUrl}/tag/${encodeURIComponent(tagFilter)}`,
      robots: 'noindex, follow',
      siteName,
      author: siteAuthor,
      locale,
      shortLang,
    };
  }

  const customPage = staticPages[cleanPath];
  const baseTitle =
    site.frontpageSeoTitle ||
    (rawDesc ? clampSentence(`${siteName} — ${rawDesc}`, 72) : siteName);
  const baseDesc =
    site.frontpageSeoDescription ||
    rawDesc ||
    `${siteName} — Structured Notes & Editorial Journal`;
  const fallbackRobots =
    cleanPath === '/admin' || cleanPath === '/guide' || cleanPath === '/seo'
      ? 'noindex, nofollow'
      : cleanPath === '/tags' || (cleanPath === '/' && Boolean(queryFilter))
      ? 'noindex, follow'
      : 'index, follow';

  return {
    kind: cleanPath === '/tags' ? 'tags' : cleanPath === '/' ? 'home' : 'page',
    title: customPage?.title || baseTitle,
    ogTitle: customPage?.title || site.frontpageOgTitle || siteName,
    description: customPage?.description || baseDesc,
    ogDescription: customPage?.description || site.frontpageSocialHook || baseDesc,
    ogImage: frontpageImg,
    imageType: frontpageMime,
    ogImageWidth: frontpageDim,
    ogImageHeight: frontpageDim,
    imageAlt: customPage?.title || site.frontpageOgTitle || siteName,
    ogType: 'website',
    canonicalUrl: cleanPath === '/' ? `${baseUrl}/` : `${baseUrl}${cleanPath}`,
    robots: fallbackRobots,
    siteName,
    author: siteAuthor,
    locale,
    shortLang,
  };
}

function buildEdgeJsonLd(meta) {
  const siteName = meta.siteName || 'Mind Log';
  const inLang = meta.shortLang === 'en' ? 'en-US' : 'id-ID';
  const canonicalUrl = meta.canonicalUrl || '/';
  let origin = '';
  try {
    origin = new URL(canonicalUrl).origin;
  } catch {
    origin = '';
  }
  const homeUrl = origin ? `${origin}/` : '/';

  if (meta.ogType === 'article' && meta.kind === 'note') {
    const tocItems = Array.isArray(meta.tocItems) ? meta.tocItems : [];
    const headingItems = tocItems.filter((item) => !item.isQuote && item.tag !== 'li');
    const primaryH2Sections = headingItems.filter((item) => item.level === 0);
    const articleSections = (primaryH2Sections.length > 0 ? primaryH2Sections : headingItems)
      .slice(0, 10)
      .map((item) => item.text);
    const webPageParts = tocItems.slice(0, 25).map((item) => ({
      '@type': 'WebPageElement',
      name: item.text,
      url: `${canonicalUrl}#${item.id}`,
    }));
    const en = meta.shortLang === 'en';

    const commentList =
      meta.includeCommentsInJsonLd !== false && Array.isArray(meta.initialComments)
        ? meta.initialComments.slice(0, 15).filter((c) => c && c.content)
        : [];
    const approvedCommentCount =
      meta.includeCommentsInJsonLd !== false
        ? Number(meta.approvedCommentCount ?? commentList.length ?? 0)
        : 0;
    const schemaComments = commentList.map((c) => ({
      '@type': 'Comment',
      author: {
        '@type': 'Person',
        name: String(c.authorName || (en ? 'Reader' : 'Pembaca')),
      },
      datePublished: c.createdAt || undefined,
      text: String(c.content || '').slice(0, 600),
    }));

    const graphNodes = [
      {
        '@type': 'TechArticle',
        '@id': `${canonicalUrl}#article`,
        headline: meta.ogTitle || meta.title || siteName,
        description: meta.description || meta.ogDescription || '',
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
          '@id': canonicalUrl,
          ...(webPageParts.length > 0 ? { hasPart: webPageParts } : {}),
        },
        url: canonicalUrl,
        inLanguage: inLang,
        ...(Array.isArray(meta.tags) && meta.tags.length > 0 ? { keywords: meta.tags.join(', ') } : {}),
        ...(articleSections.length > 0 ? { articleSection: articleSections } : {}),
        ...(meta.ogImage ? { image: meta.ogImage } : {}),
        ...(meta.includeCommentsInJsonLd !== false && approvedCommentCount > 0
          ? { commentCount: approvedCommentCount }
          : {}),
        ...(schemaComments.length > 0 ? { comment: schemaComments } : {}),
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
            name: meta.ogTitle || meta.title || siteName,
            item: canonicalUrl,
          },
        ],
      },
    ];

    if (tocItems.length > 0) {
      graphNodes.push({
        '@type': 'ItemList',
        '@id': `${canonicalUrl}#toc`,
        name: en ? 'Page Contents' : 'Isi Artikel',
        url: canonicalUrl,
        itemListOrder: 'https://schema.org/ItemListOrderAscending',
        numberOfItems: tocItems.length,
        itemListElement: tocItems.map((item, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: item.text,
          url: `${canonicalUrl}#${item.id}`,
        })),
      });
    }

    return {
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    };
  }

  if (meta.kind === 'tags' || meta.kind === 'tag-filter') {
    const en = meta.shortLang === 'en';
    const tagItems = Array.isArray(meta.tagItems) ? meta.tagItems : [];
    const collectionNode = {
      '@type': 'CollectionPage',
      '@id': `${canonicalUrl}#collection`,
      name: meta.title || siteName,
      description: meta.description || meta.ogDescription || siteName,
      url: canonicalUrl,
      inLanguage: inLang,
      ...(meta.kind === 'tags' && tagItems.length > 0
        ? {
            keywords: tagItems
              .slice(0, 12)
              .map((t) => t.name)
              .join(', '),
            mainEntity: {
              '@type': 'ItemList',
              '@id': `${canonicalUrl}#topics`,
              name: en ? 'Topic & Tag Directory' : 'Direktori Topik & Tag',
              numberOfItems: tagItems.length,
              itemListElement: tagItems.map((item, idx) => ({
                '@type': 'ListItem',
                position: idx + 1,
                name: `#${item.name} (${item.count})`,
                url: origin
                  ? `${origin}/tag/${encodeURIComponent(item.name)}`
                  : `/tag/${encodeURIComponent(item.name)}`,
              })),
            },
          }
        : {}),
    };

    const breadcrumbItems =
      meta.kind === 'tag-filter'
        ? [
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
              item: origin ? `${origin}/tags` : '/tags',
            },
            {
              '@type': 'ListItem',
              position: 3,
              name: meta.ogTitle || meta.title || siteName,
              item: canonicalUrl,
            },
          ]
        : [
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
              item: canonicalUrl,
            },
          ];

    return {
      '@context': 'https://schema.org',
      '@graph': [
        collectionNode,
        {
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbItems,
        },
      ],
    };
  }

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: siteName,
        description: meta.description || meta.ogDescription || siteName,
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
        name: meta.title || siteName,
        description: meta.ogDescription || meta.description || siteName,
        url: canonicalUrl,
        inLanguage: inLang,
        ...(meta.ogImage ? { image: meta.ogImage } : {}),
      },
    ],
  };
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

function rewriteHtmlWithMeta(htmlResponse, meta) {
  const ogImg = String(meta.ogImage || '').trim();
  const hasImage = Boolean(ogImg);
  const isHttpsImage = hasImage && ogImg.startsWith('https://');
  const hasExactDims = hasImage && Boolean(meta.ogImageWidth) && Boolean(meta.ogImageHeight);
  const imgType = hasImage ? meta.imageType || inferImageMimeType(ogImg) : '';

  const customSnippets = meta.customSnippets && meta.customSnippets.enabled ? meta.customSnippets : null;
  const customHeadHtml = customSnippets ? String(customSnippets.headHtml || '').trim() : '';
  const customBodyHtml = customSnippets ? String(customSnippets.bodyHtml || '').trim() : '';
  const customHeadSig = customHeadHtml ? computeSnippetSignature(customHeadHtml) : '';
  const customBodySig = customBodyHtml ? computeSnippetSignature(customBodyHtml) : '';

  const articleTagsHtml =
    meta.ogType === 'article'
      ? [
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
          .join('\n    ')
      : '';

  const jsonLdString = JSON.stringify(buildEdgeJsonLd(meta)).replace(/</g, '\\u003c');
  const initialNotesScript =
    Array.isArray(meta.initialNotes) && meta.initialNotes.length > 0
      ? `<script id="devlog-initial-notes">window.__DEVLOG_INITIAL_NOTES__=${JSON.stringify(
          meta.initialNotes
        ).replace(/</g, '\\u003c')};</script>`
      : '';
  const slugMatchForComments = String(meta.canonicalUrl || '').match(/\/note\/([^/?#]+)/);
  const articleSlugForComments = slugMatchForComments?.[1]
    ? decodeURIComponent(slugMatchForComments[1]).trim().toLowerCase()
    : '';
  const initialCommentsScript =
    meta.ogType === 'article' &&
    meta.kind === 'note' &&
    articleSlugForComments &&
    (Array.isArray(meta.initialComments) || meta.commentsPublicConfig)
      ? `<script id="devlog-initial-comments">window.__DEVLOG_INITIAL_COMMENTS__=${JSON.stringify({
          slug: articleSlugForComments,
          comments: Array.isArray(meta.initialComments) ? meta.initialComments : [],
          totalCount: Number(meta.approvedCommentCount || 0),
          settings: meta.commentsPublicConfig || null,
        }).replace(/</g, '\\u003c')};</script>`
      : '';
  const ssrArticleCommentsHtml = buildArticleSsrCommentsHtml(meta);

  return new HTMLRewriter()
    .on('html', {
      element(el) {
        if (meta.shortLang) el.setAttribute('lang', meta.shortLang);
      },
    })
    .on('title', {
      element(el) {
        el.setInnerContent(meta.title || meta.siteName || 'Mind Log');
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute('content', meta.description || '');
      },
    })
    .on('meta[name="author"]', {
      element(el) {
        if (meta.author || meta.siteName) {
          el.setAttribute('content', meta.author || meta.siteName || 'Mind Log');
        } else {
          el.remove();
        }
      },
    })
    .on('meta[name="robots"]', {
      element(el) {
        el.setAttribute('content', meta.robots || 'index, follow');
      },
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute('content', meta.ogType || 'website');
      },
    })
    .on('meta[property="og:locale"]', {
      element(el) {
        el.setAttribute('content', meta.locale || 'id_ID');
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute('content', meta.canonicalUrl || '');
      },
    })
    .on('meta[property="og:site_name"]', {
      element(el) {
        el.setAttribute('content', meta.siteName || 'Mind Log');
      },
    })
    .on('meta[property="og:updated_time"]', {
      element(el) {
        if (meta.updatedTime) el.setAttribute('content', meta.updatedTime);
        else el.remove();
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute('content', meta.ogTitle || meta.title || '');
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute('content', meta.ogDescription || meta.description || '');
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        if (hasImage) el.setAttribute('content', ogImg);
        else el.remove();
      },
    })
    .on('meta[property="og:image:secure_url"]', {
      element(el) {
        if (isHttpsImage) el.setAttribute('content', ogImg);
        else el.remove();
      },
    })
    .on('meta[property="og:image:type"]', {
      element(el) {
        if (hasImage && imgType) el.setAttribute('content', imgType);
        else el.remove();
      },
    })
    .on('meta[property="og:image:width"]', {
      element(el) {
        if (hasExactDims) el.setAttribute('content', String(meta.ogImageWidth));
        else el.remove();
      },
    })
    .on('meta[property="og:image:height"]', {
      element(el) {
        if (hasExactDims) el.setAttribute('content', String(meta.ogImageHeight));
        else el.remove();
      },
    })
    .on('meta[property="og:image:alt"]', {
      element(el) {
        if (hasImage) el.setAttribute('content', meta.imageAlt || meta.ogTitle || meta.siteName || '');
        else el.remove();
      },
    })
    .on('meta[name="twitter:url"]', {
      element(el) {
        el.setAttribute('content', meta.canonicalUrl || '');
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute('content', meta.ogTitle || meta.title || '');
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute('content', meta.ogDescription || meta.description || '');
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        if (hasImage) el.setAttribute('content', ogImg);
        else el.remove();
      },
    })
    .on('meta[name="twitter:image:alt"]', {
      element(el) {
        if (hasImage) el.setAttribute('content', meta.imageAlt || meta.ogTitle || meta.siteName || '');
        else el.remove();
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute('href', meta.canonicalUrl || '');
      },
    })
    .on('script#devlog-jsonld', {
      element(el) {
        el.setInnerContent(jsonLdString, { html: false });
      },
    })
    .on('head', {
      element(el) {
        if (initialNotesScript) {
          el.append(`\n    ${initialNotesScript}\n`, { html: true });
        }
        if (initialCommentsScript) {
          el.append(`\n    ${initialCommentsScript}\n`, { html: true });
        }
        if (articleTagsHtml) {
          el.append(`\n    ${articleTagsHtml}\n`, { html: true });
        }
        if (customHeadHtml && customHeadSig) {
          el.append(
            `\n    <meta name="mindlog-ssr-snippets-head" content="${customHeadSig}" />\n    ${customHeadHtml}\n`,
            { html: true }
          );
        }
        if (customBodyHtml && customBodySig) {
          el.append(
            `\n    <meta name="mindlog-ssr-snippets-body" content="${customBodySig}" />\n`,
            { html: true }
          );
        }
      },
    })
    .on('div#root', {
      element(el) {
        if (ssrArticleCommentsHtml) {
          el.setInnerContent(ssrArticleCommentsHtml, { html: true });
        }
      },
    })
    .on('body', {
      element(el) {
        if (customBodyHtml && customBodySig) {
          el.append(`\n    ${customBodyHtml}\n`, { html: true });
        }
      },
    })
    .transform(htmlResponse);
}

async function proxyWorkerImageRequest(request, url, workerUrl) {
  const targetPath = `${url.pathname}${url.search}`;
  const buildHeaders = (srcHeaders, bodyLen) => {
    const out = new Headers();
    out.set('Content-Type', srcHeaders.get('Content-Type') || inferImageMimeType(url.pathname));
    if (bodyLen !== null && bodyLen !== undefined) {
      out.set('Content-Length', String(bodyLen));
    } else if (srcHeaders.get('Content-Length')) {
      out.set('Content-Length', srcHeaders.get('Content-Length'));
    }
    out.set('Accept-Ranges', 'bytes');
    out.set('Content-Disposition', 'inline');
    out.set('Cache-Control', 'public, max-age=31536000, immutable');
    out.set('Access-Control-Allow-Origin', '*');
    out.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    out.set('X-Content-Type-Options', 'nosniff');
    return out;
  };

  const tryFetch = async (method, pathWithSearch) => {
    return fetch(`${workerUrl}${pathWithSearch}`, {
      method,
      signal: AbortSignal.timeout(4000),
    });
  };

  try {
    let upstream = await tryFetch(request.method, targetPath);
    if (!upstream.ok && /\.(?:webp|jpe?g|png|gif|avif|svg)$/i.test(url.pathname)) {
      const strippedPath = `${url.pathname.replace(/\.(?:webp|jpe?g|png|gif|avif|svg)$/i, '')}${url.search}`;
      upstream = await tryFetch(request.method, strippedPath);
    }

    // Fallback: jika Worker lama mengembalikan 404/405 untuk HEAD, ambil via GET lalu balas HEAD 200
    if (request.method === 'HEAD' && (upstream.status === 404 || upstream.status === 405)) {
      let getRes = await tryFetch('GET', targetPath);
      if (!getRes.ok && /\.(?:webp|jpe?g|png|gif|avif|svg)$/i.test(url.pathname)) {
        const strippedPath = `${url.pathname.replace(/\.(?:webp|jpe?g|png|gif|avif|svg)$/i, '')}${url.search}`;
        getRes = await tryFetch('GET', strippedPath);
      }
      if (!getRes.ok) {
        return new Response('Image not found', { status: getRes.status });
      }
      const buf = await getRes.arrayBuffer();
      return new Response(null, {
        status: 200,
        headers: buildHeaders(getRes.headers, buf.byteLength),
      });
    }

    if (!upstream.ok) {
      return new Response('Image not found', { status: upstream.status });
    }

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: buildHeaders(upstream.headers, null),
      });
    }

    const buf = await upstream.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: buildHeaders(upstream.headers, buf.byteLength),
    });
  } catch {
    return new Response('Image gateway error', { status: 502 });
  }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  if (url.pathname.startsWith('/api/images/')) {
    const devlogCfg = await loadStaticSiteConfig(context, url.origin);
    const workerUrl = String(
      env.D1_WORKER_URL ||
        env.VITE_D1_WORKER_URL ||
        devlogCfg?.d1?.workerUrl ||
        ''
    )
      .trim()
      .replace(/\/+$/, '');
    if (workerUrl) {
      return proxyWorkerImageRequest(request, url, workerUrl);
    }
    return context.next();
  }

  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/functions/') ||
    STATIC_EXT_RE.test(url.pathname)
  ) {
    return context.next();
  }

  const cleanReqPath = url.pathname.replace(/\/+$/, '') || '/';
  const tagParam = String(url.searchParams.get('tag') || '')
    .replace(/^#+/, '')
    .trim();
  if (cleanReqPath === '/' && tagParam) {
    const redirectUrl = new URL(url.toString());
    redirectUrl.pathname = `/tag/${encodeURIComponent(tagParam)}`;
    redirectUrl.searchParams.delete('tag');
    return Response.redirect(redirectUrl.toString(), 301);
  }

  const indexAssetRes = await env.ASSETS.fetch(
    new Request(`${url.origin}/index.html`, { method: 'GET' })
  );
  if (!indexAssetRes.ok) {
    return context.next();
  }

  const devlogCfg = await loadStaticSiteConfig(context, url.origin);
  const workerUrl = String(
    env.D1_WORKER_URL ||
      env.VITE_D1_WORKER_URL ||
      devlogCfg?.d1?.workerUrl ||
      ''
  )
    .trim()
    .replace(/\/+$/, '');

  const queryParam = String(url.searchParams.get('q') || '').trim();
  let meta = null;
  if (devlogCfg?.storageMode === 'd1' && workerUrl) {
    try {
      const seoUrl = `${workerUrl}/api/seo-meta?path=${encodeURIComponent(
        url.pathname
      )}&origin=${encodeURIComponent(url.origin)}${
        tagParam ? `&tag=${encodeURIComponent(tagParam)}` : ''
      }${queryParam ? `&q=${encodeURIComponent(queryParam)}` : ''}`;
      const seoRes = await fetch(seoUrl, {
        headers: {
          Accept: 'application/json',
          'X-Original-User-Agent': request.headers.get('User-Agent') || '',
          'X-Original-Referer': request.headers.get('Referer') || '',
          'X-Original-Country': request.headers.get('CF-IPCountry') || '',
        },
        signal: AbortSignal.timeout(2500),
      });
      if (seoRes.ok) {
        meta = await seoRes.json();
      }
    } catch {
      meta = null;
    }
  }

  if (!meta) {
    meta = await resolveFallbackMeta(url, devlogCfg, workerUrl);
  }

  // Sajikan og:image via domain utama (same-origin proxy /api/images/*) agar WhatsApp Desktop/Mobile konsisten
  if (workerUrl && meta?.ogImage && String(meta.ogImage).startsWith(`${workerUrl}/api/images/`)) {
    meta = {
      ...meta,
      ogImage: `${url.origin}${String(meta.ogImage).slice(workerUrl.length)}`,
    };
  }

  const isAdminPath = url.pathname.replace(/\/+$/, '') === '/admin';
  const fallbackSnippets = devlogCfg?.site?.customSnippets;
  if (!meta.customSnippets && fallbackSnippets && fallbackSnippets.enabled) {
    if (!(fallbackSnippets.publicOnly !== false && isAdminPath)) {
      meta = {
        ...meta,
        customSnippets: fallbackSnippets,
      };
    }
  }

  const headers = new Headers(indexAssetRes.headers);
  headers.set('Content-Type', 'text/html; charset=utf-8');
  headers.set(
    'Cache-Control',
    url.pathname.startsWith('/admin')
      ? 'no-store'
      : 'public, max-age=60, stale-while-revalidate=300'
  );

  const baseHtmlRes = new Response(indexAssetRes.body, {
    status: 200,
    headers,
  });

  return rewriteHtmlWithMeta(baseHtmlRes, meta);
}
