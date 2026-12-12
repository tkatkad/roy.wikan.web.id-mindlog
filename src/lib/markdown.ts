import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { ContentSegment, LockedBlock, Note, NoteStatus } from '../types/note';

// Konfigurasi marked agar aman dan mendukung GFM (tabel, strikethrough, task list)
marked.setOptions({
  gfm: true,
  breaks: true,
});

const LOCKED_BLOCK_REGEX = /:::locked(?:\{([^}]*)\})?\s*\n([\s\S]*?)\n:::/g;

function parseBlockAttributes(attrString: string | undefined): { id: string; hint: string } {
  const result = {
    id: `sec-${Math.random().toString(36).slice(2, 8)}`,
    hint: 'Konten Terenkripsi',
  };
  if (!attrString) return result;

  const idMatch = attrString.match(/id="([^"]*)"/);
  const hintMatch = attrString.match(/hint="([^"]*)"/);

  if (idMatch?.[1]) result.id = idMatch[1];
  if (hintMatch?.[1]) result.hint = hintMatch[1];
  return result;
}

/**
 * Memisahkan Markdown menjadi segmen publik (`markdown`) dan segmen terenkripsi (`locked`).
 * Memastikan blok terenkripsi TIDAK PERNAH diproses sebagai HTML biasa atau masuk ke SEO/JSON-LD.
 */
export function splitContentSegments(contentMd: string): ContentSegment[] {
  const normalized = contentMd.replace(/\r\n/g, '\n');
  const segments: ContentSegment[] = [];
  let lastIndex = 0;

  LOCKED_BLOCK_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = LOCKED_BLOCK_REGEX.exec(normalized)) !== null) {
    const start = match.index;
    if (start > lastIndex) {
      const mdPart = normalized.slice(lastIndex, start).trim();
      if (mdPart) {
        segments.push({ type: 'markdown', content: mdPart });
      }
    }

    const attrs = parseBlockAttributes(match[1]);
    const payload = match[2].trim();
    const block: LockedBlock = {
      id: attrs.id,
      hint: attrs.hint,
      payload,
      rawBlock: match[0],
    };
    segments.push({
      type: 'locked',
      content: payload,
      lockedBlock: block,
    });

    lastIndex = LOCKED_BLOCK_REGEX.lastIndex;
  }

  if (lastIndex < normalized.length) {
    const tail = normalized.slice(lastIndex).trim();
    if (tail) {
      segments.push({ type: 'markdown', content: tail });
    }
  }

  return segments;
}

export function countLockedBlocks(contentMd: string): number {
  return splitContentSegments(contentMd).filter((s) => s.type === 'locked').length;
}

export function buildLockedBlockMarkup(
  id: string,
  hint: string,
  encryptedPayload: string,
  en = false
): string {
  const safeHint = hint.replace(/"/g, "'").trim() || (en ? 'Encrypted Section' : 'Bagian Terenkripsi');
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '') || `sec-${Date.now().toString(36)}`;
  return `:::locked{id="${safeHint ? safeId : 'sec'}" hint="${safeHint}" v="1"}\n${encryptedPayload}\n:::`;
}

/**
 * Merender Markdown menjadi HTML yang sudah disanitasi ketat oleh DOMPurify.
 */
export function renderSafeMarkdownHtml(markdownText: string): string {
  const rawHtml = marked.parse(markdownText, { async: false }) as string;
  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$)|data:image\/(?:webp|png|jpeg|gif);base64,)/i,
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover'],
  });
}

export interface BodyH1IssueSample {
  line: number;
  kind: 'duplicate-leading' | 'extra-h1';
  syntax: 'markdown-hash' | 'setext-equals' | 'html-h1';
  text: string;
}

export interface BodyH1InspectionResult {
  hasIssues: boolean;
  duplicateLeadingCount: number;
  extraH1Count: number;
  totalH1Count: number;
  samples: BodyH1IssueSample[];
}

export interface BodyH1SanitizeResult {
  contentMd: string;
  removedLeadingH1: boolean;
  demotedCount: number;
  changed: boolean;
}

