import type { DevLogConfig, Note } from '../types/note';
import { isEnglishLang } from './i18n';
import { extractPublicExcerpt } from './markdown';

export interface ArticleSocialCopy {
  metaTitle: string;
  ogTitle: string;
  metaDescription: string;
  socialHook: string;
}

export interface FrontpageSocialCopy {
  metaTitle: string;
  ogTitle: string;
  metaDescription: string;
  socialHook: string;
  coverQuote: string;
  topTags: string[];
}

function cleanWhitespace(text: string): string {
  return (text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function stripOuterQuotes(text: string): string {
  return cleanWhitespace(text).replace(/^["'“”]+|["'“”]+$/g, '').trim();
}

function clampSentence(text: string, maxLen: number): string {
  const clean = cleanWhitespace(text);
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:!?\-–—"'“”]+$/, '').trim()}…`;
}

export function smartShortTitle(rawTitle: string, maxLen = 42): string {
  const clean = cleanWhitespace(rawTitle)
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (clean.length <= maxLen) return clean;
  // Potong di pemisah alami (:, —, -, |) jika masih informatif
  const colonIdx = clean.search(/\s*[:—–|\-]\s+/);
  if (colonIdx >= 14 && colonIdx <= maxLen) {
    return clean.slice(0, colonIdx).trim();
  }
  return clampSentence(clean, maxLen);
}

function humanizeTopicSlug(tag: string): string {
  return tag
    .replace(/^#+/, '')
    .replace(/[-_]+/g, ' ')
    .trim();
}

function extractKeywordsFromTitles(titles: string[], maxCount = 3): string[] {
  const stopWords = new Set([
    'yang', 'dan', 'atau', 'untuk', 'dengan', 'dari', 'pada', 'dalam', 'cara',
    'tips', 'panduan', 'catatan', 'tentang', 'membuat', 'mengapa', 'bagaimana',
    'ketika', 'saat', 'ini', 'itu', 'agar', 'supaya', 'tidak', 'bisa', 'adalah',
    'kita', 'anda', 'saya', 'kamu', 'akan', 'juga', 'serta', 'lebih', 'baru',
    'the', 'and', 'for', 'with', 'from', 'into', 'how', 'why', 'what', 'when',
    'your', 'our', 'that', 'this', 'guide', 'notes', 'using', 'make', 'building',
  ]);
  const counts = new Map<string, number>();
  for (const t of titles) {
    const words = cleanWhitespace(t)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 4 && !stopWords.has(w));
    for (const w of words) {
      counts.set(w, (counts.get(w) || 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, maxCount)
    .map(([w]) => w.charAt(0).toUpperCase() + w.slice(1));
}

function collectTopTopics(notes: Note[], maxTags = 3): { tags: string[]; labels: string[] } {
  const tagCounts = new Map<string, number>();
  for (const n of notes) {
    for (const rawTag of n.tags || []) {
      const clean = rawTag.trim().toLowerCase();
      if (clean) {
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
    }
  }
  const tags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxTags)
    .map(([tag]) => tag);

  if (tags.length > 0) {
    return { tags, labels: tags.map(humanizeTopicSlug) };
  }

  const fromTitles = extractKeywordsFromTitles(
    notes.map((n) => n.title),
    maxTags
  );
  return {
    tags: [],
    labels: fromTitles,
  };
}

/**
 * Menyusun Meta Title, OG Title, Meta Description & Hook Message sosial media
 * untuk halaman artikel tunggal dari judul dan snippet deskripsinya.
 */
export function buildArticleSocialCopy(
  note: Note,
  siteConfig: Pick<DevLogConfig['site'], 'title' | 'language'>
): ArticleSocialCopy {
  const en = isEnglishLang(siteConfig.language);
  const siteTitle = cleanWhitespace(siteConfig.title || 'Mind Log');
  const noteTitle = cleanWhitespace(note.title);
  const snippet = cleanWhitespace(
    note.summary?.trim() || extractPublicExcerpt(note.contentMd, 158) || ''
  );

  const metaTitle = clampSentence(`${noteTitle} | ${siteTitle}`, 68);
  const ogTitle = noteTitle.length <= 74 ? noteTitle : clampSentence(noteTitle, 74);

  const metaDescription = clampSentence(
    snippet ||
      (en
        ? `Read "${noteTitle}" (${note.readingTimeMin} min read) on ${siteTitle}.`
        : `Baca catatan "${noteTitle}" (${note.readingTimeMin} menit baca) di ${siteTitle}.`),
    158
  );

  const topTagsText =
    note.tags && note.tags.length > 0
      ? note.tags
          .slice(0, 3)
          .map((t) => `#${t.trim()}`)
          .join(' ')
      : '';

  let socialHook = '';
  if (snippet) {
    const cleanSnippet = clampSentence(snippet, 138);
    const readCue = en ? `${note.readingTimeMin} min read` : `${note.readingTimeMin} mnt baca`;
    socialHook = topTagsText
      ? `${cleanSnippet} · ${readCue} (${topTagsText})`
      : `${cleanSnippet} · ${readCue}`;
  } else {
    socialHook = en
      ? `Dive into "${noteTitle}" on ${siteTitle}${topTagsText ? ` — ${topTagsText}` : ''}.`
      : `Simak bahasan lengkap "${noteTitle}" di ${siteTitle}${topTagsText ? ` — ${topTagsText}` : ''}.`;
  }

  return {
    metaTitle,
    ogTitle,
    metaDescription,
    socialHook: clampSentence(socialHook, 185),
  };
}

/**
 * Meramu berbagai judul artikel di Frontpage + topik + identitas situs
 * menjadi Hook Message medsos, Meta Title, OG Title, dan Meta Description yang hidup & menjual.
 */
export function buildFrontpageSocialCopy(
  siteConfig: Pick<
    DevLogConfig['site'],
    'title' | 'heroTitle' | 'description' | 'author' | 'language'
  >,
  publishedNotes: Note[]
): FrontpageSocialCopy {
  const en = isEnglishLang(siteConfig.language);
  const siteTitle = cleanWhitespace(siteConfig.title || 'Mind Log');
  const siteDesc = stripOuterQuotes(siteConfig.description || '');
  const heroTitleClean = stripOuterQuotes(siteConfig.heroTitle || '');
  const author = cleanWhitespace(siteConfig.author || '');

  const sorted = [...publishedNotes]
    .filter((n) => n.status === 'published' && n.title.trim())
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const totalCount = sorted.length;
  const shortTitles = sorted.slice(0, 4).map((n) => smartShortTitle(n.title, 38));
  const { tags, labels } = collectTopTopics(sorted, 3);

  const topicPhrase =
    labels.length >= 2
      ? `${labels[0]} & ${labels[1]}`
      : labels.length === 1
      ? labels[0]
      : '';

  // 1. Meta Title (Google SERP)
  let metaTitle: string;
  if (totalCount >= 3 && topicPhrase) {
    metaTitle = en
      ? `${siteTitle} — ${topicPhrase} & ${totalCount} Curated Notes`
      : `${siteTitle} — Bahas ${topicPhrase} & ${totalCount} Catatan Pilihan`;
  } else if (totalCount >= 1) {
    metaTitle = en
      ? `${siteTitle} — ${shortTitles[0]}${totalCount > 1 ? ` & ${totalCount - 1} More` : ''}`
      : `${siteTitle} — ${shortTitles[0]}${totalCount > 1 ? ` & ${totalCount - 1} Lainnya` : ''}`;
  } else {
    metaTitle = en
      ? `${siteTitle} – Notes, Guides & Ideas`
      : `${siteTitle} – Catatan, Panduan & Ide`;
  }
  metaTitle = clampSentence(metaTitle, 66);

  // 2. OG Title (Judul tebal di kartu WhatsApp / Facebook / X)
  let ogTitle: string;
  if (shortTitles.length >= 2) {
    ogTitle = en
      ? `${siteTitle}: From "${shortTitles[0]}" to "${shortTitles[1]}"`
      : `${siteTitle}: Dari "${shortTitles[0]}" hingga "${shortTitles[1]}"`;
  } else if (shortTitles.length === 1) {
    ogTitle = en
      ? `${siteTitle} — Featured: ${shortTitles[0]}`
      : `${siteTitle} — Pilihan: ${shortTitles[0]}`;
  } else {
    ogTitle = heroTitleClean ? `${siteTitle} — ${clampSentence(heroTitleClean, 52)}` : siteTitle;
  }
  ogTitle = clampSentence(ogTitle, 84);

  // 3. Meta Description (145–158 chars merangkum artikel frontpage)
  let metaDescription: string;
  if (shortTitles.length >= 3) {
    const tList = `${shortTitles[0]}, ${shortTitles[1]}, & ${shortTitles[2]}`;
    metaDescription = en
      ? `Explore ${totalCount} articles on ${siteTitle}${topicPhrase ? ` (${topicPhrase})` : ''}: ${tList}.${siteDesc ? ` ${siteDesc}` : ''}`
      : `Baca ${totalCount} catatan di ${siteTitle}${topicPhrase ? ` seputar ${topicPhrase}` : ''}: ${tList}.${siteDesc ? ` ${siteDesc}` : ''}`;
  } else if (shortTitles.length === 2) {
    metaDescription = en
      ? `Latest notes on ${siteTitle}: "${shortTitles[0]}" and "${shortTitles[1]}".${siteDesc ? ` ${siteDesc}` : ''}`
      : `Catatan terbaru ${siteTitle}: "${shortTitles[0]}" dan "${shortTitles[1]}".${siteDesc ? ` ${siteDesc}` : ''}`;
  } else if (shortTitles.length === 1) {
    const firstExcerpt = cleanWhitespace(
      sorted[0]?.summary || extractPublicExcerpt(sorted[0]?.contentMd || '', 90)
    );
    metaDescription = en
      ? `Read "${shortTitles[0]}" on ${siteTitle}. ${firstExcerpt || siteDesc}`
      : `Simak "${shortTitles[0]}" di ${siteTitle}. ${firstExcerpt || siteDesc}`;
  } else {
    metaDescription = siteDesc || heroTitleClean || siteTitle;
  }
  metaDescription = clampSentence(metaDescription, 158);

  // 4. Social Hook (Hook message menarik di og:description & tombol Share WhatsApp/Sosmed)
  let socialHook: string;
  if (shortTitles.length >= 3) {
    const rest = totalCount - 2;
    if (en) {
      socialHook = topicPhrase
        ? `Curious about ${topicPhrase}? Start with "${shortTitles[0]}", "${shortTitles[1]}", plus ${rest} more ${rest === 1 ? 'note' : 'notes'} inside ${siteTitle}.`
        : `Fresh ideas on ${siteTitle}: dive into "${shortTitles[0]}", "${shortTitles[1]}", and ${rest} more curated reads.`;
    } else {
      socialHook = topicPhrase
        ? `Lagi cari insight soal ${topicPhrase}? Mulai dari "${shortTitles[0]}", "${shortTitles[1]}", plus ${rest} catatan pilihan lain di ${siteTitle}.`
        : `Bacaan segar di ${siteTitle}: ulas "${shortTitles[0]}", "${shortTitles[1]}", dan ${rest} tulisan menarik lainnya.`;
    }
  } else if (shortTitles.length === 2) {
    socialHook = en
      ? `Two fresh reads on ${siteTitle}: "${shortTitles[0]}" & "${shortTitles[1]}"${topicPhrase ? ` on ${topicPhrase}` : ''}.`
      : `Dua bahasan hangat di ${siteTitle}: "${shortTitles[0]}" & "${shortTitles[1]}"${topicPhrase ? ` seputar ${topicPhrase}` : ''}.`;
  } else if (shortTitles.length === 1) {
    const firstSnippet = cleanWhitespace(
      sorted[0]?.summary || extractPublicExcerpt(sorted[0]?.contentMd || '', 95)
    );
    socialHook = en
      ? `Featured read on ${siteTitle}: "${shortTitles[0]}"${firstSnippet ? ` — ${firstSnippet}` : ''}`
      : `Sorotan utama ${siteTitle}: "${shortTitles[0]}"${firstSnippet ? ` — ${firstSnippet}` : ''}`;
  } else {
    socialHook = en
      ? `${heroTitleClean || siteDesc || siteTitle}${author ? ` by ${author}` : ''}`
      : `${heroTitleClean || siteDesc || siteTitle}${author ? ` bersama ${author}` : ''}`;
  }
  socialHook = clampSentence(socialHook, 168);

  // 5. Cover Quote (teks ringkas untuk kotak sorotan di gambar 1080x1080 Frontpage)
  let coverQuote: string;
  if (shortTitles.length >= 2) {
    coverQuote = en
      ? `Latest (${totalCount}): "${shortTitles[0]}" · "${shortTitles[1]}"`
      : `Terbaru (${totalCount}): "${shortTitles[0]}" · "${shortTitles[1]}"`;
  } else if (shortTitles.length === 1) {
    coverQuote = en
      ? `Featured: ${shortTitles[0]}`
      : `Sorotan: ${shortTitles[0]}`;
  } else {
    coverQuote = siteDesc || heroTitleClean || siteTitle;
  }
  coverQuote = clampSentence(coverQuote, 120);

  return {
    metaTitle,
    ogTitle,
    metaDescription,
    socialHook,
    coverQuote,
    topTags: tags,
  };
}
