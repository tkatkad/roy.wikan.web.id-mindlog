import { useEffect, useMemo, useState } from 'react';
import type {
  HeroTitleMode,
  HeroTitleRotationInterval,
  Note,
} from '../types/note';
import { splitContentSegments } from './markdown';

export const HERO_HEADLINE_MAX_CHARS = 90;
export const HERO_HEADLINE_MIN_CHARS = 22;

export interface HeroHeadlineCandidate {
  id: string;
  text: string;
  charCount: number;
  noteId: string;
  noteSlug: string;
  noteTitle: string;
  score: number;
  reasons: string[];
}

export const HERO_ROTATION_INTERVAL_MS: Record<
  Exclude<HeroTitleRotationInterval, 'per-visit'>,
  number
> = {
  '30s': 30_000,
  '5m': 300_000,
  '1h': 3_600_000,
  '24h': 86_400_000,
};

export function normalizeHeroTitleMode(raw: unknown): HeroTitleMode {
  return raw === 'auto-article-quote' ? 'auto-article-quote' : 'manual';
}

export function normalizeHeroTitleRotationInterval(raw: unknown): HeroTitleRotationInterval {
  if (
    raw === '30s' ||
    raw === '5m' ||
    raw === '1h' ||
    raw === '24h' ||
    raw === 'per-visit'
  ) {
    return raw;
  }
  return '1h';
}

const CONTRADICTION_REGEX =
  /\b(padahal|justru|ironisnya|ternyata|nyatanya|faktanya|kenyataannya|sebaliknya|alih-alih|bukan soal|bukan karena|bukan berarti|bukanlah|salah besar|mitos|keliru|terbalik|tak selalu|jangan tertipu|meski begitu|namun nyatanya|however|actually|ironically|paradox|paradoxically|contrary|myth|wrong|turns out|surprisingly|nobody tells|truth is|instead|backwards|illusion|not always)\b/i;

const PROVOCATIVE_REGEX =
  /\b(mengapa|kenapa|benarkah|berhenti|tinggalkan|lupakan|jebakan|bahaya|ancaman|bohong|sia-sia|hancur|gagal total|rahasia|tabu|diam-diam|tanpa sadar|terlalu mahal|lebih berbahaya|membunuh|menghancurkan|mati-matian|berisiko|mustahil|mengejutkan|ekstrem|kontroversial|why|stop|forget|trap|danger|lie|scam|broken|secret|overrated|deadly|brutal|unpopular|impossible|shocking|controversial|killing|destroying|hidden cost|silent killer)\b/i;

const CONTRAST_PAIR_REGEX =
  /\b(bukan\s+\S+(?:\s+\S+){0,4}\s+(?:melainkan|tapi|tetapi|justru)|semakin\s+\S+(?:\s+\S+){0,5}\s+semakin|lebih\s+\S+(?:\s+\S+){0,3}\s+daripada|not\s+\S+(?:\s+\S+){0,4}\s+but|more\s+\S+(?:\s+\S+){0,3}\s+than|the more\s+\S+(?:\s+\S+){0,5}\s+the)\b/i;

const SURPRISING_NUMBER_REGEX =
  /(?:\b\d{1,3}(?:[.,]\d+)?%|\b(?:10x|100%|0%|nol|rp\s?\d+|\$\d+))/i;

const WEAK_START_REGEX =
  /^(?:ini adalah|hal ini|hal tersebut|berikut ini|berikut adalah|di bawah ini|di atas|pada bagian|dalam artikel ini|seperti yang|oleh karena itu|selain itu|sebagai contoh|misalnya|contohnya|klik tombol|gunakan kalkulator|masukkan angka|isi kolom|catatan:|disclaimer:|sumber:|this is|these are|below is|above is|in this article|for example|moreover|therefore|click here|enter your|disclaimer:)/i;

