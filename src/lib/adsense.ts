import type {
  AdSenseManualSlotConfig,
  AdSenseManualSlotsConfig,
  AdSenseSlotFormat,
  DevLogConfig,
  HeroArticleAdConfig,
  HeroArticleAdMode,
  HeroArticleAdRotationOrder,
  HeroPromoSlot,
  Note,
} from '../types/note';
import { isEnglishLang } from './i18n';
import { extractPublicExcerpt, extractPublicImages } from './markdown';

export interface ParsedPublisherId {
  caPub: string; // ca-pub-1234567890123456
  pubOnly: string; // pub-1234567890123456
}

export interface AdSenseAuditItem {
  id: string;
  label: string;
  status: 'pass' | 'warn' | 'action';
  detail: string;
}

export function normalizePublisherId(raw: string): ParsedPublisherId | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;

  const digitsMatch = cleaned.match(/^(?:ca-)?pub-(\d{10,20})$/);
  if (!digitsMatch) return null;

  const digits = digitsMatch[1];
  return {
    caPub: `ca-pub-${digits}`,
    pubOnly: `pub-${digits}`,
  };
}

export function generateAdsTxt(publisherId: string, en = false): string {
  const parsed = normalizePublisherId(publisherId);
  if (!parsed) {
    if (en) {
      return `# No valid AdSense Publisher ID configured yet.\n# Enter your Publisher ID (e.g. ca-pub-1234567890123456) in Editor Room -> AdSense & Legal.\n# google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0\n`;
    }
    return `# Belum ada Publisher ID AdSense yang valid.\n# Isi Publisher ID (misal ca-pub-1234567890123456) di Editor Room -> AdSense & Legal.\n# google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0\n`;
  }
  return `google.com, ${parsed.pubOnly}, DIRECT, f08c47fec0942fa0\n`;
}

export function normalizeAdSlotId(raw: string): string {
  const digits = String(raw || '').trim().replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 20) return '';
  return digits;
}

export function normalizeAdSlotFormat(
  raw: unknown,
  fallback: AdSenseSlotFormat = 'display-responsive'
): AdSenseSlotFormat {
  if (raw === 'display-responsive' || raw === 'in-article' || raw === 'multiplex') {
    return raw;
  }
  return fallback;
}

export function createDefaultManualAdsConfig(): AdSenseManualSlotsConfig {
  return {
    enabled: false,
    approvedByAdsense: false,
    topArticle: {
      enabled: false,
      slotId: '',
      format: 'display-responsive',
      customHtml: '',
    },
    midArticle: {
      enabled: false,
      slotId: '',
      format: 'in-article',
      customHtml: '',
    },
    bottomArticle: {
      enabled: false,
      slotId: '',
      format: 'display-responsive',
      customHtml: '',
    },
  };
}

export function normalizeManualAdsConfig(
  raw?: Partial<AdSenseManualSlotsConfig> | null
): AdSenseManualSlotsConfig {
  const defaults = createDefaultManualAdsConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const normSlot = (
    input: Partial<AdSenseManualSlotConfig> | undefined,
    fallback: AdSenseManualSlotConfig
  ): AdSenseManualSlotConfig => ({
    enabled: Boolean(input?.enabled),
    slotId: normalizeAdSlotId(String(input?.slotId || '')),
    format: normalizeAdSlotFormat(input?.format, fallback.format),
    customHtml: typeof input?.customHtml === 'string' ? input.customHtml.slice(0, 4000) : '',
  });

  return {
    enabled: Boolean(raw.enabled),
    approvedByAdsense: Boolean(raw.approvedByAdsense),
    topArticle: normSlot(raw.topArticle, defaults.topArticle),
    midArticle: normSlot(raw.midArticle, defaults.midArticle),
    bottomArticle: normSlot(raw.bottomArticle, defaults.bottomArticle),
  };
}

export const HERO_PROMO_SLOT_COUNT = 10;
export const MAX_HERO_PROMO_HTML_CHARS = 8000;

export function normalizeHeroArticleAdMode(raw: unknown): HeroArticleAdMode {
  if (raw === 'adsense' || raw === 'custom' || raw === 'rotated-both' || raw === 'off') {
    return raw;
  }
  return 'off';
}

export function normalizeHeroArticleAdRotationOrder(raw: unknown): HeroArticleAdRotationOrder {
  return raw === 'random' ? 'random' : 'sequential';
}