function normalizeHeadingTextForCompare(raw: string): string {
  return String(raw || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[`*_~]+/g, '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHeadingDuplicateOfArticleTitle(headingText: string, articleTitle: string): boolean {
  const normH = normalizeHeadingTextForCompare(headingText);
  const normT = normalizeHeadingTextForCompare(articleTitle);
  if (!normH || !normT) return false;
  if (normH === normT) return true;
  if (normH.length >= 16 && normT.length >= 16) {
    if (normH.includes(normT) || normT.includes(normH)) return true;
  }
  return false;
}

/**
 * Memeriksa & memperbaiki heading H1 di dalam body artikel (# tunggal, garis bawah ===,
 * atau tag HTML <h1>...</h1>) tanpa menyentuh tanda # di dalam blok kode maupun blok :::locked:::.
 */
function processBodyHeadingsH1(
  contentMd: string,
  articleTitle = ''
): BodyH1SanitizeResult & { samples: BodyH1IssueSample[]; duplicateLeadingCount: number } {
  if (!contentMd) {
    return {
      contentMd,
      removedLeadingH1: false,
      demotedCount: 0,
      changed: false,
      samples: [],
      duplicateLeadingCount: 0,
    };
  }

  const normalizedInput = contentMd.replace(/\r\n/g, '\n');
  const lines = normalizedInput.split('\n');
  const out: string[] = [];
  let activeFenceChar: '`' | '~' | null = null;
  let activeFenceLen = 0;
  let inLockedBlock = false;
  let seenBodyContent = false;
  let removedLeadingH1 = false;
  let duplicateLeadingCount = 0;
  let demotedCount = 0;
  const samples: BodyH1IssueSample[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!activeFenceChar) {
      if (!inLockedBlock && /^:::locked(?:\{[^}]*\})?\s*$/.test(trimmed)) {
        inLockedBlock = true;
        seenBodyContent = true;
        out.push(line);
        continue;
      }
      if (inLockedBlock) {
        out.push(line);
        if (/^:::\s*$/.test(trimmed)) {
          inLockedBlock = false;
        }
        continue;
      }
    }

    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const fChar = marker[0] as '`' | '~';
      if (!activeFenceChar) {
        activeFenceChar = fChar;
        activeFenceLen = marker.length;
      } else if (activeFenceChar === fChar && marker.length >= activeFenceLen && trimmed === marker) {
        activeFenceChar = null;
        activeFenceLen = 0;
      }
      seenBodyContent = true;
      out.push(line);
      continue;
    }

    if (activeFenceChar) {
      out.push(line);
      continue;
    }

    if (!trimmed) {
      if (seenBodyContent || out.length > 0) {
        out.push(line);
      }
      continue;
    }

    // 1. Markdown ATX single-# heading (`# Judul` -> hapus bila duplikat awal, atau turunkan jadi `## Judul`)
    const atxH1 = line.match(/^([ \t]{0,3})#(?!#)[ \t]+(.+?)(?:[ \t]+#+)?$/);
    if (atxH1) {
      const headingInner = atxH1[2].trim();
      if (!seenBodyContent && isHeadingDuplicateOfArticleTitle(headingInner, articleTitle)) {
        removedLeadingH1 = true;
        duplicateLeadingCount += 1;
        samples.push({
          line: i + 1,
          kind: 'duplicate-leading',
          syntax: 'markdown-hash',
          text: headingInner,
        });
        continue;
      }
      demotedCount += 1;
      seenBodyContent = true;
      samples.push({
        line: i + 1,
        kind: 'extra-h1',
        syntax: 'markdown-hash',
        text: headingInner,
      });
      out.push(`${atxH1[1]}## ${headingInner}`);
      continue;
    }

    // 2. Setext H1 (`Judul\n====`)
    const nextLineTrimmed = lines[i + 1]?.trim() || '';
    if (
      /^={3,}$/.test(nextLineTrimmed) &&
      !/^(?:#|>|[-*+]\s|\d+[.)]\s|:::|```|~~~|<h[1-6]\b)/i.test(trimmed)
    ) {
      if (!seenBodyContent && isHeadingDuplicateOfArticleTitle(trimmed, articleTitle)) {
        removedLeadingH1 = true;
        duplicateLeadingCount += 1;
        samples.push({
          line: i + 1,
          kind: 'duplicate-leading',
          syntax: 'setext-equals',
          text: trimmed,
        });
        i += 1;
        continue;
      }
      demotedCount += 1;
      seenBodyContent = true;
      samples.push({
        line: i + 1,
        kind: 'extra-h1',
        syntax: 'setext-equals',
        text: trimmed,
      });
      out.push(`## ${trimmed}`);
      i += 1;
      continue;
    }

    // 3. Tag HTML <h1>...</h1> (satu baris berdiri sendiri, multi-baris, maupun inline)
    if (/<h1(?:\s[^>]*)?>/i.test(line)) {
      const standaloneHtmlH1 = trimmed.match(/^<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>$/i);
      if (standaloneHtmlH1) {
        const innerText = standaloneHtmlH1[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        if (!seenBodyContent && innerText && isHeadingDuplicateOfArticleTitle(innerText, articleTitle)) {
          removedLeadingH1 = true;
          duplicateLeadingCount += 1;
          samples.push({
            line: i + 1,
            kind: 'duplicate-leading',
            syntax: 'html-h1',
            text: innerText,
          });
          continue;
        }
        demotedCount += 1;
        seenBodyContent = true;
        samples.push({
          line: i + 1,
          kind: 'extra-h1',
          syntax: 'html-h1',
          text: innerText || standaloneHtmlH1[1].trim(),
        });
        out.push(`## ${innerText || standaloneHtmlH1[1].trim()}`);
        continue;
      }

      // Tangani blok <h1> multi-baris atau tag <h1> inline
      if (!/<\/h1>/i.test(line)) {
        // Multi-line <h1>...\n...</h1>
        let endIdx = i;
        while (endIdx + 1 < lines.length && !/<\/h1>/i.test(lines[endIdx])) {
          endIdx += 1;
        }
        if (endIdx > i && /<\/h1>/i.test(lines[endIdx])) {
          const combinedRaw = lines.slice(i, endIdx + 1).join(' ');
          const multiMatch = combinedRaw.trim().match(/^<h1(?:\s[^>]*)?>([\s\S]*?)<\/h1>$/i);
          if (multiMatch) {
            const innerText = multiMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
            if (!seenBodyContent && innerText && isHeadingDuplicateOfArticleTitle(innerText, articleTitle)) {
              removedLeadingH1 = true;
              duplicateLeadingCount += 1;
              samples.push({
                line: i + 1,
                kind: 'duplicate-leading',
                syntax: 'html-h1',
                text: innerText,
              });
              i = endIdx;
              continue;
            }
            demotedCount += 1;
            seenBodyContent = true;
            samples.push({
              line: i + 1,
              kind: 'extra-h1',
              syntax: 'html-h1',
              text: innerText || multiMatch[1].trim(),
            });
            out.push(`## ${innerText || multiMatch[1].trim()}`);
            i = endIdx;
            continue;
          }
        }
      }

      const replacedLine = line
        .replace(/<h1(\b[^>]*)?>/gi, '<h2$1>')
        .replace(/<\/h1>/gi, '</h2>');
      if (replacedLine !== line) {
        const strippedText = line.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        demotedCount += 1;
        samples.push({
          line: i + 1,
          kind: 'extra-h1',
          syntax: 'html-h1',
          text: strippedText || '<h1>',
        });
      }
      seenBodyContent = true;
      out.push(replacedLine);
      continue;
    }

    seenBodyContent = true;
    out.push(line);
  }

  const nextContent = out.join('\n').replace(/^\n+/, '').trim();
  const changed = removedLeadingH1 || demotedCount > 0;
  return {
    contentMd: changed ? nextContent : contentMd,
    removedLeadingH1,
    demotedCount,
    changed,
    samples,
    duplicateLeadingCount,
  };
}

export function inspectBodyHeadingsH1(
  contentMd: string,
  articleTitle = ''
): BodyH1InspectionResult {
  const res = processBodyHeadingsH1(contentMd, articleTitle);
  return {
    hasIssues: res.duplicateLeadingCount > 0 || res.demotedCount > 0,
    duplicateLeadingCount: res.duplicateLeadingCount,
    extraH1Count: res.demotedCount,
    totalH1Count: res.duplicateLeadingCount + res.demotedCount,
    samples: res.samples.slice(0, 6),
  };
}

export function sanitizeBodyHeadingsH1(
  contentMd: string,
  articleTitle = ''
): BodyH1SanitizeResult {
  const res = processBodyHeadingsH1(contentMd, articleTitle);
  return {
    contentMd: res.contentMd,
    removedLeadingH1: res.removedLeadingH1,
    demotedCount: res.demotedCount,
    changed: res.changed,
  };
}

/**
 * Membagi HTML artikel yang sudah disanitasi menjadi dua bagian di tengah-tengah blok
 * untuk penempatan iklan In-Article tanpa memutus paragraf dari heading-nya.
 * Mengembalikan null jika artikel terlalu pendek (< 4 blok elemen).
 */
export function splitHtmlForMidArticleAd(
  safeHtml: string
): { beforeHtml: string; afterHtml: string } | null {
  if (!safeHtml || typeof DOMParser === 'undefined') return null;

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
  const blocks = Array.from(doc.body.children);
  if (blocks.length < 4) return null;

  let splitIdx = Math.floor(blocks.length / 2);
  const isHeading = (el: Element | undefined) =>
    Boolean(el && /^H[1-6]$/.test(el.tagName));

  if (isHeading(blocks[splitIdx - 1])) {
    if (splitIdx - 1 >= 2) {
      splitIdx -= 1;
    } else if (splitIdx + 1 <= blocks.length - 2) {
      splitIdx += 1;
    } else {
      return null;
    }
  }

  if (splitIdx < 2 || splitIdx >= blocks.length - 1) return null;

  const beforeHtml = blocks
    .slice(0, splitIdx)
    .map((el) => el.outerHTML)
    .join('\n');
  const afterHtml = blocks
    .slice(splitIdx)
    .map((el) => el.outerHTML)
    .join('\n');

  if (!beforeHtml || !afterHtml) return null;
  return { beforeHtml, afterHtml };
}

export interface MidArticleChunk {
  html: string;
  insertAfter?: 'related' | 'midAd';
}

/**
 * Membagi HTML artikel menjadi beberapa potongan untuk menyisipkan box "Baca Juga :"
 * dan/atau slot iklan Mid-Article secara terpisah di tengah perjalanan baca tanpa memutus heading.
 */
export function splitHtmlForMidArticleInsertions(
  safeHtml: string,
  options: { wantInlineRelated: boolean; wantMidAd: boolean }
): MidArticleChunk[] | null {
  const { wantInlineRelated, wantMidAd } = options;
  if ((!wantInlineRelated && !wantMidAd) || !safeHtml || typeof DOMParser === 'undefined') {
    return null;
  }

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
  const blocks = Array.from(doc.body.children);
  const total = blocks.length;
  if (total < 3) return null;

  const isHeading = (el: Element | undefined) =>
    Boolean(el && /^H[1-6]$/.test(el.tagName));

  const isSafeSplit = (idx: number, minAfter = 1): boolean => {
    if (idx < 2 || idx > total - minAfter) return false;
    if (isHeading(blocks[idx - 1])) return false;
    if (idx === total - 1 && isHeading(blocks[idx])) return false;
    return true;
  };

  const findNearestSafeSplit = (
    targetIdx: number,
    minIdx: number,
    maxIdx: number,
    minAfter = 1
  ): number | null => {
    let best: number | null = null;
    let bestDist = Infinity;
    for (let i = Math.max(2, minIdx); i <= Math.min(total - minAfter, maxIdx); i++) {
      if (!isSafeSplit(i, minAfter)) continue;
      const dist = Math.abs(i - targetIdx);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best;
  };

  const sliceHtml = (start: number, end: number) =>
    blocks
      .slice(start, end)
      .map((el) => el.outerHTML)
      .join('\n');

  if (wantInlineRelated && wantMidAd && total >= 5) {
    const firstIdx = findNearestSafeSplit(Math.round(total * 0.36), 2, total - 3, 2);
    const secondIdx =
      firstIdx !== null
        ? findNearestSafeSplit(Math.round(total * 0.68), firstIdx + 2, total - 1, 1)
        : null;

    if (firstIdx !== null && secondIdx !== null) {
      const p1 = sliceHtml(0, firstIdx);
      const p2 = sliceHtml(firstIdx, secondIdx);
      const p3 = sliceHtml(secondIdx, total);
      if (p1 && p2 && p3) {
        return [
          { html: p1, insertAfter: 'related' },
          { html: p2, insertAfter: 'midAd' },
          { html: p3 },
        ];
      }
    }
  }

  // Kasus 1 sisipan utama (atau artikel 4 blok yang memakai 1 titik tengah)
  if (wantMidAd && !wantInlineRelated) {
    if (total < 4) return null;
    const midIdx = findNearestSafeSplit(Math.floor(total / 2), 2, total - 1, 1);
    if (midIdx === null) return null;
    const p1 = sliceHtml(0, midIdx);
    const p2 = sliceHtml(midIdx, total);
    if (!p1 || !p2) return null;
    return [{ html: p1, insertAfter: 'midAd' }, { html: p2 }];
  }

  if (wantInlineRelated) {
    const minAfter = total >= 4 ? 2 : 1;
    let relIdx = findNearestSafeSplit(Math.round(total * 0.48), 2, total - minAfter, minAfter);
    if (relIdx === null && total >= 4) {
      relIdx = findNearestSafeSplit(Math.round(total * 0.48), 2, total - 1, 1);
    }
    if (relIdx === null) return null;
    const p1 = sliceHtml(0, relIdx);
    const p2 = sliceHtml(relIdx, total);
    if (!p1 || !p2) return null;
    return [{ html: p1, insertAfter: 'related' }, { html: p2 }];
  }

  return null;
}

export type ArticleTocTag =
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'blockquote'
  | 'p'
  | 'li'
  | 'b'
  | 'strong'
  | 'em';

export interface ArticleTocItem {
  id: string;
  text: string;
  tag: ArticleTocTag;
  level: 0 | 1 | 2 | 3 | 4;
  isQuote: boolean;
}

function clampTocPreviewText(raw: string, maxLen: number): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxLen) return clean;

  const limit = Math.max(16, maxLen - 1);
  const sliced = clean.slice(0, limit).trimEnd();
  const lastSpace = sliced.lastIndexOf(' ');
  const wordBounded =
    lastSpace >= Math.floor(limit * 0.45) ? sliced.slice(0, lastSpace) : sliced;
  const rtrimmed = wordBounded
    .replace(/[\s.,;:!?/\\\-–—([{"'`‘“]+$/u, '')
    .trimEnd();

  return `${rtrimmed || sliced.trimEnd()}…`;
}

function hasLeadInColon(raw: string): boolean {
  const rtrimmed = raw.replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return withoutUrlsAndTimes.includes(':');
}

function extractDirectLiText(liEl: Element): string {
  const clone = liEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('ul, ol, pre').forEach((sub) => sub.remove());
  return (clone.textContent || '').replace(/\s+/g, ' ').trim();
}

function allocateUniqueAnchorId(
  el: Element,
  baseText: string,
  prefix: string,
  fallbackLabel: string,
  usedIds: Set<string>,
  countFallback: number
): string {
  const existingId = (el.getAttribute('id') || '').trim();
  let baseId = existingId && !usedIds.has(existingId) ? existingId : '';
  if (!baseId) {
    const slugged = slugifyTitle(baseText);
    if (slugged) {
      baseId = prefix ? `${prefix}-${slugged}` : slugged;
    } else {
      baseId = `${fallbackLabel}-${countFallback}`;
    }
  }
  let uniqueId = baseId;
  let suffix = 2;
  while (usedIds.has(uniqueId)) {
    uniqueId = `${baseId}-${suffix}`;
    suffix += 1;
  }
  usedIds.add(uniqueId);
  el.setAttribute('id', uniqueId);
  return uniqueId;
}

function endsWithLeadInColon(raw: string): boolean {
  const rtrimmed = raw.replace(/\s+/g, ' ').trimEnd();
  if (!rtrimmed) return false;
  const withoutUrlsAndTimes = rtrimmed
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  return /:\s*$/.test(withoutUrlsAndTimes);
}

interface DomEmphasizedSubPoint {
  el: Element;
  tag: 'b' | 'strong' | 'em';
  seed: string;
}

function splitParagraphIntoLineRuns(pEl: Element): ChildNode[][] {
  const runs: ChildNode[][] = [];
  let current: ChildNode[] = [];

  for (const child of Array.from(pEl.childNodes)) {
    if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'br') {
      if (current.some((n) => n.nodeType === 1 || (n.nodeType === 3 && (n.textContent || '').trim()))) {
        runs.push(current);
      }
      current = [];
    } else {
      current.push(child);
    }
  }

  if (current.some((n) => n.nodeType === 1 || (n.nodeType === 3 && (n.textContent || '').trim()))) {
    runs.push(current);
  }

  return runs;
}

function extractEmphasizedSubPointFromDomRun(
  runNodes: ChildNode[]
): DomEmphasizedSubPoint | null {
  let idx = 0;
  while (idx < runNodes.length) {
    const node = runNodes[idx];
    if (node.nodeType === 8) {
      idx += 1;
      continue;
    }
    if (node.nodeType === 3 && !(node.textContent || '').trim()) {
      idx += 1;
      continue;
    }
    break;
  }
  if (idx >= runNodes.length) return null;

  const firstNode = runNodes[idx];
  if (firstNode.nodeType !== 1) return null;
  const firstEl = firstNode as Element;
  const tagLower = firstEl.tagName.toLowerCase();
  if (tagLower !== 'b' && tagLower !== 'strong' && tagLower !== 'em') {
    return null;
  }

  const rawTagText = (firstEl.textContent || '').replace(/\s+/g, ' ').trim();
  if (!rawTagText) return null;

  const withoutUrlsAndTimes = rawTagText
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '');
  const colonInside = /:\s*$/.test(withoutUrlsAndTimes);

  let colonOutside = false;
  if (!colonInside) {
    for (let j = idx + 1; j < runNodes.length; j += 1) {
      const nextNode = runNodes[j];
      if (nextNode.nodeType === 8) continue;
      if (nextNode.nodeType === 3) {
        const txt = nextNode.textContent || '';
        if (!txt) continue;
        colonOutside = /^\s*:/.test(txt);
        break;
      }
      break;
    }
  }

  if (!colonInside && !colonOutside) return null;

  const seed = rawTagText.replace(/[:\s]+$/u, '').trimEnd();
  if (!seed || seed.length > 140) return null;

  return {
    el: firstEl,
    tag: tagLower as 'b' | 'strong' | 'em',
    seed,
  };
}

/**
 * Mengekstrak daftar anchor otomatis dari elemen H2–H6, Blockquote,
 * paragraf pembuka (<p>) yang memuat tanda ":" diikuti daftar <ul><li>...</li></ul>,
 * serta tag <b>... :</b>, <strong> (**... :**), dan <em> (*... :*) sebagai sub pokok pikiran
 * pada HTML publik yang sudah disanitasi DOMPurify.
 */
export function injectTocAnchorsAndCollect(
  safeHtml: string,
  usedIds: Set<string>
): { html: string; items: ArticleTocItem[] } {
  if (!safeHtml || typeof DOMParser === 'undefined') {
    return { html: safeHtml, items: [] };
  }

  const doc = new DOMParser().parseFromString(safeHtml, 'text/html');
  const nodes = Array.from(doc.body.querySelectorAll('h2, h3, h4, h5, h6, blockquote, p, hr'));
  if (nodes.length === 0) {
    return { html: safeHtml, items: [] };
  }

  const items: ArticleTocItem[] = [];
  let currentHeadingDepth: 0 | 1 | 2 | 3 | 4 = 0;
  let hasHeadingSeen = false;
  let activeLeadInLevel: 0 | 1 | 2 | 3 | null = null;

  for (const el of nodes) {
    const rawTag = el.tagName.toLowerCase();

    if (rawTag === 'hr') {
      activeLeadInLevel = null;
      continue;
    }

    const tagLower = rawTag as ArticleTocTag;

    // Lewati blockquote bersarang di dalam blockquote lain agar tidak ganda
    if (tagLower === 'blockquote' && el.parentElement?.closest('blockquote')) {
      continue;
    }

    if (tagLower === 'p') {
      // Hanya proses <p> di alur artikel utama
      if (el.closest('li, blockquote, td, th, pre')) {
        continue;
      }

      const runs = splitParagraphIntoLineRuns(el);
      const subPoints = runs.map((run) => extractEmphasizedSubPointFromDomRun(run));
      const hasSubPoints = subPoints.some(Boolean);
      const nextEl = el.nextElementSibling;

      // Kasus 1: Paragraf lead-in + <ul><li>...</li></ul>
      if (!hasSubPoints && nextEl && nextEl.tagName.toLowerCase() === 'ul') {
        const rawP = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (!rawP || !hasLeadInColon(rawP)) {
          continue;
        }

        const rtrimmedPSeed = rawP.replace(/[:\s]+$/u, '').trimEnd() || rawP;
        const pPreviewText = clampTocPreviewText(rtrimmedPSeed, 72);
        if (!pPreviewText) continue;

        const directLis = Array.from(nextEl.children).filter(
          (child) => child.tagName.toLowerCase() === 'li'
        );
        if (directLis.length === 0) {
          continue;
        }

        const pLevel = (
          hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0
        ) as 0 | 1 | 2 | 3 | 4;

        const pId = allocateUniqueAnchorId(
          el,
          rtrimmedPSeed.split(/\s+/).slice(0, 8).join(' '),
          '',
          'section',
          usedIds,
          items.length + 1
        );

        items.push({
          id: pId,
          text: pPreviewText,
          tag: 'p',
          level: pLevel,
          isQuote: false,
        });

        const liLevel = Math.min(4, pLevel + 1) as 0 | 1 | 2 | 3 | 4;
        for (const liEl of directLis) {
          const rawLi = extractDirectLiText(liEl);
          if (!rawLi) continue;
          const rtrimmedLiSeed = rawLi.replace(/[:\s]+$/u, '').trimEnd() || rawLi;
          const liPreviewText = clampTocPreviewText(rtrimmedLiSeed, 64);
          if (!liPreviewText) continue;

          const liId = allocateUniqueAnchorId(
            liEl,
            rtrimmedLiSeed.split(/\s+/).slice(0, 7).join(' '),
            '',
            'item',
            usedIds,
            items.length + 1
          );

          items.push({
            id: liId,
            text: liPreviewText,
            tag: 'li',
            level: liLevel,
            isQuote: false,
          });
        }
        activeLeadInLevel = null;
        continue;
      }

      // Kasus 2: Paragraf lead-in berakhiran ":" diikuti <p> bersub-pokok <b> / **... :** / *... :*
      if (!hasSubPoints && nextEl && nextEl.tagName.toLowerCase() === 'p') {
        const rawP = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (rawP && endsWithLeadInColon(rawP)) {
          const nextRuns = splitParagraphIntoLineRuns(nextEl);
          if (nextRuns.length > 0 && extractEmphasizedSubPointFromDomRun(nextRuns[0])) {
            const rtrimmedPSeed = rawP.replace(/[:\s]+$/u, '').trimEnd() || rawP;
            const pPreviewText = clampTocPreviewText(rtrimmedPSeed, 72);
            if (pPreviewText) {
              const pLevel = (
                hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0
              ) as 0 | 1 | 2 | 3;

              const pId = allocateUniqueAnchorId(
                el,
                rtrimmedPSeed.split(/\s+/).slice(0, 8).join(' '),
                '',
                'section',
                usedIds,
                items.length + 1
              );

              items.push({
                id: pId,
                text: pPreviewText,
                tag: 'p',
                level: pLevel,
                isQuote: false,
              });
              activeLeadInLevel = pLevel;
            }
          }
        }
        continue;
      }

      // Kasus 3: Di dalam <p> terdapat satu atau lebih baris <b>... :</b>, **... :**, atau *... :*
      if (hasSubPoints) {
        for (let rIdx = 0; rIdx < runs.length; rIdx += 1) {
          const sub = subPoints[rIdx];
          if (rIdx === 0 && !sub && runs.length > 1 && subPoints[1]) {
            const firstLineText = runs[0]
              .map((n) => n.textContent || '')
              .join('')
              .replace(/\s+/g, ' ')
              .trim();
            if (firstLineText && endsWithLeadInColon(firstLineText)) {
              const rtrimmedPSeed = firstLineText.replace(/[:\s]+$/u, '').trimEnd() || firstLineText;
              const pPreviewText = clampTocPreviewText(rtrimmedPSeed, 72);
              if (pPreviewText) {
                const pLevel = (
                  hasHeadingSeen ? Math.min(3, currentHeadingDepth + 1) : 0
                ) as 0 | 1 | 2 | 3;

                const pId = allocateUniqueAnchorId(
                  el,
                  rtrimmedPSeed.split(/\s+/).slice(0, 8).join(' '),
                  '',
                  'section',
                  usedIds,
                  items.length + 1
                );

                items.push({
                  id: pId,
                  text: pPreviewText,
                  tag: 'p',
                  level: pLevel,
                  isQuote: false,
                });
                activeLeadInLevel = pLevel;
              }
            }
          }

          if (sub) {
            const subLevel = (
              activeLeadInLevel !== null
                ? Math.min(4, activeLeadInLevel + 1)
                : hasHeadingSeen
                ? Math.min(4, currentHeadingDepth + 1)
                : 0
            ) as 0 | 1 | 2 | 3 | 4;

            const previewText = clampTocPreviewText(sub.seed, 64);
            if (!previewText) continue;

            const subId = allocateUniqueAnchorId(
              sub.el,
              sub.seed.split(/\s+/).slice(0, 7).join(' '),
              '',
              'item',
              usedIds,
              items.length + 1
            );

            items.push({
              id: subId,
              text: previewText,
              tag: sub.tag,
              level: subLevel,
              isQuote: false,
            });
          }
        }
      }
      continue;
    }

    const rawText = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawText) continue;

    const isQuote = tagLower === 'blockquote';
    const previewText = clampTocPreviewText(rawText, isQuote ? 64 : 72);
    if (!previewText) continue;

    activeLeadInLevel = null;

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (isQuote) {
      level = Math.min(2, currentHeadingDepth) as 0 | 1 | 2;
    } else {
      const hNum = Number(tagLower.slice(1));
      const depth = Math.max(0, Math.min(4, hNum - 2)) as 0 | 1 | 2 | 3 | 4;
      level = depth;
      currentHeadingDepth = depth;
      hasHeadingSeen = true;
    }

    const uniqueId = allocateUniqueAnchorId(
      el,
      isQuote ? rawText.split(/\s+/).slice(0, 7).join(' ') : rawText,
      isQuote ? 'quote' : '',
      isQuote ? 'quote' : 'section',
      usedIds,
      items.length + 1
    );

    items.push({
      id: uniqueId,
      text: previewText,
      tag: tagLower,
      level,
      isQuote,
    });
  }

  return {
    html: doc.body.innerHTML,
    items,
  };
}

/**
 * Mengekstrak daftar TOC HANYA dari segmen Markdown publik dengan urutan ID anchor
 * identik seperti tampilan artikel — digunakan untuk pengayaan JSON-LD & metadata SEO.
 */
export function extractPublicTocItemsFromNote(
  contentMd: string,
  articleTitle = ''
): ArticleTocItem[] {
  if (!contentMd || typeof DOMParser === 'undefined') return [];
  const safeBody = sanitizeBodyHeadingsH1(contentMd, articleTitle).contentMd;
  const usedIds = new Set<string>();
  const collected: ArticleTocItem[] = [];
  for (const seg of splitContentSegments(safeBody)) {
    if (seg.type !== 'markdown') continue;
    const safeHtml = renderSafeMarkdownHtml(seg.content);
    const anchored = injectTocAnchorsAndCollect(safeHtml, usedIds);
    if (anchored.items.length > 0) {
      collected.push(...anchored.items);
    }
  }
  return collected;
}

/**
 * Menghasilkan ringkasan teks polos HANYA dari bagian publik (blok terenkripsi dibuang total).
 */
export function extractPublicExcerpt(contentMd: string, maxLength = 158): string {
  const publicParts = splitContentSegments(contentMd)
    .filter((seg) => seg.type === 'markdown')
    .map((seg) => seg.content)
    .join(' ');

  const plain = publicParts
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (plain.length <= maxLength) return plain;
  return `${plain.slice(0, maxLength - 1).trim()}…`;
}

export function calculateReadingTime(contentMd: string): number {
  const publicText = extractPublicExcerpt(contentMd, 50_000);
  const words = publicText.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

const TAG_STOPWORDS = new Set([
  // Indonesian stopwords
  'yang', 'dan', 'di', 'ke', 'dari', 'untuk', 'dengan', 'ini', 'itu', 'pada', 'adalah', 'ialah',
  'juga', 'atau', 'sebagai', 'karena', 'sebab', 'tidak', 'bukan', 'tak', 'bisa', 'dapat', 'akan',
  'sudah', 'telah', 'belum', 'sedang', 'masih', 'sangat', 'lebih', 'paling', 'hanya', 'saja', 'cuma',
  'seperti', 'ketika', 'saat', 'waktu', 'tentang', 'mengenai', 'dalam', 'oleh', 'agar', 'supaya',
  'jika', 'kalau', 'bila', 'namun', 'tetapi', 'tapi', 'melainkan', 'sedangkan', 'bahwa', 'hingga',
  'sampai', 'antara', 'serta', 'maupun', 'para', 'semua', 'setiap', 'beberapa', 'banyak', 'sedikit',
  'saya', 'aku', 'kamu', 'anda', 'kita', 'kami', 'dia', 'mereka', 'nya', 'ku', 'mu', 'pun', 'lah',
  'kah', 'ada', 'jadi', 'menjadi', 'membuat', 'buat', 'pakai', 'menggunakan', 'gunakan', 'cara',
  'bagaimana', 'kenapa', 'mengapa', 'apa', 'siapa', 'mana', 'dimana', 'kapan', 'hari', 'kali',
  'satu', 'dua', 'tiga', 'empat', 'lima', 'pertama', 'kedua', 'baru', 'lama', 'baik', 'bagus',
  'hal', 'bagian', 'contoh', 'misal', 'misalnya', 'yakni', 'yaitu', 'lain', 'lainnya', 'tersebut',
  'sendiri', 'sama', 'terus', 'lalu', 'kemudian', 'setelah', 'sebelum', 'tanpa', 'atas', 'bawah',
  'depan', 'belakang', 'luar', 'sini', 'situ', 'sana', 'begitu', 'begini', 'memang', 'mungkin',
  'harus', 'perlu', 'ingin', 'mau', 'suka', 'rasa', 'merasa', 'lihat', 'melihat', 'tahu', 'punya',
  // English stopwords
  'the', 'and', 'for', 'with', 'this', 'that', 'from', 'are', 'was', 'were', 'have', 'has', 'had',
  'into', 'about', 'your', 'you', 'our', 'their', 'they', 'them', 'she', 'her', 'his', 'him', 'its',
  'can', 'could', 'would', 'should', 'will', 'just', 'not', 'but', 'all', 'any', 'some', 'more',
  'most', 'other', 'than', 'then', 'when', 'where', 'what', 'which', 'who', 'why', 'how', 'been',
  'being', 'make', 'made', 'using', 'used', 'use', 'very', 'really', 'only', 'also', 'well', 'much',
  'many', 'one', 'two', 'three', 'first', 'second', 'new', 'good', 'great', 'best', 'thing', 'things',
  'ways', 'way', 'day', 'days', 'time', 'note', 'notes', 'post', 'blog', 'article',
]);

const TOPIC_LEXICON: Array<{ tag: string; keywords: string[] }> = [
  { tag: 'teknologi', keywords: ['teknologi', 'technology', 'software', 'aplikasi', 'sistem', 'digital', 'internet', 'komputer'] },
  { tag: 'coding', keywords: ['coding', 'pemrograman', 'programming', 'kode', 'code', 'developer', 'script', 'debugging', 'bug', 'function', 'api'] },
  { tag: 'web', keywords: ['html', 'css', 'javascript', 'typescript', 'react', 'nextjs', 'vite', 'tailwind', 'frontend', 'backend', 'website', 'web'] },
  { tag: 'server', keywords: ['nginx', 'docker', 'linux', 'ubuntu', 'server', 'cloudflare', 'worker', 'deploy', 'ssl', 'domain', 'vps', 'ssh'] },
  { tag: 'ai', keywords: ['ai', 'chatgpt', 'gemini', 'claude', 'llm', 'prompt', 'kecerdasan buatan', 'machine learning'] },
  { tag: 'desain', keywords: ['desain', 'design', 'ui', 'ux', 'figma', 'warna', 'palet', 'tipografi', 'font', 'ilustrasi', 'estetik'] },
  { tag: 'fotografi', keywords: ['foto', 'fotografi', 'kamera', 'lensa', 'potret', 'photography', 'camera', 'portrait', 'editing foto'] },
  { tag: 'musik', keywords: ['musik', 'music', 'lagu', 'album', 'band', 'konser', 'gitar', 'piano', 'playlist', 'spotify', 'melodi'] },
  { tag: 'buku', keywords: ['buku', 'book', 'novel', 'komik', 'bacaan', 'membaca', 'resensi', 'review buku', 'cerita', 'puisi'] },
  { tag: 'film', keywords: ['film', 'movie', 'drama', 'anime', 'series', 'bioskop', 'nonton', 'sinema', 'sutradara'] },
  { tag: 'belajar', keywords: ['belajar', 'study', 'sekolah', 'kampus', 'kuliah', 'ujian', 'tugas', 'matematika', 'bahasa', 'pelajaran', 'catatan kelas'] },
  { tag: 'jurnal', keywords: ['jurnal', 'diary', 'curhat', 'harian', 'refleksi', 'perasaan', 'pengalaman', 'keseharian', 'journal', 'daily'] },
  { tag: 'travel', keywords: ['travel', 'liburan', 'perjalanan', 'wisata', 'pantai', 'gunung', 'kota', 'trip', 'jalan-jalan'] },
  { tag: 'kuliner', keywords: ['masak', 'resep', 'makanan', 'minuman', 'kopi', 'kafe', 'kue', 'kuliner', 'recipe', 'coffee', 'cooking'] },
  { tag: 'hobi', keywords: ['hobi', 'hobby', 'kerajinan', 'melukis', 'menggambar', 'sketsa', 'tanaman', 'game', 'gaming'] },
  { tag: 'produktivitas', keywords: ['produktivitas', 'kebiasaan', 'habit', 'jadwal', 'fokus', 'rutinitas', 'tips', 'produktif'] },
  { tag: 'keuangan', keywords: ['tabungan', 'uang', 'keuangan', 'belanja', 'hemat', 'investasi', 'budget'] },
  { tag: 'keamanan', keywords: ['enkripsi', 'aes', 'password', 'privasi', 'keamanan', 'security', 'token', 'secret'] },
];

/**
 * Menghasilkan maksimal `maxTags` tag yang paling relevan berdasarkan analisis
 * judul dan konten publik (blok terenkripsi :::locked::: diabaikan sepenuhnya).
 */
export function suggestSmartTagsFromContent(
  title: string,
  contentMd: string,
  maxTags = 3,
  preferredSiteTags: string[] = [],
  en = false
): string[] {
  const publicMd = splitContentSegments(contentMd || '')
    .filter((seg) => seg.type === 'markdown')
    .map((seg) => seg.content)
    .join('\n');

  const headings: string[] = [];
  const headingMatches = publicMd.match(/^#{1,4}\s+(.+)$/gm);
  if (headingMatches) {
    for (const h of headingMatches) {
      headings.push(h.replace(/^#{1,4}\s+/, ''));
    }
  }

  const cleanText = (raw: string) =>
    raw
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '');

  const normTitle = cleanText(title || '');
  const normHeadings = cleanText(headings.join(' '));
  const normBody = cleanText(publicMd);

  const scores = new Map<string, number>();
  const addScore = (rawTag: string, delta: number) => {
    const clean = rawTag
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!clean || clean.length < 2 || clean.length > 26 || /^\d+$/.test(clean) || TAG_STOPWORDS.has(clean)) {
      return;
    }
    scores.set(clean, (scores.get(clean) || 0) + delta);
  };

  // 1. Cek kecocokan topik semantik dari judul, subjudul, dan isi
  const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  for (const entry of TOPIC_LEXICON) {
    let topicScore = 0;
    for (const kw of entry.keywords) {
      const re = new RegExp(`\\b${escapeRegex(kw)}\\b`, 'g');
      const titleHits = (normTitle.match(re) || []).length;
      const headingHits = (normHeadings.match(re) || []).length;
      const bodyHits = (normBody.match(re) || []).length;
      topicScore += titleHits * 7 + headingHits * 4 + Math.min(bodyHits, 6) * 2.2;
    }
    if (topicScore >= 4.4) {
      addScore(entry.tag, topicScore);
    }
  }

  // 2. Beri bobot tambahan jika tag yang sudah ada di blog cocok dengan teks tulisan
  for (const existingTag of preferredSiteTags) {
    const clean = existingTag.trim().toLowerCase();
    if (!clean || clean.length < 2) continue;
    const phrase = clean.replace(/[-_]+/g, ' ');
    const re = new RegExp(`\\b${escapeRegex(phrase)}\\b`, 'g');
    const titleHits = (normTitle.match(re) || []).length;
    const bodyHits = (normBody.match(re) || []).length;
    if (titleHits > 0 || bodyHits >= 2) {
      addScore(clean, titleHits * 8 + Math.min(bodyHits, 5) * 2.5);
    }
  }

  // 3. Ekstraksi kata kunci dominan (TF berbobot) sebagai pelengkap/fallback topik spesifik
  const countTokens = (txt: string, weight: number, capPerWord: number) => {
    const tokens = txt.match(/[a-z][a-z0-9-]{2,22}/g) || [];
    const seenCounts = new Map<string, number>();
    for (const tok of tokens) {
      if (TAG_STOPWORDS.has(tok) || tok.length < 3) continue;
      const c = (seenCounts.get(tok) || 0) + 1;
      if (c <= capPerWord) {
        seenCounts.set(tok, c);
        addScore(tok, weight);
      }
    }
  };

  countTokens(normTitle, 5.5, 2);
  countTokens(normHeadings, 3, 2);
  countTokens(normBody, 1.2, 6);

  const ranked = Array.from(scores.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);

  const picked: string[] = [];
  for (const candidate of ranked) {
    if (picked.length >= maxTags) break;
    // Hindari tag yang hampir kembar (mis. "foto" & "fotografi", atau prefix sangat mirip)
    const isNearDuplicate = picked.some(
      (existing) =>
        existing === candidate ||
        (existing.length >= 4 && candidate.startsWith(existing)) ||
        (candidate.length >= 4 && existing.startsWith(candidate))
    );
    if (!isNearDuplicate) {
      picked.push(candidate);
    }
  }

  if (picked.length === 0) {
    return [en ? 'notes' : 'catatan'];
  }
  return picked.slice(0, maxTags);
}

export const RESERVED_SEO_SLUGS = new Set([
  'admin',
  'api',
  'note',
  'notes',
  'tags',
  'guide',
  'seo',
  'about',
  'privacy',
  'terms',
  'disclaimer',
  'contact',
  'assets',
  'sitemap.xml',
  'robots.txt',
  'ads.txt',
]);

export function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (cleaned.length <= 80) return cleaned;
  const sliced = cleaned.slice(0, 80);
  const lastHyphen = sliced.lastIndexOf('-');
  if (lastHyphen >= 40) {
    return sliced.slice(0, lastHyphen).replace(/-+$/g, '');
  }
  return sliced.replace(/-+$/g, '');
}

export function sanitizeSlug(raw: string): string {
  const stripped = raw
    .trim()
    .replace(/^https?:\/\/[^/]+/i, '')
    .replace(/^\/?(?:note\/)?/i, '')
    .replace(/[?#].*$/, '');
  return slugifyTitle(stripped);
}

export function isValidSeoSlug(slug: string): boolean {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 100 && !RESERVED_SEO_SLUGS.has(slug);
}

function isSafeThumbnailSrc(src: string): boolean {
  const trimmed = src.trim();
  if (!trimmed) return false;
  return /^(?:https?:\/\/|\/|\.\/|data:image\/(?:webp|png|jpeg|jpg|gif);base64,)/i.test(trimmed);
}

/**
 * Mengambil seluruh URL gambar unik dari segmen Markdown PUBLIK di dalam artikel
 * (blok terenkripsi :::locked::: diabaikan agar tidak pernah bocor ke thumbnail/featured image).
 */
export function extractPublicImages(contentMd: string): string[] {
  if (!contentMd) return [];
  const publicMd = splitContentSegments(contentMd)
    .filter((seg) => seg.type === 'markdown')
    .map((seg) => seg.content)
    .join('\n');

  const found: Array<{ index: number; url: string }> = [];

  // 1. Cek sintaks Markdown: ![alt](url "title") atau ![alt](<url>)
  const mdImgRegex = /!\[[^\]]*\]\(\s*<?([^\s)>"]+)>?(?:\s+["'][^"']*["'])?\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = mdImgRegex.exec(publicMd)) !== null) {
    const candidate = (match[1] || '').trim();
    if (isSafeThumbnailSrc(candidate)) {
      found.push({ index: match.index, url: candidate });
    }
  }

  // 2. Cek tag HTML <img> langsung di dalam Markdown
  const htmlImgRegex = /<img\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
  while ((match = htmlImgRegex.exec(publicMd)) !== null) {
    const candidate = (match[1] || '').trim();
    if (isSafeThumbnailSrc(candidate)) {
      found.push({ index: match.index, url: candidate });
    }
  }

  found.sort((a, b) => a.index - b.index);
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const item of found) {
    if (!seen.has(item.url)) {
      seen.add(item.url);
      unique.push(item.url);
    }
  }
  return unique;
}

/**
 * Mengambil gambar pertama dari segmen Markdown PUBLIK di dalam artikel.
 */
export function extractFirstPublicImage(contentMd: string): string | null {
  return extractPublicImages(contentMd)[0] ?? null;
}

export function extractNoteThumbnail(note: Pick<Note, 'coverImage' | 'contentMd'>): string | null {
  const cover = note.coverImage?.trim();
  if (cover && isSafeThumbnailSrc(cover)) return cover;
  const inlineImg = extractFirstPublicImage(note.contentMd);
  if (inlineImg) return inlineImg;
  return null;
}

export function isWorthyFeaturedDimension(width: number, height: number): boolean {
  if (!Number.isFinite(width) || !Number.isFinite(height)) return false;
  if (width < 400 || height < 220) return false;
  const ratio = width / height;
  return ratio >= 0.5 && ratio <= 3.5;
}

export interface MeasuredImageCandidate {
  url: string;
  width: number;
  height: number;
}

/**
 * Hanya memilih featured image jika artikel memiliki LEBIH DARI 1 gambar berdimensi layak.
 */
export function pickBestFeaturedImage(
  candidates: MeasuredImageCandidate[],
  preferredCoverUrl?: string
): string | null {
  const worthy = candidates.filter((c) => isWorthyFeaturedDimension(c.width, c.height));
  if (worthy.length < 2) return null;

  const trimmedPreferred = preferredCoverUrl?.trim();
  if (trimmedPreferred) {
    const matched = worthy.find((c) => c.url === trimmedPreferred);
    if (matched) return matched.url;
  }

  const ranked = [...worthy].sort((a, b) => {
    const aLandscape = a.width >= a.height ? 1 : 0;
    const bLandscape = b.width >= b.height ? 1 : 0;
    if (aLandscape !== bLandscape) return bLandscape - aLandscape;
    const areaA = Math.min(a.width * a.height, 1920 * 1080);
    const areaB = Math.min(b.width * b.height, 1920 * 1080);
    return areaB - areaA;
  });

  return ranked[0]?.url ?? null;
}

/**
 * Parser & Serializer Markdown + YAML Frontmatter untuk Mode A (GitHub Repo Only)
 */
export function parseMarkdownWithFrontmatter(
  rawFile: string,
  fallbackSlug = '',
  en = false
): Note {
  const normalized = rawFile.replace(/\r\n/g, '\n');
  const fmMatch = normalized.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);

  const meta: Record<string, string> = {};
  let tags: string[] = [];
  let body = normalized;

  if (fmMatch) {
    const fmLines = fmMatch[1].split('\n');
    body = fmMatch[2].trim();

    for (const line of fmLines) {
      const kv = line.match(/^([a-zA-Z0-9_]+):\s*(.*)$/);
      if (!kv) continue;
      const key = kv[1];
      let val = kv[2].trim();

      if (key === 'tags') {
        if (val.startsWith('[') && val.endsWith(']')) {
          tags = val
            .slice(1, -1)
            .split(',')
            .map((t) => t.trim().replace(/^["']|["']$/g, ''))
            .filter(Boolean);
        } else {
          tags = val
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean);
        }
        continue;
      }

      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1).replace(/\\"/g, '"');
      }
      meta[key] = val;
    }
  }

  const title = meta.title || fallbackSlug || (en ? 'Untitled Note' : 'Catatan Tanpa Judul');
  const slug = meta.slug || fallbackSlug || slugifyTitle(title);
  const status: NoteStatus = meta.status === 'draft' ? 'draft' : 'published';
  const lockedCount = countLockedBlocks(body);
  const now = new Date().toISOString();

  const coverDisplayMode =
    meta.coverDisplayMode === 'card-og-only' ? 'card-og-only' : 'poster';
  const coverSource =
    meta.coverSource === 'generated' ||
    meta.coverSource === 'manual' ||
    meta.coverSource === 'inline'
      ? meta.coverSource
      : undefined;

  return {
    id: meta.id || slug,
    slug,
    title,
    summary: meta.summary || extractPublicExcerpt(body),
    contentMd: body,
    tags,
    status,
    hasLockedBlocks: lockedCount > 0,
    lockedCount,
    coverImage: meta.coverImage || undefined,
    coverDisplayMode: meta.coverImage ? coverDisplayMode : undefined,
    coverSource: meta.coverImage ? coverSource : undefined,
    author: meta.author || 'Developer Owner',
    readingTimeMin: Number(meta.readingTimeMin) || calculateReadingTime(body),
    createdAt: meta.createdAt || now,
    updatedAt: meta.updatedAt || now,
  };
}

export function serializeNoteToMarkdown(note: Note): string {
  const esc = (s: string) => s.replace(/"/g, '\\"').replace(/\n/g, ' ');
  const tagsYaml = note.tags.map((t) => `"${esc(t)}"`).join(', ');
  const lockedCount = countLockedBlocks(note.contentMd);
  const summary = note.summary?.trim() || extractPublicExcerpt(note.contentMd);

  const lines = [
    '---',
    `id: "${esc(note.id || note.slug)}"`,
    `title: "${esc(note.title)}"`,
    `slug: "${esc(note.slug)}"`,
    `summary: "${esc(summary)}"`,
    `tags: [${tagsYaml}]`,
    `status: "${note.status}"`,
    `hasLockedBlocks: ${lockedCount > 0}`,
    `author: "${esc(note.author || 'Developer Owner')}"`,
    `readingTimeMin: ${calculateReadingTime(note.contentMd)}`,
    `createdAt: "${note.createdAt}"`,
    `updatedAt: "${note.updatedAt}"`,
  ];

  if (note.coverImage) {
    lines.push(`coverImage: "${esc(note.coverImage)}"`);
    if (note.coverDisplayMode === 'card-og-only') {
      lines.push(`coverDisplayMode: "card-og-only"`);
    }
    if (note.coverSource) {
      lines.push(`coverSource: "${note.coverSource}"`);
    }
  }

  lines.push('---', '', note.contentMd.trim(), '');
  return lines.join('\n');
}