const NOISE_FRAGMENT_REGEX =
  /(?:https?:\/\/|www\.|@|\b(?:todo|lorem ipsum|placeholder|cookie|localstorage|iframe)\b)/i;

// Detects HTML/XML/JSX, JS/CSS code, or Markdown/template syntax anywhere in a candidate sentence
const CODE_OR_MARKUP_SYNTAX_REGEX =
  /(?:<\/?[a-zA-Z!?][^>]*>|&(?:lt|gt|amp|quot|#\d+);|```|~~~|:::|\[\[|\]\]|\[\^|\]\(|\$\{|=>|===|!==|&&|\|\||\/\*|\*\/|\/\/|#[0-9a-fA-F]{3,8}\b|(?:const|let|var|function|return|import|export|className|onClick|innerHTML|document|window|console)\b|[a-zA-Z_$.][a-zA-Z0-9_$.]*\([^)]*\)|\{\s*[a-zA-Z0-9_$.#-]+\s*[:}])/;

const BRACKET_ONLY_PAIRS: ReadonlyArray<[string, string]> = [
  ['(', ')'],
  ['[', ']'],
  ['{', '}'],
  ['<', '>'],
  ['（', '）'],
  ['【', '】'],
  ['〔', '〕'],
  ['«', '»'],
  ['‹', '›'],
];

const BRACKET_PAIRS: ReadonlyArray<[string, string]> = [
  ...BRACKET_ONLY_PAIRS,
  ['“', '”'],
];

const BRACKET_OPEN_TO_CLOSE = new Map<string, string>(BRACKET_ONLY_PAIRS);
const BRACKET_CLOSE_CHARS = new Set<string>(BRACKET_ONLY_PAIRS.map(([, close]) => close));

const OPEN_TO_CLOSE = new Map<string, string>(BRACKET_PAIRS);
const CLOSE_CHARS = new Set<string>(BRACKET_PAIRS.map(([, close]) => close));

function hasBalancedBracketsAndQuotes(text: string): boolean {
  const stack: string[] = [];
  let straightDoubleQuotes = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (ch === '"') {
      straightDoubleQuotes += 1;
      continue;
    }

    const expectedClose = OPEN_TO_CLOSE.get(ch);
    if (expectedClose) {
      stack.push(expectedClose);
      continue;
    }

    if (CLOSE_CHARS.has(ch)) {
      if (stack.length === 0 || stack[stack.length - 1] !== ch) {
        return false;
      }
      stack.pop();
    }
  }

  if (stack.length > 0) return false;
  if (straightDoubleQuotes % 2 !== 0) return false;

  // Reject orphan leading/trailing straight single quotes
  if (/^'[^']*$/.test(text) || /^[^']*'$/.test(text)) {
    return false;
  }

  return true;
}

function hasSafeBracketContentsOnly(text: string): boolean {
  if (!hasBalancedBracketsAndQuotes(text)) return false;
  if (CODE_OR_MARKUP_SYNTAX_REGEX.test(text)) return false;

  // Inspect content inside any bracket pair for HTML/JS/MD/template/placeholder syntax
  const bracketContentChecks: Array<{ regex: RegExp; kind: 'paren' | 'square' | 'curly' | 'angle' }> = [
    { regex: /\(([^()]*)\)/g, kind: 'paren' },
    { regex: /（([^（）]*)）/g, kind: 'paren' },
    { regex: /\[([^\[\]]*)\]/g, kind: 'square' },
    { regex: /【([^【】]*)】/g, kind: 'square' },
    { regex: /〔([^〔〕]*)〕/g, kind: 'square' },
    { regex: /\{([^{}]*)\}/g, kind: 'curly' },
    { regex: /<([^<>]*)>/g, kind: 'angle' },
  ];

  for (const { regex, kind } of bracketContentChecks) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const inner = (match[1] || '').trim();
      // Empty brackets like (), [], {}, <> are always noise/code
      if (!inner) return false;

      // Curly braces {} and angle brackets <> in extracted headlines are almost always template/HTML/JS syntax
      if (kind === 'curly' || kind === 'angle') {
        return false;
      }

      // Square brackets [...] in articles are almost always Markdown links, footnotes, arrays, or [placeholder] templates
      if (kind === 'square') {
        if (
          /^(?:x|\s*|\d+|var_|nama|isi|judul|topik|link|url|gambar|tabel|cta|button|placeholder)/i.test(
            inner
          ) ||
          /[=:;<>`"'$\\/]/.test(inner) ||
          inner.split(/\s+/).length <= 4
        ) {
          return false;
        }
      }

      // Parentheses (...) must only contain clean human prose/units, never URLs, file extensions, or code tokens
      if (kind === 'paren') {
        if (
          /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|id|org|net|io|dev|js|ts|tsx|jsx|css|html|md|json|xml|xlsx|csv|php|py)\b|[=;<>`{}[\]\\|])/i.test(
            inner
          )
        ) {
          return false;
        }
      }
    }
  }

  return true;
}

