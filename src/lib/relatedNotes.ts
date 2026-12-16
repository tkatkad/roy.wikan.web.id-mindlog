import type { Note } from '../types/note';

const STOPWORDS = new Set([
  // Indonesian
  'yang', 'untuk', 'dengan', 'dari', 'pada', 'dalam', 'atau', 'akan', 'juga',
  'tidak', 'bisa', 'adalah', 'sebagai', 'karena', 'oleh', 'saat', 'tentang',
  'agar', 'lebih', 'hanya', 'sudah', 'masih', 'sangat', 'harus', 'dapat',
  'seperti', 'antara', 'namun', 'ketika', 'setelah', 'sebelum', 'tersebut',
  'secara', 'semua', 'setiap', 'tanpa', 'bahwa', 'hingga', 'sampai', 'serta',
  'bukan', 'jika', 'kalau', 'maka', 'yaitu', 'yakni', 'maupun', 'atau',
  'supaya', 'bila', 'lalu', 'kemudian', 'sedang', 'masih', 'telah', 'belum',
  'kami', 'kita', 'anda', 'mereka', 'saya', 'kamu', 'atau', 'lain', 'lainnya',
  'bagian', 'contoh', 'cara', 'membuat', 'menggunakan', 'dipakai', 'menjadi',
  'banyak', 'sedikit', 'pertama', 'kedua', 'ketiga', 'berikut', 'dibawah',
  'diatas', 'terkait', 'artikel', 'catatan', 'tulisan', 'halaman',
  // English
  'this', 'that', 'with', 'from', 'have', 'your', 'about', 'they', 'will',
  'would', 'there', 'their', 'what', 'when', 'where', 'which', 'while',
  'into', 'more', 'most', 'some', 'such', 'than', 'then', 'them', 'these',
  'those', 'very', 'just', 'also', 'only', 'been', 'being', 'were', 'does',
  'make', 'made', 'like', 'each', 'other', 'into', 'over', 'after', 'before',
  'between', 'through', 'during', 'without', 'using', 'used', 'example',
  'note', 'notes', 'article', 'post', 'guide', 'page',
]);

function stripLockedAndMarkup(raw: string): string {
  return String(raw || '')
    .replace(/^:::(?:locked|widget|sh|tp|shopee)[^\n]*\n[\s\S]*?^:::\s*$/gm, ' ')
    .replace(/^:::(?:sh|tp|shopee)(?:\{[^}]*\})?\s*:::\s*$/gm, ' ')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{]|_{3,})[^\n]*_{3,}[ \t]*$/gim, ' ')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{])[^\n]*\n[\s\S]*?^(?::::|___+)[ \t]*$/gim, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
}

function extractKeywords(raw: string, maxUnique = 120): Set<string> {
  const cleaned = stripLockedAndMarkup(raw)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '');

  const tokens = cleaned.match(/[a-z0-9]{4,}/g) || [];
  const freq = new Map<string, number>();

  for (const token of tokens) {
    if (/^\d+$/.test(token)) continue;
    if (STOPWORDS.has(token)) continue;
    freq.set(token, (freq.get(token) || 0) + 1);
  }

  return new Set(
    Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, maxUnique)
      .map(([word]) => word)
  );
}

export interface ScoredRelatedNote {
  note: Note;
  score: number;
  tagOverlap: number;
}

/**
 * Menghitung kedekatan keterkaitan artikel kandidat terhadap artikel saat ini
 * berdasarkan irisan topik (tags) serta kemiripan kata kunci judul & body publik.
 */
export function rankRelatedNotes(
  currentNote: Note,
  candidates: Note[]
): ScoredRelatedNote[] {
  const currentTags = new Set(
    (currentNote.tags || []).map((t) => t.trim().toLowerCase()).filter(Boolean)
  );
  const currentTitleTokens = extractKeywords(
    `${currentNote.title} ${(currentNote.tags || []).join(' ')}`,
    32
  );
  const currentBodyTokens = extractKeywords(
    `${currentNote.summary || ''} ${currentNote.contentMd || ''}`,
    120
  );

  return candidates
    .filter((n) => n.slug !== currentNote.slug && n.status === 'published')
    .map((candidate) => {
      const candTags = (candidate.tags || [])
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const tagOverlap = candTags.filter((t) => currentTags.has(t)).length;

      const candTitleTokens = extractKeywords(
        `${candidate.title} ${(candidate.tags || []).join(' ')}`,
        32
      );
      const candBodyTokens = extractKeywords(
        `${candidate.summary || ''} ${candidate.contentMd || ''}`,
        120
      );

      let titleHits = 0;
      for (const tok of candTitleTokens) {
        if (currentTitleTokens.has(tok)) {
          titleHits += 2;
        } else if (currentBodyTokens.has(tok)) {
          titleHits += 1;
        }
      }

      let bodyHits = 0;
      for (const tok of candBodyTokens) {
        if (currentTitleTokens.has(tok)) {
          bodyHits += 1.5;
        } else if (currentBodyTokens.has(tok)) {
          bodyHits += 1;
        }
      }

      const contentScore =
        Math.min(18, titleHits * 2.5) + Math.min(22, bodyHits * 1.4);
      const score = tagOverlap * 15 + contentScore;

      return {
        note: candidate,
        score,
        tagOverlap,
      };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.tagOverlap - a.tagOverlap ||
        b.note.updatedAt.localeCompare(a.note.updatedAt)
    );
}

/**
 * Mengambil maksimal `limit` catatan terkait untuk box tengah artikel ("Baca Juga :")
 * maupun daftar "Catatan Terkait Berdasarkan Topik" di bawah artikel.
 */
export function pickRelatedNotes(
  currentNote: Note,
  allPublishedNotes: Note[],
  limit: number,
  options?: { fillWithRecentIfSparse?: boolean }
): Note[] {
  const ranked = rankRelatedNotes(currentNote, allPublishedNotes);
  const relevant = ranked.filter((item) => item.score > 0).map((item) => item.note);

  if (relevant.length >= limit || !options?.fillWithRecentIfSparse) {
    return relevant.slice(0, limit);
  }

  const pickedSlugs = new Set(relevant.map((n) => n.slug));
  const fallback = [...allPublishedNotes]
    .filter(
      (n) =>
        n.slug !== currentNote.slug &&
        n.status === 'published' &&
        !pickedSlugs.has(n.slug)
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return [...relevant, ...fallback].slice(0, limit);
}
