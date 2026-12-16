import type {
  DevLogConfig,
  Note,
  ShopeeProductItem,
  ShopeeRotatorConfig,
  ShopeeRotatorDisplayMode,
  ShopeeRotatorOrder,
  ShopeeRotatorPlacement,
} from '../types/note';
import { normalizeTagKey, resolveArticleVisibility } from './articleVisibility';
import { splitContentSegments } from './markdown';

export const SHOPEE_ROTATOR_POINTER_KEY = 'mindlog_shopee_rotator_ptr_v1';
export const SHOPEE_MIN_PUBLIC_WORDS = 300;
export const SHOPEE_MIN_WORDS_LIMIT = 1;
export const SHOPEE_MAX_WORDS_LIMIT = 5000;
export const SHOPEE_MATCH_THRESHOLD = 65;
export const MAX_SHOPEE_ITEMS = 300;
export const MAX_D1_SHOPEE_ITEMS = 2000;
export const SHOPEE_HOT_POOL_LIMIT = 70;
export const MAX_SHOPEE_EXCLUDED_SLUGS = 300;
export const MAX_SHOPEE_EXCLUDED_TAGS = 150;

export const DEFAULT_SHOPEE_EXCLUDED_TAGS = [
  'kebijakan',
  'edukasi-anak',
  'opini-sensitif',
];

export const DEFAULT_SHOPEE_CTA_ID = 'Cek Harga di Shopee';
export const DEFAULT_SHOPEE_CTA_EN = 'Check Price on Shopee';
export const DEFAULT_SHOPEE_TRANSPARENCY_ID = 'Tautan Afiliasi';
export const DEFAULT_SHOPEE_TRANSPARENCY_EN = 'Affiliate Link';

export const SHOPEE_REDIR_HOSTS = [
  { host: 's.shopee.co.id', label: 'Indonesia (s.shopee.co.id)' },
  { host: 's.shopee.sg', label: 'Singapore (s.shopee.sg)' },
  { host: 's.shopee.com.my', label: 'Malaysia (s.shopee.com.my)' },
  { host: 's.shopee.co.th', label: 'Thailand (s.shopee.co.th)' },
  { host: 's.shopee.vn', label: 'Vietnam (s.shopee.vn)' },
  { host: 's.shopee.ph', label: 'Philippines (s.shopee.ph)' },
] as const;

const TRACKING_QUERY_KEYS = new Set([
  'sp_atk',
  'xptdk',
  'uls_trackid',
  'smtt',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_content',
  'utm_term',
  'fbclid',
  'gclid',
  'af_siteid',
  'pid',
  'c',
  'af_click_lookback',
  'af_reengagement_window',
  'is_seller',
  'mmp_pid',
  '__classic__',
]);

const SHORTLINK_HOSTS = new Set([
  'shope.ee',
  'www.shope.ee',
  'shp.ee',
  'www.shp.ee',
]);

const MATCH_STOPWORDS = new Set([
  'di',
  'ke',
  'dari',
  'yang',
  'dan',
  'atau',
  'untuk',
  'pada',
  'dengan',
  'ini',
  'itu',
  'adalah',
  'dalam',
  'akan',
  'juga',
  'bisa',
  'dapat',
  'lebih',
  'cek',
  'lihat',
  'promo',
  'produk',
  'shopee',
  'harga',
  'beli',
  'terbaik',
  'murah',
  'diskon',
  'resmi',
  'original',
  'ori',
  'asli',
  'baru',
  'termurah',
  'terlaris',
  'berkualitas',
  'super',
  'premium',
  'viral',
  'bagus',
  'awet',
  'tahan',
  'lama',
  'cocok',
  'wajib',
  'punya',
  'rekomendasi',
  'cod',
  'flash',
  'sale',
  'ready',
  'stok',
  'stock',
  'garansi',
  'toko',
  'official',
  'store',
  'shop',
  'gratis',
  'ongkir',
  'free',
  'shipping',
  'seller',
  'jual',
  'sangat',
  'paling',
  'semua',
  'setiap',
  'cara',
  'buat',
  'agar',
  'supaya',
  'saat',
  'ketika',
  'jika',
  'bila',
  'karena',
  'sebagai',
  'oleh',
  'atau',
  'serta',
  'maupun',
  'tanpa',
  'sampai',
  'hingga',
  'antara',
  'warna',
  'hitam',
  'putih',
  'merah',
  'biru',
  'hijau',
  'kuning',
  'abu',
  'silver',
  'gold',
  'pink',
  'ungu',
  'coklat',
  'ukuran',
  'size',
  'mini',
  'kecil',
  'besar',
  'panjang',
  'pendek',
  'tipe',
  'seri',
  'versi',
  'paket',
  'lengkap',
  'komplit',
  'tahun',
  'bulan',
  'hari',
  'jam',
  'pcs',
  'unit',
  'set',
  'box',
  'the',
  'and',
  'for',
  'from',
  'with',
  'that',
  'this',
  'are',
  'was',
  'were',
  'have',
  'has',
  'can',
  'will',
  'you',
  'your',
  'our',
  'new',
  'top',
  'hot',
  'big',
  'check',
  'price',
  'view',
  'deal',
  'on',
  'in',
  'to',
  'of',
  'by',
  'all',
  'a',
  'an',
  'best',
]);

export function createDefaultShopeeRotatorConfig(
  siteBaseUrl?: string
): ShopeeRotatorConfig {
  return {
    enabled: false,
    affiliateId: '',
    redirHost: 's.shopee.co.id',
    subIdPrefix: buildDefaultShopeeSubIdPrefix(siteBaseUrl),
    rotationOrder: 'per-slug',
    placement: 'bottom',
    displayMode: 'auto',
    showTransparencyLabel: true,
    defaultTransparencyLabel: DEFAULT_SHOPEE_TRANSPARENCY_ID,
    defaultCtaLabel: DEFAULT_SHOPEE_CTA_ID,
    autoMarkEmptyTagAsFallbackGlobal: true,
    fallbackToAllWhenNoTagMatch: false,
    stripTrackingQueryParams: true,
    minPublicWords: SHOPEE_MIN_PUBLIC_WORDS,
    excludedSlugs: [],
    excludedTags: [...DEFAULT_SHOPEE_EXCLUDED_TAGS],
    items: [],
  };
}

export function sanitizeShopeeMinPublicWords(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return SHOPEE_MIN_PUBLIC_WORDS;
  return Math.max(
    SHOPEE_MIN_WORDS_LIMIT,
    Math.min(SHOPEE_MAX_WORDS_LIMIT, Math.round(n))
  );
}

export function sanitizeShopeeAffiliateId(raw: unknown): string {
  return String(raw ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 48);
}

export function sanitizeShopeeRedirHost(raw: unknown): string {
  const clean = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/+.*$/, '');
  if (SHOPEE_REDIR_HOSTS.some((entry) => entry.host === clean)) {
    return clean;
  }
  return 's.shopee.co.id';
}

function stripAppRouteSuffix(pathname: string): string {
  let p = String(pathname || '').trim().replace(/\/+$/, '');
  if (!p || p === '/') return '';
  p = p.replace(/\/(?:note|tag)\/[^/]+$/i, '');
  p = p.replace(/\/(?:about|contact|privacy|terms|disclaimer|guide|seo|tags|admin)$/i, '');
  return p.replace(/\/+$/, '');
}