function splitTextOutsideBrackets(text: string, separatorRegex: RegExp): string[] {
  const parts: string[] = [];
  const stack: string[] = [];
  let lastIndex = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const expectedClose = BRACKET_OPEN_TO_CLOSE.get(ch);
    if (expectedClose) {
      stack.push(expectedClose);
      continue;
    }
    if (BRACKET_CLOSE_CHARS.has(ch) && stack.length > 0 && stack[stack.length - 1] === ch) {
      stack.pop();
      continue;
    }

    if (stack.length === 0) {
      const slice = text.slice(i);
      const m = separatorRegex.exec(slice);
      if (m && m.index === 0) {
        parts.push(text.slice(lastIndex, i));
        i += Math.max(0, m[0].length - 1);
        lastIndex = i + 1;
      }
    }
  }

  parts.push(text.slice(lastIndex));
  return parts;
}

function extractCleanProseLines(contentMd: string): string[] {
  const segments = splitContentSegments(contentMd || '');
  const out: string[] = [];

  for (const seg of segments) {
    if (seg.type !== 'markdown') continue;
    const withoutCode = seg.content
      .replace(/\r\n/g, '\n')
      .replace(/```[\s\S]*?```/g, '\n')
      .replace(/~~~[\s\S]*?~~~/g, '\n');

    const lines = withoutCode.split('\n');
    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      // Skip headings, tables, HRs, image-only lines, HTML-only blocks
      if (/^#{1,6}\s+/.test(trimmed)) continue;
      if (/^\|.*\|$/.test(trimmed) || /^[:|\-\s]{3,}$/.test(trimmed)) continue;
      if (/^[-*_]{3,}$/.test(trimmed)) continue;
      if (/^!\[[^\]]*\]\([^)]+\)$/.test(trimmed)) continue;
      if (/^<\/?[a-z][^>]*>$/i.test(trimmed)) continue;
      // Skip lines containing raw non-inline HTML/XML tags
      if (/<\/?(?!(?:strong|em|b|i|u|mark|small)\b)[a-zA-Z!?][^>]*>/i.test(trimmed)) continue;

      const cleaned = trimmed
        .replace(/^\s{0,3}>\s?/, '')
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')
        .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
        .replace(/\[([^\]]+)\]\((?:https?:\/\/|\/|#)[^)]+\)/g, '$1')
        .replace(/<\/?(?:strong|em|b|i|u|mark|small)\b[^>]*>/gi, '')
        .replace(/`([^`\n]+)`/g, '$1')
        .replace(/[*_~]+/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      if (cleaned.length >= HERO_HEADLINE_MIN_CHARS) {
        out.push(cleaned);
      }
    }
  }

  return out;
}

function splitIntoSentences(line: string): string[] {
  // Protect decimals & common abbreviations before splitting
  const protectedLine = line
    .replace(/(\d)\.(\d)/g, '$1\u0001$2')
    .replace(/\b(Rp|No|Dr|Mr|Mrs|Ms|Prof|vs|dkk|dll|hal|e\.g|i\.e|U\.S)\./gi, '$1\u0001');

  const sentences: string[] = [];
  const stack: string[] = [];
  let start = 0;

  for (let i = 0; i < protectedLine.length; i++) {
    const ch = protectedLine[i];
    const expectedClose = BRACKET_OPEN_TO_CLOSE.get(ch);
    if (expectedClose) {
      stack.push(expectedClose);
      continue;
    }
    if (BRACKET_CLOSE_CHARS.has(ch) && stack.length > 0 && stack[stack.length - 1] === ch) {
      stack.pop();
      continue;
    }

    if (stack.length === 0 && (ch === '.' || ch === '!' || ch === '?')) {
      let end = i + 1;
      while (end < protectedLine.length && /[.!?'"”’)\]]/.test(protectedLine[end])) {
        end++;
      }
      if (end < protectedLine.length && /\s/.test(protectedLine[end])) {
        const piece = protectedLine.slice(start, end).replace(/\u0001/g, '.').trim();
        if (piece) sentences.push(piece);
        while (end < protectedLine.length && /\s/.test(protectedLine[end])) {
          end++;
        }
        start = end;
        i = end - 1;
      }
    }
  }

  const tail = protectedLine.slice(start).replace(/\u0001/g, '.').trim();
  if (tail) sentences.push(tail);
  return sentences;
}

function capitalizeFirstChar(text: string): string {
  if (!text) return text;
  const first = text.charAt(0);
  if (first === '"' || first === '“' || first === "'") {
    return first + (text.charAt(1) ? text.charAt(1).toUpperCase() + text.slice(2) : '');
  }
  return first.toUpperCase() + text.slice(1);
}

function cleanCandidateSentence(raw: string): string {
  let s = raw
    .replace(/^[\s—–\-•:;,.]+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip unbalanced outer quotes
  if ((s.startsWith('"') && !s.slice(1).includes('"')) || (s.startsWith('“') && !s.includes('”'))) {
    s = s.slice(1).trim();
  }
  if ((s.endsWith('"') && !s.slice(0, -1).includes('"')) || (s.endsWith('”') && !s.includes('“'))) {
    s = s.slice(0, -1).trim();
  }

  return capitalizeFirstChar(s);
}

function extractSubClausesFromLongSentence(
  sentence: string,
  maxChars: number
): string[] {
  const candidates: string[] = [];

  // 1) Split on strong punctuation separators ONLY outside bracket pairs
  const strongParts = splitTextOutsideBrackets(sentence, /^\s*(?:;|—|–|:\s+)\s*/)
    .map((p) => cleanCandidateSentence(p))
    .filter((p) => p.length >= 26 && p.length <= maxChars && hasSafeBracketContentsOnly(p));
  candidates.push(...strongParts);

  // 2) Split around provocative pivot clauses ONLY outside bracket pairs
  const pivotRegex =
    /^,\s+(?=(?:padahal|namun|tetapi|tapi|justru|sebaliknya|ternyata|ironisnya|alih-alih|however|actually|ironically|instead|yet|surprisingly)\b)/i;
  const pivotParts = splitTextOutsideBrackets(sentence, pivotRegex)
    .map((p) => cleanCandidateSentence(p))
    .filter((p) => p.length >= 26 && p.length <= maxChars && hasSafeBracketContentsOnly(p));
  candidates.push(...pivotParts);

  return candidates;
}

function scoreCandidateSentence(text: string, en = false): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  if (
    WEAK_START_REGEX.test(text) ||
    NOISE_FRAGMENT_REGEX.test(text) ||
    !hasSafeBracketContentsOnly(text)
  ) {
    return { score: -50, reasons: [] };
  }

  if (CONTRADICTION_REGEX.test(text)) {
    score += 32;
    reasons.push(en ? 'Contradiction' : 'Kontradiksi');
  }

  if (PROVOCATIVE_REGEX.test(text)) {
    score += 26;
    reasons.push(en ? 'Thought-Provoking' : 'Memantik');
  }

  if (CONTRAST_PAIR_REGEX.test(text)) {
    score += 20;
    reasons.push(en ? 'Counter-Intuitive' : 'Ide Tak Biasa');
  }

  if (text.endsWith('?')) {
    score += 20;
    reasons.push(en ? 'Sharp Question' : 'Pertanyaan Tajam');
  } else if (text.endsWith('!')) {
    score += 10;
    reasons.push(en ? 'Bold Claim' : 'Tegas');
  }

  if (SURPRISING_NUMBER_REGEX.test(text)) {
    score += 14;
    reasons.push(en ? 'Specific Numbers' : 'Angka Spesifik');
  }

  if (text.length >= 36 && text.length <= 84) {
    score += 14;
  } else if (text.length >= HERO_HEADLINE_MIN_CHARS && text.length <= HERO_HEADLINE_MAX_CHARS) {
    score += 6;
  }

  // Slight penalty for trailing ellipsis or hanging conjunctions
  if (/\b(?:dan|atau|yang|untuk|karena|dengan|and|or|which|that|because|for)\s*[.?!]?$/i.test(text)) {
    score -= 18;
  }

  return { score, reasons };
}

export function extractHeroHeadlineCandidates(
  notes: Note[],
  options?: {
    maxChars?: number;
    maxPerArticle?: number;
    maxTotal?: number;
    en?: boolean;
  }
): HeroHeadlineCandidate[] {
  const maxChars = Math.min(HERO_HEADLINE_MAX_CHARS, options?.maxChars ?? HERO_HEADLINE_MAX_CHARS);
  const maxPerArticle = options?.maxPerArticle ?? 3;
  const maxTotal = options?.maxTotal ?? 40;
  const en = Boolean(options?.en);

  const publishedNotes = (notes || []).filter(
    (n) => n.status === 'published' && typeof n.slug === 'string' && n.slug.trim().length > 0
  );

  const perArticleBuckets: HeroHeadlineCandidate[][] = [];
  const globalSeenTexts = new Set<string>();

  for (const note of publishedNotes) {
    const proseLines = extractCleanProseLines(note.contentMd || '');
    const noteCandidates: HeroHeadlineCandidate[] = [];
    const seenInNote = new Set<string>();

    for (const line of proseLines) {
      const sentences = splitIntoSentences(line);
      for (const rawSentence of sentences) {
        const cleaned = cleanCandidateSentence(rawSentence);
        const variants =
          cleaned.length <= maxChars
            ? [cleaned]
            : extractSubClausesFromLongSentence(cleaned, maxChars);

        for (const variant of variants) {
          if (variant.length < HERO_HEADLINE_MIN_CHARS || variant.length > maxChars) continue;
          if (!hasSafeBracketContentsOnly(variant)) continue;
          const normKey = variant.toLowerCase();
          if (seenInNote.has(normKey) || globalSeenTexts.has(normKey)) continue;

          const { score, reasons } = scoreCandidateSentence(variant, en);
          if (score < 6) continue;

          seenInNote.add(normKey);
          globalSeenTexts.add(normKey);
          noteCandidates.push({
            id: `${note.slug}::${noteCandidates.length}::${variant.slice(0, 16)}`,
            text: variant,
            charCount: variant.length,
            noteId: note.id,
            noteSlug: note.slug,
            noteTitle: note.title || note.slug,
            score,
            reasons: reasons.length > 0 ? reasons : [en ? 'Article Highlight' : 'Sorotan Artikel'],
          });
        }
      }
    }

    if (noteCandidates.length > 0) {
      noteCandidates.sort((a, b) => b.score - a.score || b.charCount - a.charCount);
      perArticleBuckets.push(noteCandidates.slice(0, maxPerArticle));
    }
  }

  // Interleave top picks across articles so different articles rotate smoothly, prioritized by score
  const allTop = perArticleBuckets.flat().sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.noteSlug.localeCompare(b.noteSlug);
  });

  // Round-robin interleave by rank within score tiers so articles alternate naturally
  const tierSorted: HeroHeadlineCandidate[] = [];
  const usedIds = new Set<string>();
  for (let rank = 0; rank < maxPerArticle; rank++) {
    const atRank = perArticleBuckets
      .map((bucket) => bucket[rank])
      .filter((item): item is HeroHeadlineCandidate => Boolean(item))
      .sort((a, b) => b.score - a.score);
    for (const item of atRank) {
      if (!usedIds.has(item.id)) {
        usedIds.add(item.id);
        tierSorted.push(item);
      }
    }
  }
  for (const item of allTop) {
    if (!usedIds.has(item.id)) {
      usedIds.add(item.id);
      tierSorted.push(item);
    }
  }

  return tierSorted.slice(0, maxTotal);
}

export function resolveRotatingHeroHeadline(
  candidates: HeroHeadlineCandidate[],
  interval: HeroTitleRotationInterval,
  nowMs: number = Date.now(),
  visitSeed: number = 0
): HeroHeadlineCandidate | null {
  if (!candidates || candidates.length === 0) return null;
  if (interval === 'per-visit') {
    const idx = Math.abs(visitSeed) % candidates.length;
    return candidates[idx] || candidates[0];
  }
  const intervalMs = HERO_ROTATION_INTERVAL_MS[interval] || HERO_ROTATION_INTERVAL_MS['1h'];
  const bucket = Math.floor(nowMs / intervalMs);
  const idx = Math.abs(bucket + visitSeed) % candidates.length;
  return candidates[idx] || candidates[0];
}

export function useResolvedAutoHeroHeadline(params: {
  enabled: boolean;
  interval: HeroTitleRotationInterval;
  notes: Note[];
  manualOffset?: number;
  en?: boolean;
}): {
  activeHeadline: HeroHeadlineCandidate | null;
  candidates: HeroHeadlineCandidate[];
} {
  const { enabled, interval, notes, manualOffset = 0, en = false } = params;
  const [visitSeed] = useState(() =>
    typeof window !== 'undefined' ? Math.floor(Math.random() * 100_000) : 0
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  const candidates = useMemo(
    () => (enabled ? extractHeroHeadlineCandidates(notes, { en }) : []),
    [enabled, notes, en]
  );

  useEffect(() => {
    if (!enabled || interval === 'per-visit' || candidates.length <= 1 || typeof window === 'undefined') {
      return;
    }

    const intervalMs = HERO_ROTATION_INTERVAL_MS[interval] || HERO_ROTATION_INTERVAL_MS['1h'];
    let timerId: number | undefined;

    const scheduleNext = () => {
      const current = Date.now();
      const remainder = current % intervalMs;
      const waitMs = Math.max(500, intervalMs - remainder + 50);
      timerId = window.setTimeout(() => {
        setNowMs(Date.now());
        scheduleNext();
      }, waitMs);
    };

    setNowMs(Date.now());
    scheduleNext();

    return () => {
      if (timerId !== undefined) {
        window.clearTimeout(timerId);
      }
    };
  }, [enabled, interval, candidates.length]);

  const activeHeadline = useMemo(() => {
    if (!enabled || candidates.length === 0) return null;
    if (interval === 'per-visit') {
      return resolveRotatingHeroHeadline(candidates, interval, nowMs, visitSeed + manualOffset);
    }
    return resolveRotatingHeroHeadline(candidates, interval, nowMs, manualOffset);
  }, [enabled, candidates, interval, nowMs, visitSeed, manualOffset]);

  return { activeHeadline, candidates };
}