export function createDefaultHeroPromoSlots(): HeroPromoSlot[] {
  return Array.from({ length: HERO_PROMO_SLOT_COUNT }, (_, idx) => ({
    id: idx + 1,
    enabled: false,
    name: '',
    label: '',
    html: '',
  }));
}

export function createDefaultHeroArticleAdConfig(): HeroArticleAdConfig {
  return {
    enabled: false,
    mode: 'off',
    rotationOrder: 'sequential',
    slotId: '',
    format: 'display-responsive',
    customHtml: '',
    customLabel: '',
    customSlots: createDefaultHeroPromoSlots(),
  };
}

export function normalizeHeroArticleAdConfig(
  raw?: Partial<HeroArticleAdConfig> | null
): HeroArticleAdConfig {
  const defaults = createDefaultHeroArticleAdConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const legacyHtml =
    typeof raw.customHtml === 'string'
      ? raw.customHtml.slice(0, MAX_HERO_PROMO_HTML_CHARS)
      : '';

  const rawSlots = Array.isArray(raw.customSlots) ? raw.customSlots : [];
  const slots: HeroPromoSlot[] = [];

  for (let i = 0; i < HERO_PROMO_SLOT_COUNT; i++) {
    const slotId = i + 1;
    const matched = rawSlots.find((s) => s && Number(s.id) === slotId) || rawSlots[i];
    if (matched && typeof matched === 'object') {
      slots.push({
        id: slotId,
        enabled: Boolean(matched.enabled),
        name: typeof matched.name === 'string' ? matched.name.slice(0, 60) : '',
        label: typeof matched.label === 'string' ? matched.label.trim().slice(0, 40) : '',
        html:
          typeof matched.html === 'string'
            ? matched.html.slice(0, MAX_HERO_PROMO_HTML_CHARS)
            : '',
      });
    } else {
      slots.push({
        id: slotId,
        enabled: false,
        name: '',
        label: '',
        html: '',
      });
    }
  }

  // Migrasi otomatis: jika sebelumnya ada customHtml tunggal dan semua slot masih kosong, masukkan ke Slot 1
  const hasAnySlotHtml = slots.some((s) => Boolean(s.html.trim()));
  if (!hasAnySlotHtml && legacyHtml.trim()) {
    slots[0] = {
      ...slots[0],
      enabled: true,
      html: legacyHtml,
    };
  }

  const firstActiveHtml =
    slots.find((s) => s.enabled && s.html.trim())?.html || slots[0]?.html || legacyHtml;

  return {
    enabled: Boolean(raw.enabled),
    mode: normalizeHeroArticleAdMode(raw.mode),
    rotationOrder: normalizeHeroArticleAdRotationOrder(raw.rotationOrder),
    slotId: normalizeAdSlotId(String(raw.slotId || '')),
    format: normalizeAdSlotFormat(raw.format, 'display-responsive'),
    customHtml: firstActiveHtml,
    customLabel:
      typeof raw.customLabel === 'string' ? raw.customLabel.trim().slice(0, 40) : '',
    customSlots: slots,
  };
}

export function getActiveHeroPromoSlots(heroConfig: HeroArticleAdConfig): HeroPromoSlot[] {
  const slots = heroConfig.customSlots || [];
  return slots.filter((s) => s.enabled && Boolean(s.html.trim()));
}

/**
 * Mengecek apakah cover artikel saat ini merupakan Hero Cover hasil auto-generate
 * (berisi teks judul/kutipan/tag bergaya Hero), bukan foto featured image asli/inline.
 */
