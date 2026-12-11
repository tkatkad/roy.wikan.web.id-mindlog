import type { DevLogConfig, Note } from '../types/note';
import { generateHeroSquareCover } from './heroCoverGenerator';
import { buildFrontpageSocialCopy, type FrontpageSocialCopy } from './socialSeoCopy';
import type { StorageAdapter } from './storage/adapter';

let activeGenerationPromise: Promise<FrontpageCoverSyncResult | null> | null = null;
let latestRequestToken = 0;

export interface FrontpageCoverSyncResult {
  sitePatch: Partial<DevLogConfig['site']>;
  copy: FrontpageSocialCopy;
  regeneratedImage: boolean;
  deletedOldUrl?: string;
}

/**
 * Menghasilkan tanda tangan (signature) ringkas untuk mendeteksi kapan cover 1080×1080
 * Frontpage wajib dibuat ulang:
 * - Gaya Hero / Font / Palet / Mode Gelap-Terang / Warna Aksen / Judul Hero berubah
 * - Atau ada artikel published baru / judul artikel berubah / artikel dihapus
 */
export function computeFrontpageCoverSignature(
  site: DevLogConfig['site'],
  publishedNotes: Note[]
): string {
  const pub = publishedNotes
    .filter((n) => n.status === 'published')
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));

  const noteFingerprint = pub
    .slice(0, 6)
    .map(
      (n) =>
        `${n.slug}:${n.title.trim()}:${(n.summary || '').trim().slice(0, 60)}:${(n.tags || [])
          .slice(0, 3)
          .join(',')}`
    )
    .join('|');

  return JSON.stringify({
    v: 3,
    t: (site.title || '').trim(),
    lt: (site.logoText || '').trim(),
    ht: (site.heroTitle || '').trim(),
    hk: (site.heroKicker || '').trim(),
    d: (site.description || '').trim(),
    a: (site.author || '').trim(),
    l: site.language,
    p: site.palette,
    pm: site.paletteMode,
    hs: site.heroStyle,
    hf: site.heroFont,
    hh: (site.heroHighlight || '').trim(),
    ha: (site.heroAccentOverride || '').trim(),
    nc: pub.length,
    nf: noteFingerprint,
  });
}

/**
 * Membuat / memperbarui featured image Frontpage 1080×1080 + copy SEO/OG/Hook medsos,
 * mengunggah gambar baru ke penyimpanan permanen (D1 / GitHub / local preview),
 * dan otomatis menghapus gambar frontpage lama agar tidak menumpuk sampah.
 */
export async function syncFrontpageFeaturedCoverAndMeta(params: {
  config: DevLogConfig;
  notes: Note[];
  storage: StorageAdapter;
  forceImageRegen?: boolean;
}): Promise<FrontpageCoverSyncResult | null> {
  const { config, notes, storage, forceImageRegen = false } = params;
  const publishedNotes = notes.filter((n) => n.status === 'published');
  const signature = computeFrontpageCoverSignature(config.site, publishedNotes);
  const copy = buildFrontpageSocialCopy(config.site, publishedNotes);

  const currentImg = (config.site.frontpageOgImage || '').trim();
  const canPersistImage = storage.canPersistMediaPermanently();
  const hasWhatsappSafeExt = /\.(?:jpe?g|png)(?:[?#].*)?$/i.test(currentImg);
  const sameImageValid =
    (!forceImageRegen &&
      Boolean(currentImg) &&
      hasWhatsappSafeExt &&
      config.site.frontpageOgSignature === signature) ||
    !canPersistImage;

  if (sameImageValid) {
    const metaChanged =
      config.site.frontpageSeoTitle !== copy.metaTitle ||
      config.site.frontpageOgTitle !== copy.ogTitle ||
      config.site.frontpageSeoDescription !== copy.metaDescription ||
      config.site.frontpageSocialHook !== copy.socialHook;

    if (!metaChanged) return null;
    return {
      sitePatch: {
        frontpageSeoTitle: copy.metaTitle,
        frontpageOgTitle: copy.ogTitle,
        frontpageSeoDescription: copy.metaDescription,
        frontpageSocialHook: copy.socialHook,
      },
      copy,
      regeneratedImage: false,
    };
  }

  const myToken = ++latestRequestToken;

  const runTask = async (): Promise<FrontpageCoverSyncResult | null> => {
    const compressed = await generateHeroSquareCover({
      title: config.site.heroTitle || config.site.title || 'Mind Log',
      summary: copy.coverQuote,
      tags: copy.topTags,
      author: config.site.author || 'Developer Owner',
      dateIso:
        publishedNotes[0]?.updatedAt || new Date().toISOString(),
      siteTitle: config.site.title || 'Mind Log',
      siteBaseUrl: config.site.baseUrl || '',
      heroStyle: config.site.heroStyle || 'default',
      heroFont: config.site.heroFont || 'auto',
      heroAccentOverride: config.site.heroAccentOverride,
      paletteId: config.site.palette || 'professional',
      bgMode: config.site.paletteMode || 'light',
      language: config.site.language,
      isFrontpage: true,
      articleCount: publishedNotes.length,
      size: 1080,
    });

    const newUrl = await storage.uploadImage(compressed);

    // Jika ada generasi baru yang lebih baru masuk saat upload sedang berjalan, bersihkan hasil usang ini
    if (myToken !== latestRequestToken) {
      if (newUrl && newUrl !== currentImg) {
        await storage.deleteImageByUrl(newUrl, { existingNotes: notes }).catch(() => {});
      }
      return null;
    }

    let deletedOldUrl: string | undefined;
    if (currentImg && currentImg !== newUrl) {
      const stillUsedByArticle = notes.some(
        (n) => n.coverImage?.trim() === currentImg || n.contentMd.includes(currentImg)
      );
      if (!stillUsedByArticle) {
        await storage.deleteImageByUrl(currentImg, { existingNotes: notes }).catch(() => {});
        deletedOldUrl = currentImg;
      }
    }

    return {
      sitePatch: {
        frontpageOgImage: newUrl,
        frontpageOgSignature: signature,
        frontpageSeoTitle: copy.metaTitle,
        frontpageOgTitle: copy.ogTitle,
        frontpageSeoDescription: copy.metaDescription,
        frontpageSocialHook: copy.socialHook,
      },
      copy,
      regeneratedImage: true,
      deletedOldUrl,
    };
  };

  // Serialize generation tasks so old images are always tracked and deleted cleanly
  const chained = activeGenerationPromise
    ? activeGenerationPromise.catch(() => null).then(runTask)
    : runTask();

  activeGenerationPromise = chained;
  try {
    return await chained;
  } finally {
    if (activeGenerationPromise === chained) {
      activeGenerationPromise = null;
    }
  }
}