export function formatShopeeSubIdAlphaTokens(
  raw: unknown,
  style: 'camel' | 'pascal' | 'lower' = 'camel'
): string {
  const parts = String(raw ?? '')
    .trim()
    .split(/[\s./_+\-,&]+/)
    .map((seg) => seg.replace(/[^A-Za-z]/g, ''))
    .filter(Boolean);
  if (parts.length === 0) return '';
  if (style === 'lower') {
    return parts.map((p) => p.toLowerCase()).join('');
  }
  return parts
    .map((part, idx) => {
      const lower = part.toLowerCase();
      if (style === 'camel' && idx === 0) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join('');
}

export function buildDefaultShopeeSubIdPrefix(siteBaseUrl?: string): string {
  let hostname = '';
  let pathname = '';

  const rawBase = String(siteBaseUrl || '').trim();
  if (rawBase) {
    try {
      const fallbackOrigin =
        typeof window !== 'undefined' ? window.location.origin : 'https://example.com';
      const parsed = new URL(rawBase, fallbackOrigin);
      hostname = parsed.hostname || '';
      pathname = parsed.pathname || '';
    } catch {
      const noProto = rawBase.replace(/^https?:\/\//i, '').split(/[?#]/)[0] || '';
      const slashIdx = noProto.indexOf('/');
      hostname = slashIdx >= 0 ? noProto.slice(0, slashIdx) : noProto;
      pathname = slashIdx >= 0 ? noProto.slice(slashIdx) : '';
    }
  }

  if (typeof window !== 'undefined') {
    if (!hostname) {
      hostname = window.location.hostname || '';
    }
    const cleanCurrentPath = stripAppRouteSuffix(window.location.pathname || '');
    if (!pathname || pathname === '/') {
      if (
        !rawBase ||
        window.location.origin.toLowerCase() === rawBase.replace(/\/+$/, '').toLowerCase()
      ) {
        pathname = cleanCurrentPath;
      }
    }
  }

  const cleanPath = stripAppRouteSuffix(pathname);
  const combined = [hostname, cleanPath].filter(Boolean).join('/');
  const formatted = formatShopeeSubIdAlphaTokens(combined, 'camel').slice(0, 80);
  return formatted || (hostname.toLowerCase() === 'localhost' ? 'localhost' : 'site');
}

export function sanitizeShopeeSubIdPrefixInput(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 80);
}

export function sanitizeShopeeSubIdPrefix(raw: unknown, siteBaseUrl?: string): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return buildDefaultShopeeSubIdPrefix(siteBaseUrl);
  }
  const formatted = /[^A-Za-z]/.test(trimmed)
    ? formatShopeeSubIdAlphaTokens(trimmed, 'camel').slice(0, 80)
    : trimmed.slice(0, 80);
  if (!formatted || formatted.toLowerCase() === 'blog') {
    return buildDefaultShopeeSubIdPrefix(siteBaseUrl);
  }
  return formatted;
}

export function isOfficialShopeeDomainHost(hostname: string): boolean {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host) return false;
  if (host === 'shopee.co.id' || host.endsWith('.shopee.co.id')) return true;
  if (host === 's.shopee.co.id') return true;
  if (host === 'shope.ee' || host === 'www.shope.ee') return true;
  // Izinkan domain Shopee regional resmi (sg, my, th, vn, ph)
  if (/^(?:[a-z0-9-]+\.)*shopee\.(?:sg|com\.my|co\.th|vn|ph)$/i.test(host)) return true;
  return false;
}