export function isAutoGeneratedHeroCover(
  note: Pick<Note, 'coverImage' | 'coverDisplayMode' | 'contentMd' | 'coverSource'>
): boolean {
  const explicitCover = (note.coverImage || '').trim();
  if (!explicitCover) return false;
  if (note.coverDisplayMode === 'card-og-only') return false;
  if (note.coverSource === 'generated') return true;
  if (note.coverSource === 'manual' || note.coverSource === 'inline') return false;

  const inlineImages = extractPublicImages(note.contentMd);
  if (inlineImages.includes(explicitCover)) return false;

  // Pola nama file GitHub/lokal dari generateHeroSquareCover
  if (/(?:^|\/)(?:hero-cover|frontpage-hero)-/i.test(explicitCover)) {
    return true;
  }

  // Pola gambar D1 (/api/images/img-...) yang tidak muncul di dalam body markdown
  if (/\/api\/images\/img-[a-z0-9-]+(?:\.(?:jpe?g|png|webp))?(?:[?#].*)?$/i.test(explicitCover)) {
    return true;
  }

  // Fallback lokal data URL JPEG yang bukan inline image
  if (/^data:image\/jpeg;base64,/i.test(explicitCover)) {
    return true;
  }

  return false;
}

/**
 * Mengecek apakah akun AdSense siap menayangkan unit iklan Hero (Publisher ID valid + disetujui AdSense).
 * Tidak memerlukan master toggle `manualAds.enabled` karena slot Hero memiliki saklar & mode sendiri.
 */
export function isHeroAdSenseReady(config: DevLogConfig): boolean {
  const parsed = normalizePublisherId(config.adsense.publisherId);
  if (!parsed) return false;
  const manual = normalizeManualAdsConfig(config.adsense.manualAds);
  return manual.approvedByAdsense;
}

export interface HeroArticleAdResolution {
  shouldReplaceHeroCover: boolean;
  canAdsense: boolean;
  canCustom: boolean;
  activeCustomSlots: HeroPromoSlot[];
  mode: HeroArticleAdMode;
  rotationOrder: HeroArticleAdRotationOrder;
  heroConfig: HeroArticleAdConfig;
}

export function resolveHeroArticleAd(
  config: DevLogConfig,
  note: Pick<Note, 'status' | 'coverImage' | 'coverDisplayMode' | 'contentMd' | 'coverSource'>
): HeroArticleAdResolution {
  const heroConfig = normalizeHeroArticleAdConfig(config.adsense.heroArticleAd);
  const rotationOrder = normalizeHeroArticleAdRotationOrder(heroConfig.rotationOrder);
  if (
    note.status !== 'published' ||
    !heroConfig.enabled ||
    heroConfig.mode === 'off' ||
    !isAutoGeneratedHeroCover(note)
  ) {
    return {
      shouldReplaceHeroCover: false,
      canAdsense: false,
      canCustom: false,
      activeCustomSlots: [],
      mode: heroConfig.mode,
      rotationOrder,
      heroConfig,
    };
  }

  const cleanSlot = normalizeAdSlotId(heroConfig.slotId);
  const canAdsense =
    (heroConfig.mode === 'adsense' || heroConfig.mode === 'rotated-both') &&
    isHeroAdSenseReady(config) &&
    Boolean(cleanSlot);
  const activeCustomSlots =
    heroConfig.mode === 'custom' || heroConfig.mode === 'rotated-both'
      ? getActiveHeroPromoSlots(heroConfig)
      : [];
  const canCustom = activeCustomSlots.length > 0;

  return {
    shouldReplaceHeroCover: canAdsense || canCustom,
    canAdsense,
    canCustom,
    activeCustomSlots,
    mode: heroConfig.mode,
    rotationOrder,
    heroConfig,
  };
}

/**
 * Mengecek apakah seluruh syarat global untuk menampilkan slot iklan manual terpenuhi:
 * 1) Publisher ID global valid (ca-pub-XXXXXXXXXXXXXXXX)
 * 2) Fitur slot iklan manual diaktifkan
 * 3) Admin mengonfirmasi akun/situs sudah disetujui oleh reviewer AdSense
 */
export function isManualAdsGloballyReady(config: DevLogConfig): boolean {
  const parsed = normalizePublisherId(config.adsense.publisherId);
  if (!parsed) return false;
  const manual = normalizeManualAdsConfig(config.adsense.manualAds);
  return manual.enabled && manual.approvedByAdsense;
}

export function hasAnyActiveManualAdSlot(config: DevLogConfig): boolean {
  const manual = normalizeManualAdsConfig(config.adsense.manualAds);
  const hasInArticleManual =
    isManualAdsGloballyReady(config) &&
    ((manual.topArticle.enabled && Boolean(manual.topArticle.slotId || manual.topArticle.customHtml?.trim())) ||
      (manual.midArticle.enabled && Boolean(manual.midArticle.slotId || manual.midArticle.customHtml?.trim())) ||
      (manual.bottomArticle.enabled && Boolean(manual.bottomArticle.slotId || manual.bottomArticle.customHtml?.trim())));

  const hero = normalizeHeroArticleAdConfig(config.adsense.heroArticleAd);
  const hasHeroAdsense =
    hero.enabled &&
    (hero.mode === 'adsense' || hero.mode === 'rotated-both') &&
    isHeroAdSenseReady(config) &&
    Boolean(normalizeAdSlotId(hero.slotId));

  return hasInArticleManual || hasHeroAdsense;
}

/**
 * Mem-parse kode unit iklan AdSense mentah (jika user menempelkan snippet dari dashboard AdSense)
 * untuk mengekstrak Publisher ID, Slot ID, dan format iklan otomatis.
 */
export function parseAdSenseUnitSnippet(rawInput: string): {
  publisherId?: string;
  slotId?: string;
  format?: AdSenseSlotFormat;
} {
  const text = String(rawInput || '').trim();
  if (!text) return {};

  const clientMatch = text.match(/data-ad-client=["']((?:ca-)?pub-\d{10,20})["']/i);
  const slotMatch = text.match(/data-ad-slot=["'](\d{6,20})["']/i);
  const layoutMatch = text.match(/data-ad-layout=["']([^"']+)["']/i);
  const formatMatch = text.match(/data-ad-format=["']([^"']+)["']/i);

  let detectedFormat: AdSenseSlotFormat | undefined;
  const layoutVal = (layoutMatch?.[1] || '').toLowerCase();
  const formatVal = (formatMatch?.[1] || '').toLowerCase();

  if (layoutVal === 'in-article' || formatVal === 'fluid') {
    detectedFormat = 'in-article';
  } else if (formatVal === 'autorelaxed') {
    detectedFormat = 'multiplex';
  } else if (formatVal === 'auto') {
    detectedFormat = 'display-responsive';
  }

  const parsedPub = clientMatch?.[1] ? normalizePublisherId(clientMatch[1]) : null;
  const cleanSlot = slotMatch?.[1] ? normalizeAdSlotId(slotMatch[1]) : normalizeAdSlotId(text);

  return {
    publisherId: parsedPub?.caPub,
    slotId: cleanSlot || undefined,
    format: detectedFormat,
  };
}

/**
 * Menghasilkan snippet JS & <ins> Google AdSense resmi secara otomatis berdasarkan Publisher ID global,
 * Slot ID, dan format iklan ideal.
 */
export function buildAdSenseSlotSnippet(
  publisherId: string,
  slot: Pick<AdSenseManualSlotConfig, 'slotId' | 'format' | 'customHtml'>
): string {
  if (slot.customHtml && slot.customHtml.trim()) {
    return slot.customHtml.trim();
  }
  const parsedPub = normalizePublisherId(publisherId);
  const client = parsedPub?.caPub || 'ca-pub-XXXXXXXXXXXXXXXX';
  const slotId = normalizeAdSlotId(slot.slotId) || 'XXXXXXXXXX';

  if (slot.format === 'in-article') {
    return `<ins class="adsbygoogle"
     style="display:block; text-align:center;"
     data-ad-layout="in-article"
     data-ad-format="fluid"
     data-ad-client="${client}"
     data-ad-slot="${slotId}"></ins>
<script>
     (adsbygoogle = window.adsbygoogle || []).push({});
</script>`;
  }

  if (slot.format === 'multiplex') {
    return `<ins class="adsbygoogle"
     style="display:block"
     data-ad-format="autorelaxed"
     data-ad-client="${client}"
     data-ad-slot="${slotId}"></ins>
<script>
     (adsbygoogle = window.adsbygoogle || []).push({});
</script>`;
  }

  return `<ins class="adsbygoogle"
     style="display:block"
     data-ad-client="${client}"
     data-ad-slot="${slotId}"
     data-ad-format="auto"
     data-full-width-responsive="true"></ins>
<script>
     (adsbygoogle = window.adsbygoogle || []).push({});
</script>`;
}

/**
 * Menyuntikkan meta google-adsense-account dan script adsbygoogle.js
 * HANYA pada halaman publik ketika Publisher ID valid dan diaktifkan oleh Admin
 * (baik lewat skrip verifikasi / Auto Ads maupun slot iklan manual yang sudah disetujui).
 */
export function syncAdSenseHeadTags(config: DevLogConfig, isPublicIndexablePage: boolean): void {
  if (typeof document === 'undefined') return;

  const parsed = normalizePublisherId(config.adsense.publisherId);
  const needsGlobalScript =
    config.adsense.enableVerificationScript || hasAnyActiveManualAdSlot(config);
  const shouldInject = isPublicIndexablePage && Boolean(parsed) && needsGlobalScript;

  const existingMeta = document.querySelector<HTMLMetaElement>('meta[name="google-adsense-account"]');
  const existingScript = document.getElementById('mindlog-adsense-script');

  if (!shouldInject || !parsed) {
    existingMeta?.remove();
    existingScript?.remove();
    return;
  }

  let meta = existingMeta;
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'google-adsense-account';
    document.head.appendChild(meta);
  }
  meta.content = parsed.caPub;

  const expectedSrc = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${parsed.caPub}`;
  if (!existingScript || existingScript.getAttribute('src') !== expectedSrc) {
    existingScript?.remove();
    const script = document.createElement('script');
    script.id = 'mindlog-adsense-script';
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = expectedSrc;
    document.head.appendChild(script);
  }
}

/**
 * Mengaudit kesiapan situs secara riil berdasarkan prasyarat persetujuan Google AdSense.
 */
export function auditAdSenseReadiness(config: DevLogConfig, notes: Note[]): AdSenseAuditItem[] {
  const published = notes.filter((n) => n.status === 'published');
  const wordCounts = published.map((n) => {
    const publicText = extractPublicExcerpt(n.contentMd, 50_000);
    return publicText.split(/\s+/).filter(Boolean).length;
  });

  const avgWords =
    wordCounts.length > 0
      ? Math.round(wordCounts.reduce((sum, c) => sum + c, 0) / wordCounts.length)
      : 0;
  const thinPosts = wordCounts.filter((w) => w < 200).length;

  const baseUrl = config.site.baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
  const isCustomDomain =
    Boolean(baseUrl) &&
    !baseUrl.includes('localhost') &&
    !baseUrl.includes('127.0.0.1') &&
    !baseUrl.includes('.github.io') &&
    !baseUrl.includes('.pages.dev') &&
    !baseUrl.includes('.run.app');

  const hasValidEmail =
    Boolean(config.adsense.contactEmail.trim()) &&
    !config.adsense.contactEmail.includes('example.com') &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.adsense.contactEmail.trim());

  const parsedPub = normalizePublisherId(config.adsense.publisherId);
  const en = isEnglishLang(config.site.language);

  if (en) {
    return [
      {
        id: 'trust-pages',
        label: 'Required Trust Pages (About, Privacy, Terms, Disclaimer, Contact)',
        status: 'pass',
        detail:
          'All five compliance pages are generated automatically, linked in the footer, indexed by search crawlers, and included in sitemap.xml.',
      },
      {
        id: 'contact-identity',
        label: 'Publisher Identity, Email & Official Contact',
        status: hasValidEmail ? 'pass' : 'warn',
        detail: hasValidEmail
          ? `Using active contact email: ${config.adsense.contactEmail}${config.adsense.contactPhone ? ` · WhatsApp/Phone: ${config.adsense.contactPhone}` : ''}`
          : `Email is still a placeholder (${config.adsense.contactEmail}). Replace it with your active email before applying for AdSense.${config.adsense.contactPhone ? ` (Default WhatsApp/Phone active: ${config.adsense.contactPhone})` : ''}`,
      },
      {
        id: 'published-volume',
        label: 'Published Article Volume (Recommended >= 12–15 posts)',
        status: published.length >= 12 ? 'pass' : published.length >= 6 ? 'warn' : 'action',
        detail: `Currently ${published.length} published notes. Google AdSense typically expects at least 12–15 original indexed articles.`,
      },
      {
        id: 'content-depth',
        label: 'Public Content Depth (Anti Thin-Content)',
        status: avgWords >= 300 && thinPosts === 0 ? 'pass' : 'warn',
        detail: `Average ${avgWords} public words per note (${thinPosts} notes under 200 words). Aim for >= 300 informative public words outside locked blocks.`,
      },
      {
        id: 'cookie-notice',
        label: 'Cookie Consent & Ad Personalization Notice',
        status: config.adsense.enableCookieNotice ? 'pass' : 'warn',
        detail: config.adsense.enableCookieNotice
          ? 'Cookie consent banner is enabled for first-time visitors with a direct link to the Privacy Policy.'
          : 'Cookie consent banner is disabled. Recommended to enable for personalized ad compliance.',
      },
      {
        id: 'custom-domain',
        label: 'Custom Top-Level Domain (.com / .id / .dev)',
        status: isCustomDomain ? 'pass' : 'warn',
        detail: isCustomDomain
          ? `Using custom domain: ${baseUrl}`
          : `Detected preview/hosting subdomain (${baseUrl}). AdSense applications require your own Top-Level Domain.`,
      },
      {
        id: 'publisher-id',
        label: 'Publisher ID (ca-pub-...) & ads.txt',
        status: parsedPub ? 'pass' : 'warn',
        detail: parsedPub
          ? `Publisher ID ${parsedPub.caPub} is ready for ads.txt${config.adsense.enableVerificationScript ? ' and <head> verification script is active.' : ' (enable the verification script toggle before submitting for review).'}`
          : 'Not set yet. Enter your Publisher ID once you create a Google AdSense account.',
      },
    ];
  }

  return [
    {
      id: 'trust-pages',
      label: 'Halaman Wajib (Tentang, Privasi, Ketentuan, Disclaimer, Kontak)',
      status: 'pass',
      detail:
        'Kelima halaman kepatuhan tersedia otomatis, tertaut di footer situs, terindeks Googlebot, dan masuk ke sitemap.xml.',
    },
    {
      id: 'contact-identity',
      label: 'Identitas, Email & Kontak Resmi Pemilik',
      status: hasValidEmail ? 'pass' : 'warn',
      detail: hasValidEmail
        ? `Menggunakan email kontak aktif: ${config.adsense.contactEmail}${config.adsense.contactPhone ? ` · WhatsApp/Telp: ${config.adsense.contactPhone}` : ''}`
        : `Email saat ini masih placeholder (${config.adsense.contactEmail}). Ganti dengan email aktif Anda sebelum mendaftar AdSense.${config.adsense.contactPhone ? ` (WhatsApp/Telp default aktif: ${config.adsense.contactPhone})` : ''}`,
    },
    {
      id: 'published-volume',
      label: 'Jumlah Artikel Publik (Rekomendasi >= 12–15 artikel)',
      status: published.length >= 12 ? 'pass' : published.length >= 6 ? 'warn' : 'action',
      detail: `Saat ini ada ${published.length} catatan Published. Google AdSense umumnya menyetujui blog dengan minimal 12–15 artikel orisinal yang terindeks.`,
    },
    {
      id: 'content-depth',
      label: 'Kedalaman Konten Publik (Anti Thin-Content)',
      status: avgWords >= 300 && thinPosts === 0 ? 'pass' : 'warn',
      detail: `Rata-rata ${avgWords} kata publik per catatan (${thinPosts} catatan di bawah 200 kata). Usahakan tiap artikel publik memiliki >= 300 kata informatif di luar blok gembok.`,
    },
    {
      id: 'cookie-notice',
      label: 'Pemberitahuan Cookie & Privasi Iklan',
      status: config.adsense.enableCookieNotice ? 'pass' : 'warn',
      detail: config.adsense.enableCookieNotice
        ? 'Banner pemberitahuan cookie aktif untuk pengunjung pertama beserta tautan ke Kebijakan Privasi.'
        : 'Banner pemberitahuan cookie dimatikan. Disarankan aktif untuk kepatuhan iklan personalisasi.',
    },
    {
      id: 'custom-domain',
      label: 'Domain Kustom TLD (.com / .id / .dev)',
      status: isCustomDomain ? 'pass' : 'warn',
      detail: isCustomDomain
        ? `Menggunakan domain kustom: ${baseUrl}`
        : `Terdeteksi domain hosting/pratinjau (${baseUrl}). Pengajuan AdSense memerlukan domain milik sendiri (Top-Level Domain) yang dapat diakses publik.`,
    },
    {
      id: 'publisher-id',
      label: 'Publisher ID (ca-pub-...) & File ads.txt',
      status: parsedPub ? 'pass' : 'warn',
      detail: parsedPub
        ? `Publisher ID ${parsedPub.caPub} siap untuk ads.txt${config.adsense.enableVerificationScript ? ' dan skrip verifikasi <head> aktif.' : ' (aktifkan toggle skrip verifikasi saat mengajukan review).'}`
        : 'Belum diisi. Isi Publisher ID setelah Anda membuat akun Google AdSense.',
    },
  ];
}