export function normalizeSafeHttpUrl(raw: unknown, maxLen = 900): string {
  const trimmed = String(raw ?? '').trim().slice(0, maxLen);
  if (!trimmed) return '';
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (
      /^(?:[a-z0-9-]+\.)*shopee\.[a-z.]{2,}/i.test(candidate) ||
      /^(?:shope|shp)\.ee\//i.test(candidate)
    ) {
      candidate = `https://${candidate}`;
    } else {
      return '';
    }
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export function normalizeSafeImageUrl(raw: unknown): string {
  const trimmed = String(raw ?? '').trim().slice(0, 900);
  if (!trimmed) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export interface AnalyzedShopeeUrl {
  valid: boolean;
  kind: 'origin' | 'an_redir' | 'shortlink' | 'other' | 'invalid';
  cleanUrl: string;
  originUrl: string;
  isShopeeDomain: boolean;
  canWrapAnRedir: boolean;
  hostname: string;
}

export function analyzeShopeeUrl(
  rawUrl: unknown,
  stripTrackingParams = true
): AnalyzedShopeeUrl {
  const normalized = normalizeSafeHttpUrl(rawUrl, 900);
  if (!normalized) {
    return {
      valid: false,
      kind: 'invalid',
      cleanUrl: '',
      originUrl: '',
      isShopeeDomain: false,
      canWrapAnRedir: false,
      hostname: '',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    return {
      valid: false,
      kind: 'invalid',
      cleanUrl: '',
      originUrl: '',
      isShopeeDomain: false,
      canWrapAnRedir: false,
      hostname: '',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const isRedirSubdomain = /^s\.shopee\.[a-z.]{2,}$/i.test(host);
  const isShopeeOriginHost =
    /^(?:[a-z0-9-]+\.)*shopee\.[a-z.]{2,}$/i.test(host) && !isRedirSubdomain;
  const isShortenerHost = SHORTLINK_HOSTS.has(host);

  if (isRedirSubdomain) {
    if (parsed.pathname.replace(/\/+$/, '') === '/an_redir') {
      const innerOrigin = parsed.searchParams.get('origin_link') || '';
      const innerNormalized = normalizeSafeHttpUrl(innerOrigin, 900);
      if (innerNormalized) {
        const innerAnalyzed = analyzeShopeeUrl(innerNormalized, stripTrackingParams);
        if (innerAnalyzed.valid && innerAnalyzed.originUrl) {
          return {
            valid: true,
            kind: 'an_redir',
            cleanUrl: innerAnalyzed.originUrl,
            originUrl: innerAnalyzed.originUrl,
            isShopeeDomain: true,
            canWrapAnRedir: true,
            hostname: host,
          };
        }
      }
    }
    return {
      valid: true,
      kind: 'shortlink',
      cleanUrl: parsed.toString(),
      originUrl: '',
      isShopeeDomain: true,
      canWrapAnRedir: false,
      hostname: host,
    };
  }

  if (isShortenerHost) {
    return {
      valid: true,
      kind: 'shortlink',
      cleanUrl: parsed.toString(),
      originUrl: '',
      isShopeeDomain: isOfficialShopeeDomainHost(host),
      canWrapAnRedir: false,
      hostname: host,
    };
  }

  if (stripTrackingParams && isShopeeOriginHost) {
    const keysToDelete: string[] = [];
    parsed.searchParams.forEach((_, key) => {
      const lower = key.toLowerCase();
      if (TRACKING_QUERY_KEYS.has(lower) || lower.startsWith('utm_')) {
        keysToDelete.push(key);
      }
    });
    for (const k of keysToDelete) {
      parsed.searchParams.delete(k);
    }
  }

  const finalStr = parsed.toString();
  return {
    valid: true,
    kind: isShopeeOriginHost ? 'origin' : 'other',
    cleanUrl: finalStr,
    originUrl: finalStr,
    isShopeeDomain: isOfficialShopeeDomainHost(host),
    canWrapAnRedir: isShopeeOriginHost,
    hostname: host,
  };
}

export function formatShopeeSubIdSlug(slug: unknown): string {
  const formatted = formatShopeeSubIdAlphaTokens(slug || 'artikel', 'pascal').slice(0, 64);
  return formatted || 'Artikel';
}

export function buildShopeeSubId(
  slug: string,
  placement = 'bottom',
  prefix = '',
  siteBaseUrl?: string
): string {
  const cleanPrefix = sanitizeShopeeSubIdPrefix(prefix, siteBaseUrl);
  const cleanPlacementRaw = String(placement || 'bottom')
    .trim()
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .slice(0, 16);
  const cleanPlacement = cleanPlacementRaw
    ? cleanPlacementRaw.charAt(0).toUpperCase() + cleanPlacementRaw.slice(1)
    : '';
  const cleanSlug = formatShopeeSubIdSlug(slug);
  return [cleanPrefix, cleanSlug, cleanPlacement].filter(Boolean).join('').slice(0, 128);
}

export interface BuiltShopeeAffiliateUrl {
  href: string;
  wrapped: boolean;
  warning: 'none' | 'shortlink' | 'missing_affiliate_id' | 'non_shopee' | 'invalid';
  originUrl: string;
  subId: string;
}

export function buildShopeeAffiliateUrl(options: {
  productUrl: string;
  affiliateId: string;
  redirHost?: string;
  slug?: string;
  placement?: string;
  subIdPrefix?: string;
  siteBaseUrl?: string;
  stripTrackingQueryParams?: boolean;
}): BuiltShopeeAffiliateUrl {
  const analyzed = analyzeShopeeUrl(
    options.productUrl,
    options.stripTrackingQueryParams !== false
  );
  const cleanAffId = sanitizeShopeeAffiliateId(options.affiliateId);
  const safeHost = sanitizeShopeeRedirHost(options.redirHost);
  const subId = buildShopeeSubId(
    options.slug || 'artikel',
    options.placement || 'bottom',
    options.subIdPrefix || '',
    options.siteBaseUrl
  );

  if (!analyzed.valid) {
    return {
      href: '',
      wrapped: false,
      warning: 'invalid',
      originUrl: '',
      subId,
    };
  }

  if (analyzed.kind === 'shortlink') {
    return {
      href: analyzed.cleanUrl,
      wrapped: false,
      warning: 'shortlink',
      originUrl: '',
      subId,
    };
  }

  if (!analyzed.canWrapAnRedir) {
    return {
      href: analyzed.cleanUrl,
      wrapped: false,
      warning: 'non_shopee',
      originUrl: analyzed.cleanUrl,
      subId,
    };
  }

  if (!cleanAffId) {
    return {
      href: analyzed.originUrl,
      wrapped: false,
      warning: 'missing_affiliate_id',
      originUrl: analyzed.originUrl,
      subId,
    };
  }

  const finalHref = `https://${safeHost}/an_redir?origin_link=${encodeURIComponent(
    analyzed.originUrl
  )}&affiliate_id=${encodeURIComponent(cleanAffId)}&sub_id=${encodeURIComponent(subId)}`;

  return {
    href: finalHref,
    wrapped: true,
    warning: 'none',
    originUrl: analyzed.originUrl,
    subId,
  };
}

export function inferShopeeProductTitleFromUrl(rawUrl: string): string {
  const analyzed = analyzeShopeeUrl(rawUrl, true);
  const source = analyzed.originUrl || analyzed.cleanUrl;
  if (!source) return '';
  try {
    const parsed = new URL(source);
    const path = decodeURIComponent(parsed.pathname).replace(/^\/+|\/+$/g, '');
    if (!path) return '';
    const cleaned = path
      .replace(/-i\.\d+\.\d+$/i, '')
      .replace(/^product\/\d+\/\d+$/i, '')
      .replace(/[-_]+/g, ' ')
      .trim();
    if (!cleaned || cleaned.length < 2) return '';
    return cleaned.slice(0, 110);
  } catch {
    return '';
  }
}

export function normalizeTagList(rawTags: unknown): string[] {
  const arr = Array.isArray(rawTags)
    ? rawTags
    : typeof rawTags === 'string'
    ? rawTags.split(/[,;]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    const k = normalizeTagKey(raw);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(k);
    if (out.length >= 25) break;
  }
  return out;
}

export function normalizeSlugList(rawSlugs: unknown, limit = MAX_SHOPEE_EXCLUDED_SLUGS): string[] {
  const arr = Array.isArray(rawSlugs)
    ? rawSlugs
    : typeof rawSlugs === 'string'
    ? rawSlugs.split(/[\n,;]+/)
    : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of arr) {
    const clean = String(item ?? '')
      .trim()
      .toLowerCase()
      .replace(/^\/+note\//, '')
      .replace(/^\/+|\/+$/g, '')
      .slice(0, 140);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= limit) break;
  }
  return out;
}

function makeItemId(seedIndex: number): string {
  return `shp-${Date.now().toString(36)}-${seedIndex}-${Math.random().toString(36).slice(2, 6)}`;
}

export function normalizeShopeeProductItem(
  raw: unknown,
  idx = 0,
  stripTracking = true,
  autoMarkEmptyTagAsFallback = false
): ShopeeProductItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const src = raw as Record<string, unknown>;
  const analyzed = analyzeShopeeUrl(src.productUrl, stripTracking);
  if (!analyzed.valid || !analyzed.isShopeeDomain) return null;

  const storedUrl = analyzed.originUrl || analyzed.cleanUrl;
  const rawTitle = String(src.title ?? '').trim().slice(0, 140);
  const title = rawTitle || inferShopeeProductTitleFromUrl(storedUrl);
  if (!title) return null;

  const description = String(src.description ?? '').trim().slice(0, 400);
  const imageUrl = normalizeSafeImageUrl(src.imageUrl);
  const targetTags = normalizeTagList(src.targetTags);
  const ctaLabel = String(src.ctaLabel ?? '').trim().slice(0, 80);
  const badge = String(src.badge ?? '').trim().slice(0, 32);
  const id =
    String(src.id ?? '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || makeItemId(idx);

  const isFallbackGlobal =
    typeof src.isFallbackGlobal === 'boolean'
      ? src.isFallbackGlobal
      : autoMarkEmptyTagAsFallback && targetTags.length === 0;

  const rawCatalogIndex = Number(src.catalogIndex);
  const catalogIndex =
    Number.isFinite(rawCatalogIndex) && rawCatalogIndex >= 1
      ? Math.round(rawCatalogIndex)
      : undefined;

  return {
    id,
    ...(catalogIndex ? { catalogIndex } : {}),
    enabled: src.enabled !== false,
    productUrl: storedUrl,
    title,
    description,
    imageUrl,
    targetTags,
    ctaLabel,
    ...(badge ? { badge } : {}),
    isFallbackGlobal,
  };
}

function isValidOrder(val: unknown): val is ShopeeRotatorOrder {
  return val === 'sequential' || val === 'random' || val === 'per-slug';
}

function isValidPlacement(val: unknown): val is ShopeeRotatorPlacement {
  return val === 'bottom' || val === 'mid' || val === 'both';
}

function isValidDisplayMode(val: unknown): val is ShopeeRotatorDisplayMode {
  return val === 'auto' || val === 'card' || val === 'link';
}

export function normalizeShopeeRotatorConfig(
  raw: Partial<ShopeeRotatorConfig> | undefined | null,
  siteBaseUrl?: string
): ShopeeRotatorConfig {
  const defaults = createDefaultShopeeRotatorConfig(siteBaseUrl);
  if (!raw || typeof raw !== 'object') return defaults;

  const stripTracking = raw.stripTrackingQueryParams !== false;
  const autoMarkEmpty = raw.autoMarkEmptyTagAsFallbackGlobal !== false;
  const rawItems = Array.isArray(raw.items) ? raw.items.slice(0, MAX_SHOPEE_ITEMS) : [];
  const items: ShopeeProductItem[] = [];
  for (let i = 0; i < rawItems.length; i++) {
    const normalized = normalizeShopeeProductItem(rawItems[i], i, stripTracking, autoMarkEmpty);
    if (normalized) items.push(normalized);
  }

  const rawCatalogTotal = Number(raw.catalogTotal);
  const catalogTotal =
    Number.isFinite(rawCatalogTotal) && rawCatalogTotal >= 0
      ? Math.round(rawCatalogTotal)
      : undefined;
  const rawHotPoolLimit = Number(raw.hotPoolLimit);
  const hotPoolLimit =
    Number.isFinite(rawHotPoolLimit) && rawHotPoolLimit > 0
      ? Math.round(rawHotPoolLimit)
      : undefined;
  const hotPoolUpdatedAt =
    typeof raw.hotPoolUpdatedAt === 'string' && raw.hotPoolUpdatedAt.trim()
      ? raw.hotPoolUpdatedAt.trim().slice(0, 64)
      : undefined;
  const rawPopularCount = Number(raw.hotPoolPopularCount);
  const hotPoolPopularCount =
    Number.isFinite(rawPopularCount) && rawPopularCount >= 0
      ? Math.round(rawPopularCount)
      : undefined;
  const rawRecentCount = Number(raw.hotPoolRecentCount);
  const hotPoolRecentCount =
    Number.isFinite(rawRecentCount) && rawRecentCount >= 0
      ? Math.round(rawRecentCount)
      : undefined;

  return {
    enabled: Boolean(raw.enabled),
    affiliateId: sanitizeShopeeAffiliateId(raw.affiliateId),
    redirHost: sanitizeShopeeRedirHost(raw.redirHost),
    subIdPrefix: sanitizeShopeeSubIdPrefix(raw.subIdPrefix, siteBaseUrl),
    rotationOrder: isValidOrder(raw.rotationOrder) ? raw.rotationOrder : defaults.rotationOrder,
    placement: isValidPlacement(raw.placement) ? raw.placement : defaults.placement,
    displayMode: isValidDisplayMode(raw.displayMode) ? raw.displayMode : defaults.displayMode,
    showTransparencyLabel: raw.showTransparencyLabel !== false,
    defaultTransparencyLabel:
      String(raw.defaultTransparencyLabel ?? '').trim().slice(0, 40) ||
      defaults.defaultTransparencyLabel,
    defaultCtaLabel:
      String(raw.defaultCtaLabel ?? '').trim().slice(0, 80) ||
      defaults.defaultCtaLabel,
    autoMarkEmptyTagAsFallbackGlobal: autoMarkEmpty,
    fallbackToAllWhenNoTagMatch: Boolean(raw.fallbackToAllWhenNoTagMatch),
    stripTrackingQueryParams: stripTracking,
    minPublicWords: sanitizeShopeeMinPublicWords(raw.minPublicWords),
    excludedSlugs: normalizeSlugList(raw.excludedSlugs, MAX_SHOPEE_EXCLUDED_SLUGS),
    excludedTags:
      raw.excludedTags !== undefined
        ? normalizeTagList(raw.excludedTags).slice(0, MAX_SHOPEE_EXCLUDED_TAGS)
        : defaults.excludedTags,
    items,
    ...(catalogTotal !== undefined ? { catalogTotal } : {}),
    ...(hotPoolLimit !== undefined ? { hotPoolLimit } : {}),
    ...(hotPoolUpdatedAt ? { hotPoolUpdatedAt } : {}),
    ...(hotPoolPopularCount !== undefined ? { hotPoolPopularCount } : {}),
    ...(hotPoolRecentCount !== undefined ? { hotPoolRecentCount } : {}),
  };
}

function parseCsvFields(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  out.push(current.trim());
  return out;
}

function splitBulkLineColumns(line: string): string[] {
  if (line.includes('|')) {
    return line.split('|').map((col) => col.trim());
  }
  if (line.includes('\t')) {
    return line.split('\t').map((col) => col.trim());
  }
  return parseCsvFields(line);
}

function parseOptionalFallbackFlag(rawVal: string): boolean | undefined {
  const v = String(rawVal || '').trim().toLowerCase();
  if (!v) return undefined;
  if (v === 'true' || v === '1' || v === 'ya' || v === 'yes' || v === 'fallback' || v === 'global') {
    return true;
  }
  if (v === 'false' || v === '0' || v === 'no' || v === 'tidak') {
    return false;
  }
  return undefined;
}

export interface BulkShopeeParseResult {
  items: ShopeeProductItem[];
  skipped: Array<{ line: number; reason: string; raw: string }>;
  warnings: Array<{ line: number; reason: string; url: string }>;
  autoWrappedCount: number;
}

export function parseShopeeBulkInput(
  rawText: string,
  options?: {
    stripTrackingQueryParams?: boolean;
    autoMarkEmptyTagAsFallbackGlobal?: boolean;
    defaultCtaLabel?: string;
    en?: boolean;
  }
): BulkShopeeParseResult {
  const stripTracking = options?.stripTrackingQueryParams !== false;
  const autoMarkFallback = options?.autoMarkEmptyTagAsFallbackGlobal !== false;
  const en = Boolean(options?.en);
  const defaultCta = options?.defaultCtaLabel?.trim().slice(0, 80) || '';
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');

  const items: ShopeeProductItem[] = [];
  const skipped: Array<{ line: number; reason: string; raw: string }> = [];
  const warnings: Array<{ line: number; reason: string; url: string }> = [];
  let autoWrappedCount = 0;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith('#') || rawLine.startsWith('//')) continue;

    const cols = splitBulkLineColumns(rawLine);
    const col0 = (cols[0] || '').replace(/^["']|["']$/g, '').trim();

    if (
      i <= 1 &&
      /^(?:url|url_shopee|link|origin_link|product_url|url produk|tautan)/i.test(col0) &&
      !/^https?:\/\//i.test(col0)
    ) {
      continue;
    }

    if (!col0) {
      skipped.push({
        line: i + 1,
        reason: en ? 'Column 1 (url_shopee) is empty' : 'Kolom 1 (url_shopee) kosong',
        raw: rawLine.slice(0, 120),
      });
      continue;
    }

    const analyzed = analyzeShopeeUrl(col0, stripTracking);
    if (!analyzed.valid || !analyzed.isShopeeDomain) {
      skipped.push({
        line: i + 1,
        reason: en
          ? 'Invalid domain (allowed: shopee.co.id, s.shopee.co.id, shope.ee)'
          : 'Domain tidak valid (wajib shopee.co.id, s.shopee.co.id, atau shope.ee)',
        raw: rawLine.slice(0, 120),
      });
      continue;
    }

    const title = (cols[1] || '').trim().slice(0, 140);
    if (!title) {
      skipped.push({
        line: i + 1,
        reason: en
          ? 'Column 2 (judul) is required'
          : 'Kolom 2 (judul produk) wajib diisi',
        raw: rawLine.slice(0, 120),
      });
      continue;
    }

    if (analyzed.kind === 'shortlink') {
      warnings.push({
        line: i + 1,
        reason: en
          ? 'Shortlink detected — kept directly without an_redir re-wrapping.'
          : 'Shortlink terdeteksi — dipakai langsung tanpa pembungkusan ulang an_redir.',
        url: analyzed.cleanUrl,
      });
    } else {
      autoWrappedCount += 1;
    }

    const storedUrl = analyzed.originUrl || analyzed.cleanUrl;
    const description = (cols[2] || '').trim().slice(0, 400);
    const rawImage = (cols[3] || '').trim();
    const imageUrl = normalizeSafeImageUrl(rawImage);
    if (rawImage && !imageUrl) {
      warnings.push({
        line: i + 1,
        reason: en
          ? 'Column 4 (url_gambar) invalid — fallback to imageless link callout.'
          : 'Kolom 4 (url_gambar) tidak valid — diabaikan agar tidak merusak <img>.',
        url: rawImage.slice(0, 80),
      });
    }
    const targetTags = normalizeTagList(cols[4] || '');
    const ctaLabel = (cols[5] || '').trim().slice(0, 80) || defaultCta;
    const badge = (cols[6] || '').trim().slice(0, 32);
    const explicitFallback = parseOptionalFallbackFlag(cols[7] || '');
    const isFallbackGlobal =
      explicitFallback !== undefined
        ? explicitFallback
        : autoMarkFallback && targetTags.length === 0;

    items.push({
      id: makeItemId(items.length + 1),
      enabled: true,
      productUrl: storedUrl,
      title,
      description,
      imageUrl,
      targetTags,
      ctaLabel,
      ...(badge ? { badge } : {}),
      isFallbackGlobal,
    });

    if (items.length >= MAX_SHOPEE_ITEMS) break;
  }

  return { items, skipped, warnings, autoWrappedCount };
}

export function exportShopeeItemsToPipeText(items: ShopeeProductItem[]): string {
  const cleanPipe = (val: string) =>
    String(val || '').replace(/\|/g, '/').replace(/\r?\n/g, ' ').trim();
  return items
    .map((item) => {
      const cols = [
        cleanPipe(item.productUrl),
        cleanPipe(item.title),
        cleanPipe(item.description),
        cleanPipe(item.imageUrl),
        item.targetTags.join(', '),
        cleanPipe(item.ctaLabel || ''),
        cleanPipe(item.badge || ''),
        item.isFallbackGlobal ? 'fallback' : '',
      ];
      while (cols.length > 5 && !cols[cols.length - 1]) {
        cols.pop();
      }
      return cols.join(' | ');
    })
    .join('\n');
}

/**
 * Mengekstrak teks Markdown publik saja (melewati blok :::locked dan :::widget)
 * serta menghitung jumlah kata bersih untuk gerbang kelayakan >= 300 kata.
 */
export function extractPublicArticleTextAndWordCount(contentMd: string): {
  normalizedBodyText: string;
  wordCount: number;
} {
  const segments = splitContentSegments(contentMd || '');
  const publicMd = segments
    .filter((seg) => seg.type === 'markdown')
    .map((seg) => seg.content)
    .join('\n');

  if (!publicMd.trim()) {
    return { normalizedBodyText: '', wordCount: 0 };
  }

  const plain = publicMd
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#>*_~|`]+/g, ' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = plain ? plain.split(' ').filter(Boolean) : [];
  return {
    normalizedBodyText: plain,
    wordCount: words.length,
  };
}

export interface ShopeeEligibilityResult {
  eligible: boolean;
  reason:
    | 'eligible'
    | 'disabled'
    | 'not-published'
    | 'no-active-items'
    | 'missing-affiliate-id'
    | 'excluded-slug'
    | 'excluded-tag'
    | 'article-override-hide'
    | 'below-min-words';
  publicWordCount: number;
}

export function isArticleEligibleForShopeeRotator(
  config: Pick<DevLogConfig, 'site' | 'comments'>,
  note: Pick<Note, 'slug' | 'status' | 'tags' | 'visibility' | 'contentMd'>,
  precomputedWordCount?: number,
  options?: { ignoreGlobalSwitches?: boolean }
): ShopeeEligibilityResult {
  const rotator = normalizeShopeeRotatorConfig(
    config.site.shopeeRotator,
    config.site.baseUrl
  );
  const wordCount =
    precomputedWordCount !== undefined
      ? precomputedWordCount
      : extractPublicArticleTextAndWordCount(note.contentMd).wordCount;

  if (!options?.ignoreGlobalSwitches) {
    if (!rotator.enabled) {
      return { eligible: false, reason: 'disabled', publicWordCount: wordCount };
    }
  }
  if (note.status !== 'published') {
    return {
      eligible: false,
      reason: 'not-published',
      publicWordCount: wordCount,
    };
  }

  if (!options?.ignoreGlobalSwitches) {
    const activeItems = rotator.items.filter((it) => it.enabled && Boolean(it.productUrl));
    if (activeItems.length === 0) {
      return {
        eligible: false,
        reason: 'no-active-items',
        publicWordCount: wordCount,
      };
    }

    const hasUsableItems =
      Boolean(rotator.affiliateId) ||
      activeItems.some((it) => {
        const analyzed = analyzeShopeeUrl(it.productUrl, rotator.stripTrackingQueryParams);
        return analyzed.valid && !analyzed.canWrapAnRedir;
      });
    if (!hasUsableItems) {
      return {
        eligible: false,
        reason: 'missing-affiliate-id',
        publicWordCount: wordCount,
      };
    }
  }

  const cleanSlug = String(note.slug || '').trim().toLowerCase();
  if (rotator.excludedSlugs.includes(cleanSlug)) {
    return {
      eligible: false,
      reason: 'excluded-slug',
      publicWordCount: wordCount,
    };
  }

  const vis = resolveArticleVisibility(config, note);
  if (vis.details.affiliate.source === 'article' && !vis.affiliate) {
    return {
      eligible: false,
      reason: 'article-override-hide',
      publicWordCount: wordCount,
    };
  }
  if (
    !vis.affiliate &&
    (!options?.ignoreGlobalSwitches || vis.details.affiliate.source !== 'global')
  ) {
    return {
      eligible: false,
      reason: 'excluded-tag',
      publicWordCount: wordCount,
    };
  }

  if (
    rotator.excludedTags.length > 0 &&
    !(vis.details.affiliate.source === 'article' && vis.affiliate)
  ) {
    const excludedSet = new Set(rotator.excludedTags.map((t) => normalizeMatchTag(t)));
    const noteTags = (note.tags || []).map((t) => normalizeMatchTag(t));
    if (noteTags.some((t) => excludedSet.has(t))) {
      return {
        eligible: false,
        reason: 'excluded-tag',
        publicWordCount: wordCount,
      };
    }
  }

  if (wordCount < rotator.minPublicWords) {
    return {
      eligible: false,
      reason: 'below-min-words',
      publicWordCount: wordCount,
    };
  }

  return { eligible: true, reason: 'eligible', publicWordCount: wordCount };
}

function hashSlug(slug: string): number {
  let hash = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    hash ^= slug.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalizeMatchTag(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ');
}

function extractMeaningfulTokens(title: string, ctaLabel: string): string[] {
  const combined = `${title || ''} ${ctaLabel || ''}`
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/[-_]+/g, ' ');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of combined.split(/\s+/)) {
    if (!token) continue;
    if (token.length < 3 && !/^(ai|pc|tv|hp|ac)$/.test(token)) continue;
    if (MATCH_STOPWORDS.has(token)) continue;
    if (/^\d+$/.test(token) || !/[a-z]/.test(token)) continue;
    if (seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

export interface ScoredShopeeCandidate {
  item: ShopeeProductItem;
  score: number;
  tagScore: number;
  bodyScore: number;
  matchedCount: number;
  exactMatchCount: number;
  fuzzyMatchCount: number;
  matchedKeywords: string[];
}

export interface ShopeeSelectionDiagnostics {
  selected: ShopeeProductItem | null;
  mode: 'matched-pool' | 'fallback-global' | 'fallback-all' | 'none';
  matchedPool: ScoredShopeeCandidate[];
  evaluatedItems: ScoredShopeeCandidate[];
  fallbackCount: number;
  topScore: number;
}

function hasArticleToken(wordSet: Set<string>, token: string): boolean {
  if (!token || wordSet.size === 0) return false;
  if (wordSet.has(token)) return true;
  if (token.length > 3 && token.endsWith('s') && wordSet.has(token.slice(0, -1))) return true;
  if (token.length > 2 && wordSet.has(`${token}s`)) return true;
  if (token.length > 5 && token.endsWith('nya') && wordSet.has(token.slice(0, -3))) return true;
  return false;
}

export function boundedLevenshtein(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;

  let s1 = a;
  let s2 = b;
  if (la < lb) {
    s1 = b;
    s2 = a;
  }
  const len1 = s1.length;
  const len2 = s2.length;
  const prev = new Array<number>(len2 + 1);
  const curr = new Array<number>(len2 + 1);
  for (let j = 0; j <= len2; j++) prev[j] = j;

  for (let i = 1; i <= len1; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ch1 = s1.charCodeAt(i - 1);
    for (let j = 1; j <= len2; j++) {
      const cost = ch1 === s2.charCodeAt(j - 1) ? 0 : 1;
      const del = prev[j] + 1;
      const ins = curr[j - 1] + 1;
      const sub = prev[j - 1] + cost;
      const val = del < ins ? (del < sub ? del : sub) : ins < sub ? ins : sub;
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= len2; j++) prev[j] = curr[j];
  }
  return prev[len2];
}

export function computeTokenFuzzySimilarity(
  token: string,
  bodyWord: string
): { matched: boolean; similarity: number } {
  const minLen = Math.min(token.length, bodyWord.length);
  const maxLen = Math.max(token.length, bodyWord.length);
  if (minLen < 5) {
    return { matched: false, similarity: 0 };
  }

  // 1. Kecocokan akar kata / imbuhan (contoh: ergonomi <-> ergonomis, kerja <-> pekerjaan)
  if (bodyWord.includes(token) || token.includes(bodyWord)) {
    const sim = Math.min(0.95, Math.max(0.82, minLen / maxLen + 0.18));
    return { matched: true, similarity: sim };
  }

  // 2. Kecocokan awalan bersama panjang (contoh: produktif <-> produktivitas, kalkulator <-> kalkulasi)
  let lcp = 0;
  while (lcp < minLen && token.charCodeAt(lcp) === bodyWord.charCodeAt(lcp)) {
    lcp += 1;
  }
  if (lcp >= 6 || (lcp >= 5 && lcp / maxLen >= 0.55)) {
    const sim = Math.min(0.92, 0.76 + (lcp / maxLen) * 0.16);
    return { matched: true, similarity: sim };
  }

  // 3. Kemiripan jarak edit Levenshtein terbatas (contoh: kamera <-> camera, mikrofon <-> microfon)
  const maxDist = maxLen >= 7 ? 2 : 1;
  const dist = boundedLevenshtein(token, bodyWord, maxDist);
  if (dist > maxDist) {
    return { matched: false, similarity: 0 };
  }
  // Pagar agar kata 5 huruf seperti mouse vs house atau kabel vs tabel tidak false positive
  if (dist === 1 && minLen === 5 && token.charCodeAt(0) !== bodyWord.charCodeAt(0)) {
    return { matched: false, similarity: 0 };
  }
  if (dist === 2 && minLen < 6) {
    return { matched: false, similarity: 0 };
  }
  const sim = 1 - dist / maxLen;
  if (sim >= 0.71) {
    return { matched: true, similarity: sim };
  }
  return { matched: false, similarity: 0 };
}

interface BodyTokenMatch {
  kind: 'exact' | 'fuzzy' | 'none';
  matchedWord: string;
  similarity: number;
}

function findBestBodyMatch(
  wordSet: Set<string>,
  uniqueFuzzyBodyWords: string[],
  token: string
): BodyTokenMatch {
  if (!token || wordSet.size === 0) {
    return { kind: 'none', matchedWord: '', similarity: 0 };
  }
  if (hasArticleToken(wordSet, token)) {
    return { kind: 'exact', matchedWord: token, similarity: 1 };
  }
  if (token.length < 5 || uniqueFuzzyBodyWords.length === 0) {
    return { kind: 'none', matchedWord: '', similarity: 0 };
  }
  let bestWord = '';
  let bestSim = 0;
  for (let i = 0; i < uniqueFuzzyBodyWords.length; i++) {
    const candidate = uniqueFuzzyBodyWords[i];
    const res = computeTokenFuzzySimilarity(token, candidate);
    if (res.matched && res.similarity > bestSim) {
      bestSim = res.similarity;
      bestWord = candidate;
      if (bestSim >= 0.94) break;
    }
  }
  if (bestWord) {
    return { kind: 'fuzzy', matchedWord: bestWord, similarity: bestSim };
  }
  return { kind: 'none', matchedWord: '', similarity: 0 };
}

export function evaluateShopeeCandidatesForNote(
  rotator: ShopeeRotatorConfig,
  note: Pick<Note, 'slug' | 'tags' | 'contentMd'> & { title?: string }
): {
  usableItems: ShopeeProductItem[];
  matchedPool: ScoredShopeeCandidate[];
  evaluatedItems: ScoredShopeeCandidate[];
  fallbackItems: ShopeeProductItem[];
} {
  const usableItems = rotator.items.filter((item) => {
    if (!item.enabled || !item.productUrl) return false;
    if (rotator.affiliateId) return true;
    const analyzed = analyzeShopeeUrl(item.productUrl, rotator.stripTrackingQueryParams);
    return analyzed.valid && !analyzed.canWrapAnRedir;
  });

  if (usableItems.length === 0) {
    return { usableItems: [], matchedPool: [], evaluatedItems: [], fallbackItems: [] };
  }

  // Normalisasi bodyText + judul artikel 1x pass (O(n)) sebelum loop seluruh item aktif
  const { normalizedBodyText } = extractPublicArticleTextAndWordCount(note.contentMd);
  const bodyWordSet = new Set(normalizedBodyText ? normalizedBodyText.split(' ') : []);
  if (note.title) {
    const titleWords = String(note.title)
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/[-_]+/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
    for (const tw of titleWords) {
      bodyWordSet.add(tw);
    }
  }
  const uniqueFuzzyBodyWords: string[] = [];
  for (const w of bodyWordSet) {
    if (w.length >= 5 && !MATCH_STOPWORDS.has(w) && /[a-z]/.test(w)) {
      uniqueFuzzyBodyWords.push(w);
    }
  }

  const articleTags = (note.tags || []).map((t) => normalizeMatchTag(t)).filter(Boolean);
  const articleTagSet = new Set(articleTags);

  const matchedPool: ScoredShopeeCandidate[] = [];
  const evaluatedItems: ScoredShopeeCandidate[] = [];
  const fallbackItems: ShopeeProductItem[] = [];

  for (const item of usableItems) {
    if (item.isFallbackGlobal) {
      fallbackItems.push(item);
    }

    const matchedSet = new Set<string>();
    let exactMatchCount = 0;
    let fuzzyMatchCount = 0;

    // 1. Skor Tag Target / Keywords (maks 55 poin) — cek tag artikel, exact body, dan Levenshtein body
    let tagScore = 0;
    const itemTags = item.targetTags.map((t) => normalizeMatchTag(t)).filter(Boolean);
    if (itemTags.length > 0) {
      let matchedWeight = 0;
      let exactTagCount = 0;
      let partialTagCount = 0;
      for (const iTag of itemTags) {
        let tagMatch = 0;
        if (articleTagSet.size > 0) {
          if (articleTagSet.has(iTag)) {
            tagMatch = 1;
            exactTagCount += 1;
            exactMatchCount += 1;
            matchedSet.add(`#${iTag}`);
          } else {
            const iWordsForTag = iTag.split(' ');
            const hasPartial = articleTags.some(
              (aTag) =>
                aTag.includes(iTag) ||
                iTag.includes(aTag) ||
                iWordsForTag.some((w) => w.length >= 3 && aTag.split(' ').includes(w))
            );
            if (hasPartial) {
              tagMatch = 0.65;
              partialTagCount += 1;
              matchedSet.add(`#${iTag}`);
            }
          }
        }

        let bodyMatch = 0;
        if (bodyWordSet.size > 0) {
          const iWords = iTag.split(' ').filter(Boolean);
          if (iWords.length === 1) {
            const res = findBestBodyMatch(bodyWordSet, uniqueFuzzyBodyWords, iWords[0]);
            if (res.kind === 'exact') {
              bodyMatch = 1;
              exactMatchCount += 1;
              matchedSet.add(iWords[0]);
            } else if (res.kind === 'fuzzy') {
              bodyMatch = Math.max(0.7, res.similarity * 0.9);
              fuzzyMatchCount += 1;
              matchedSet.add(
                `~${iWords[0]}≈${res.matchedWord} (${Math.round(res.similarity * 100)}%)`
              );
            }
          } else if (iWords.length > 1) {
            let wWeight = 0;
            for (const w of iWords) {
              const res = findBestBodyMatch(bodyWordSet, uniqueFuzzyBodyWords, w);
              if (res.kind === 'exact') {
                wWeight += 1;
                exactMatchCount += 1;
                matchedSet.add(w);
              } else if (res.kind === 'fuzzy') {
                wWeight += Math.max(0.7, res.similarity * 0.9);
                fuzzyMatchCount += 1;
                matchedSet.add(
                  `~${w}≈${res.matchedWord} (${Math.round(res.similarity * 100)}%)`
                );
              }
            }
            bodyMatch = wWeight / iWords.length;
          }
        }

        matchedWeight += Math.max(tagMatch, bodyMatch);
      }

      const effectiveTagDenom = Math.min(itemTags.length, 3);
      const bodyKeywordRatio = Math.min(1, matchedWeight / Math.max(1, effectiveTagDenom));
      const directTagPoints =
        exactTagCount >= 2 ? 55 : exactTagCount === 1 ? 45 : partialTagCount > 0 ? 32 : 0;
      tagScore = Math.min(
        55,
        Math.max(directTagPoints, bodyKeywordRatio * 55) + (exactTagCount > 0 ? 5 : 0)
      );
    }

    // 2. Skor Isi Body & Kata Inti Judul/CTA (maks 45 poin)
    // Prioritas 1: exact match kata inti judul Shopee -> lantai 67/80/92 (selalu di atas fuzzy murni).
    // Prioritas 2: jika tidak ada exact match, Levenshtein/imbuhan kuat -> lantai 65/74/84.
    let bodyScore = 0;
    const titleTokens = extractMeaningfulTokens(item.title, '');
    const titleTokenSet = new Set(titleTokens);
    const coreTokens = extractMeaningfulTokens(item.title, item.ctaLabel);
    let exactTitleHitCount = 0;
    let fuzzyTitleHitCount = 0;

    if (coreTokens.length > 0 && bodyWordSet.size > 0) {
      let hitWeight = 0;
      for (const tok of coreTokens) {
        const res = findBestBodyMatch(bodyWordSet, uniqueFuzzyBodyWords, tok);
        if (res.kind === 'exact') {
          hitWeight += 1;
          exactMatchCount += 1;
          matchedSet.add(tok);
          if (titleTokenSet.has(tok)) {
            exactTitleHitCount += 1;
          }
        } else if (res.kind === 'fuzzy') {
          hitWeight += Math.max(0.75, res.similarity * 0.9);
          fuzzyMatchCount += 1;
          matchedSet.add(
            `~${tok}≈${res.matchedWord} (${Math.round(res.similarity * 100)}%)`
          );
          if (titleTokenSet.has(tok)) {
            fuzzyTitleHitCount += 1;
          }
        }
      }
      const effectiveBodyDenom = Math.min(coreTokens.length, 3);
      bodyScore = Math.min(45, (hitWeight / Math.max(1, effectiveBodyDenom)) * 45);
      if (exactTitleHitCount >= 1) {
        bodyScore = Math.max(
          bodyScore,
          exactTitleHitCount >= 3 ? 45 : exactTitleHitCount === 2 ? 38 : 32
        );
      } else if (fuzzyTitleHitCount >= 1) {
        bodyScore = Math.max(
          bodyScore,
          fuzzyTitleHitCount >= 3 ? 40 : fuzzyTitleHitCount === 2 ? 34 : 29
        );
      }
    }

    let rawTotal = tagScore + bodyScore;
    if (exactTitleHitCount >= 1) {
      const floorScore = exactTitleHitCount >= 3 ? 92 : exactTitleHitCount === 2 ? 80 : 67;
      rawTotal = Math.max(rawTotal, floorScore);
    } else if (fuzzyTitleHitCount >= 1) {
      const fuzzyFloor =
        fuzzyTitleHitCount >= 3 ? 84 : fuzzyTitleHitCount === 2 ? 74 : SHOPEE_MATCH_THRESHOLD;
      rawTotal = Math.max(rawTotal, fuzzyFloor);
    }

    const totalScore = Math.min(100, Math.round(rawTotal * 10) / 10);
    const matchedKeywords = Array.from(matchedSet);
    const entry: ScoredShopeeCandidate = {
      item,
      score: totalScore,
      tagScore: Math.round(tagScore * 10) / 10,
      bodyScore: Math.round(bodyScore * 10) / 10,
      matchedCount: matchedKeywords.length,
      exactMatchCount,
      fuzzyMatchCount,
      matchedKeywords,
    };
    evaluatedItems.push(entry);
    if (totalScore >= SHOPEE_MATCH_THRESHOLD) {
      matchedPool.push(entry);
    }
  }

  const sortScored = (a: ScoredShopeeCandidate, b: ScoredShopeeCandidate) =>
    b.score - a.score ||
    b.exactMatchCount - a.exactMatchCount ||
    b.matchedCount - a.matchedCount;
  matchedPool.sort(sortScored);
  evaluatedItems.sort(sortScored);
  return { usableItems, matchedPool, evaluatedItems, fallbackItems };
}

function pickFromOrderedCandidates<T extends { id?: string }>(
  candidates: T[],
  slug: string,
  placement: 'mid' | 'bottom',
  rotationOrder: ShopeeRotatorOrder,
  advancePointer = true
): T | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  if (rotationOrder === 'random') {
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx] || candidates[0];
  }

  if (rotationOrder === 'sequential' && typeof window !== 'undefined') {
    try {
      const raw = window.sessionStorage.getItem(SHOPEE_ROTATOR_POINTER_KEY);
      const current = Number.parseInt(raw || '0', 10);
      const safeTurn = Number.isFinite(current) && current >= 0 ? current : 0;
      const chosen = candidates[safeTurn % candidates.length] || candidates[0];
      if (advancePointer) {
        window.sessionStorage.setItem(
          SHOPEE_ROTATOR_POINTER_KEY,
          String((safeTurn + 1) % 100000)
        );
      }
      return chosen;
    } catch {
      // fallback ke deterministik slug
    }
  }

  const salt = placement === 'mid' ? ':mid' : '';
  const index = hashSlug(`${slug}${salt}`) % candidates.length;
  return candidates[index] || candidates[0];
}

export function selectShopeeProductWithDiagnostics(
  rotator: ShopeeRotatorConfig,
  note: Pick<Note, 'slug' | 'tags' | 'contentMd'> & { title?: string },
  options?: {
    placement?: 'mid' | 'bottom';
    excludeItemId?: string;
    advancePointer?: boolean;
  }
): ShopeeSelectionDiagnostics {
  const placement = options?.placement || 'bottom';
  const { usableItems, matchedPool, evaluatedItems, fallbackItems } =
    evaluateShopeeCandidatesForNote(rotator, note);

  if (matchedPool.length > 0) {
    const topScore = matchedPool[0].score;
    // Ambil kandidat skor tertinggi atau selisih dekat (<= 8 poin) di atas ambang 65
    let topCandidates = matchedPool
      .filter((entry) => topScore - entry.score <= 8)
      .map((entry) => entry.item);

    if (options?.excludeItemId && topCandidates.length > 1) {
      topCandidates = topCandidates.filter((it) => it.id !== options.excludeItemId);
    } else if (options?.excludeItemId && matchedPool.length > 1) {
      topCandidates = matchedPool
        .map((e) => e.item)
        .filter((it) => it.id !== options.excludeItemId);
    }

    const picked = pickFromOrderedCandidates(
      topCandidates,
      note.slug,
      placement,
      rotator.rotationOrder,
      options?.advancePointer !== false
    );

    return {
      selected: picked,
      mode: picked ? 'matched-pool' : 'none',
      matchedPool,
      evaluatedItems,
      fallbackCount: fallbackItems.length,
      topScore,
    };
  }

  // Tidak ada item >= 65 poin -> Fallback langsung ke item aktif dengan is_fallback_global = true
  let fbPool = fallbackItems;
  if (options?.excludeItemId && fbPool.length > 1) {
    fbPool = fbPool.filter((it) => it.id !== options.excludeItemId);
  }

  if (fbPool.length > 0) {
    const pickedFallback = pickFromOrderedCandidates(
      fbPool,
      note.slug,
      placement,
      rotator.rotationOrder,
      options?.advancePointer !== false
    );

    return {
      selected: pickedFallback,
      mode: pickedFallback ? 'fallback-global' : 'none',
      matchedPool: [],
      evaluatedItems,
      fallbackCount: fallbackItems.length,
      topScore: evaluatedItems[0]?.score || 0,
    };
  }

  // Opsi tambahan: izinkan semua artikel lolos threshold (>= minPublicWords) memasang widget dari seluruh produk aktif
  if (rotator.fallbackToAllWhenNoTagMatch && usableItems.length > 0) {
    let allPool = usableItems;
    if (options?.excludeItemId && allPool.length > 1) {
      allPool = allPool.filter((it) => it.id !== options.excludeItemId);
    }
    const pickedAny = pickFromOrderedCandidates(
      allPool,
      note.slug,
      placement,
      rotator.rotationOrder,
      options?.advancePointer !== false
    );
    return {
      selected: pickedAny,
      mode: pickedAny ? 'fallback-all' : 'none',
      matchedPool: [],
      evaluatedItems,
      fallbackCount: allPool.length,
      topScore: evaluatedItems[0]?.score || 0,
    };
  }

  return {
    selected: null,
    mode: 'none',
    matchedPool: [],
    evaluatedItems,
    fallbackCount: 0,
    topScore: evaluatedItems[0]?.score || 0,
  };
}

export function selectShopeeProductForPlacement(
  rotator: ShopeeRotatorConfig,
  note: Pick<Note, 'slug' | 'tags' | 'contentMd'> & { title?: string },
  options?: {
    placement?: 'mid' | 'bottom';
    excludeItemId?: string;
    advancePointer?: boolean;
  }
): ShopeeProductItem | null {
  return selectShopeeProductWithDiagnostics(rotator, note, options).selected;
}

/**
 * Mencari item produk aktif untuk blok manual (baik sintaks ringkas `___sh #1___`
 * maupun `:::sh{id="..."}:::`).
 * Mendukung:
 * - Nomor urut berbasis 1 di daftar Menu 9 (`#1`, `1`, `#2`, dst.)
 * - ID produk persis (`shp-...` atau `#shp-...`)
 * - Kata kunci sebagian dari judul atau tag target produk (`#claude`, `#mouse`, dst.)
 */
export function resolveShopeeManualBlockItem(
  rotator: ShopeeRotatorConfig,
  blockId?: string
): ShopeeProductItem | null {
  const raw = String(blockId || '').trim();
  if (!raw || raw.toLowerCase() === 'auto') return null;

  const cleaned = raw.replace(/^#+/, '').trim();
  if (!cleaned || cleaned.toLowerCase() === 'auto') return null;

  const isUsable = (item: ShopeeProductItem | undefined): item is ShopeeProductItem =>
    Boolean(item && item.enabled && item.productUrl);

  // 1. Cek nomor urut berbasis 1 (#1, 1, #2, #150, ...): utamakan catalogIndex D1 bila tersedia
  if (/^\d+$/.test(cleaned)) {
    const targetNum = Number.parseInt(cleaned, 10);
    const byCatalogIndex = rotator.items.find(
      (it) => it.catalogIndex === targetNum && isUsable(it)
    );
    if (byCatalogIndex) return byCatalogIndex;

    const idx = targetNum - 1;
    if (idx >= 0 && idx < rotator.items.length) {
      const candidate = rotator.items[idx];
      if (isUsable(candidate) && (!candidate.catalogIndex || candidate.catalogIndex === targetNum)) {
        return candidate;
      }
    }
    return null;
  }

  // 2. Cek kecocokan ID persis
  const exact = rotator.items.find((it) => it.id === cleaned && isUsable(it));
  if (exact) return exact;

  // 3. Fallback ramah manusia: cocokkan kata kunci ke judul atau tag target (#claude, #laptop, dst.)
  const needle = cleaned.toLowerCase();
  if (needle.length >= 2) {
    const byKeyword = rotator.items.find(
      (it) =>
        isUsable(it) &&
        (it.title.toLowerCase().includes(needle) ||
          it.targetTags.some((tag) => tag.toLowerCase().includes(needle)))
    );
    if (byKeyword) return byKeyword;
  }

  return null;
}

export function collectManualShopeeBlockRefs(contentMd: string): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  const segments = splitContentSegments(contentMd || '');
  for (const seg of segments) {
    if (seg.type !== 'shopee' || !seg.shopeeBlock?.id) continue;
    const ref = String(seg.shopeeBlock.id).trim();
    if (!ref || ref.toLowerCase() === 'auto' || seen.has(ref)) continue;
    seen.add(ref);
    refs.push(ref);
  }
  return refs;
}
