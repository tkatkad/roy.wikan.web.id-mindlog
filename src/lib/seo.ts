import type { DevLogConfig, Note } from '../types/note';
import { computeFrontpageCoverSignature } from './frontpageCoverManager';
import { getOgLocale, getShortLangCode, isEnglishLang, normalizeSiteLanguage } from './i18n';
import { extractNoteThumbnail, extractPublicTocItemsFromNote } from './markdown';
import { buildArticleSocialCopy, buildFrontpageSocialCopy } from './socialSeoCopy';

function setMetaTag(selector: string, attrName: 'name' | 'property', attrValue: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(selector);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMetaTag(selector: string) {
  document.querySelectorAll(selector).forEach((el) => el.remove());
}

export function inferImageMimeType(url: string): string {
  const clean = url.split(/[?#]/)[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export function inferSquareDimensionFromUrl(url: string | null | undefined, fallbackIfFrontpage = false): number | null {
  const clean = (url || '').trim();
  if (!clean) return null;
  const heroMatch = clean.match(/(?:frontpage-hero|hero-cover)-(\d{3,4})-/);
  if (heroMatch?.[1]) {
    const dim = Number(heroMatch[1]);
    if (dim === 540 || dim === 720 || dim === 1080) return dim;
  }
  return fallbackIfFrontpage ? 1080 : null;
}

export function resolveAbsoluteImageUrl(
  rawUrl: string | null | undefined,
  baseUrl: string,
  d1WorkerUrl?: string
): string | null {
  const clean = rawUrl?.trim();
  if (!clean || clean.startsWith('data:')) return null;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('/api/images/') && d1WorkerUrl?.trim()) {
    return `${d1WorkerUrl.trim().replace(/\/+$/, '')}${clean}`;
  }
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (clean.startsWith('/')) return `${cleanBase}${clean}`;
  return `${cleanBase}/${clean.replace(/^\/+/, '')}`;
}

function setLinkTag(rel: string, href: string) {
  let el = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', rel);
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function syncHreflangTags(shortLang: 'id' | 'en', canonicalUrl: string, enabled: boolean) {
  const existing = document.querySelectorAll<HTMLLinkElement>('link[data-mindlog-hreflang="1"]');
  existing.forEach((el) => el.remove());

  if (!enabled) return;

  const entries: Array<{ hreflang: string; href: string }> = [
    { hreflang: shortLang, href: canonicalUrl },
    { hreflang: 'x-default', href: canonicalUrl },
  ];

  for (const item of entries) {
    const link = document.createElement('link');
    link.rel = 'alternate';
    link.hreflang = item.hreflang;
    link.href = item.href;
    link.setAttribute('data-mindlog-hreflang', '1');
    document.head.appendChild(link);
  }
}

export type SeoViewType =
  | 'home'
  | 'note'
  | 'admin'
  | 'guide'
  | 'seo'
  | 'tags'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'disclaimer'
  | 'contact';

const KNOWN_TOP_ROUTES = new Set<string>([
  'guide',
  'seo',
  'tags',
  'about',
  'privacy',
  'terms',
  'disclaimer',
  'contact',
  'admin',
  'note',
]);

export function resolveSitePathPrefix(baseUrl?: string): string {
  if (baseUrl) {
    try {
      const originFallback = typeof window !== 'undefined' ? window.location.origin : 'https://example.com';
      const parsed = new URL(baseUrl, originFallback);
      const p = parsed.pathname.replace(/\/+$/, '');
      if (p && p !== '/') return p;
    } catch {
      // ignore
    }
  }
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('github.io')) {
    const firstSeg = window.location.pathname.split('/').filter(Boolean)[0];
    if (firstSeg && !KNOWN_TOP_ROUTES.has(firstSeg)) {
      return `/${firstSeg}`;
    }
  }
  return '';
}

export function buildNotePublicUrl(baseUrl: string, slug: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanSlug = encodeURIComponent(slug.trim().replace(/^\/+/, ''));
  return `${cleanBase}/note/${cleanSlug}`;
}

export function buildPagePublicUrl(baseUrl: string, view: Exclude<SeoViewType, 'note'>): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  if (view === 'home') return `${cleanBase}/`;
  return `${cleanBase}/${view}`;
}

export function buildNoteHref(slug: string, baseUrl?: string): string {
  const prefix = resolveSitePathPrefix(baseUrl);
  const cleanSlug = encodeURIComponent(slug.trim().replace(/^\/+/, ''));
  return `${prefix}/note/${cleanSlug}`;
}

export function buildPageHref(view: Exclude<SeoViewType, 'note'>, baseUrl?: string): string {
  const prefix = resolveSitePathPrefix(baseUrl);
  if (view === 'home') return `${prefix}/`;
  return `${prefix}/${view}`;
}

export function isPlainSpaClick(e: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/**
 * Memperbarui <html lang>, hreflang, <title>, meta description, meta robots,
 * OpenGraph (termasuk og:locale), Canonical, dan menyuntikkan <script type="application/ld+json">.
 * Menjamin blok :::locked::: TIDAK PERNAH bocor ke metadata publik.
 */
export function applyAutoSeo(
  config: DevLogConfig,
  options: { note?: Note | null; view?: SeoViewType; notes?: Note[] }
): Record<string, unknown> {
  const baseUrl = (config.site.baseUrl || window.location.origin).replace(/\/+$/, '');
  const siteTitle = config.site.title || 'Mind Log';
  const siteDesc = config.site.description;
  const resolvedLang = normalizeSiteLanguage(config.site.language);
  const shortLang = getShortLangCode(resolvedLang);
  const ogLocale = getOgLocale(resolvedLang);
  const en = isEnglishLang(resolvedLang);

  document.documentElement.lang = shortLang;

  const isAdmin = options.view === 'admin';
  const note = options.note;
  const publishedNotes = (options.notes || []).filter((n) => n.status === 'published');
  const d1WorkerUrl = config.storageMode === 'd1' ? config.d1.workerUrl : '';
  const frontpageCopy = buildFrontpageSocialCopy(config.site, publishedNotes);
  const articleCopy = note ? buildArticleSocialCopy(note, config.site) : null;
  const liveSignature = computeFrontpageCoverSignature(config.site, publishedNotes);
  const useCachedFrontpageCopy =
    publishedNotes.length === 0 || config.site.frontpageOgSignature === liveSignature;

  let pageTitle =
    (useCachedFrontpageCopy ? config.site.frontpageSeoTitle?.trim() : '') || frontpageCopy.metaTitle;
  let ogTitle =
    (useCachedFrontpageCopy ? config.site.frontpageOgTitle?.trim() : '') || frontpageCopy.ogTitle;
  let description =
    (useCachedFrontpageCopy ? config.site.frontpageSeoDescription?.trim() : '') ||
    frontpageCopy.metaDescription;
  let ogDescription =
    (useCachedFrontpageCopy ? config.site.frontpageSocialHook?.trim() : '') ||
    frontpageCopy.socialHook;
  let canonicalUrl = buildPagePublicUrl(baseUrl, 'home');
  let robotsContent = 'index, follow';
  let ogType = 'website';
  let schemaType: 'Blog' | 'TechArticle' | 'AboutPage' | 'ContactPage' | 'CollectionPage' | 'WebPage' = 'Blog';
  let currentBreadcrumbName = en ? 'Home' : 'Beranda';

  if (isAdmin) {
    pageTitle = `Editor Room | ${siteTitle}`;
    ogTitle = pageTitle;
    ogDescription = siteDesc;
    robotsContent = 'noindex, nofollow';
    canonicalUrl = buildPagePublicUrl(baseUrl, 'admin');
    schemaType = 'WebPage';
    currentBreadcrumbName = 'Editor Room';
  } else if (options.view === 'guide') {
    pageTitle = en
      ? `Deployment Guide & Architecture | ${siteTitle}`
      : `Panduan Instalasi & Arsitektur | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Step-by-step guide to deploy ${siteTitle} to GitHub Pages, Cloudflare Pages, and Cloudflare D1.`
      : `Panduan lengkap deploy ${siteTitle} ke GitHub Pages, Cloudflare Pages, dan Cloudflare D1.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'guide');
    schemaType = 'WebPage';
    currentBreadcrumbName = en ? 'Deploy Guide' : 'Panduan Deploy';
  } else if (options.view === 'seo') {
    pageTitle = en
      ? `Sitemap & JSON-LD Inspector | ${siteTitle}`
      : `Generator Sitemap & SEO Inspector | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Inspect live JSON-LD TechArticle schema, hreflang tags, and sitemap.xml output for ${siteTitle}.`
      : `Inspeksi JSON-LD TechArticle, tag hreflang, dan generator sitemap.xml otomatis untuk Googlebot di ${siteTitle}.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'seo');
    schemaType = 'WebPage';
    currentBreadcrumbName = 'Sitemap & JSON-LD';
  } else if (options.view === 'tags') {
    pageTitle = en ? `Tag Archive | ${siteTitle}` : `Arsip Tag | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Browse all ${siteTitle} technical notes organized by topic and tags.`
      : `Jelajahi seluruh catatan ${siteTitle} yang dikelompokkan berdasarkan topik dan tag.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'tags');
    schemaType = 'CollectionPage';
    currentBreadcrumbName = en ? 'Tag Archive' : 'Arsip Tag';
  } else if (options.view === 'about') {
    pageTitle = en ? `About Us | ${siteTitle}` : `Tentang Kami | ${siteTitle}`;
    ogTitle = pageTitle;
    description = config.adsense.aboutBio.slice(0, 158);
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'about');
    schemaType = 'AboutPage';
    currentBreadcrumbName = en ? 'About' : 'Tentang';
  } else if (options.view === 'privacy') {
    pageTitle = en ? `Privacy Policy | ${siteTitle}` : `Kebijakan Privasi | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Privacy Policy, cookie usage, local browser storage, and Google AdSense transparency on ${siteTitle}.`
      : `Kebijakan Privasi, penggunaan cookie, penyimpanan lokal, dan transparansi periklanan Google AdSense di ${siteTitle}.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'privacy');
    schemaType = 'WebPage';
    currentBreadcrumbName = en ? 'Privacy Policy' : 'Kebijakan Privasi';
  } else if (options.view === 'terms') {
    pageTitle = en ? `Terms & Conditions | ${siteTitle}` : `Syarat & Ketentuan | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Terms and conditions governing content, code snippets, and use of ${siteTitle}.`
      : `Syarat dan ketentuan penggunaan konten, cuplikan kode, serta layanan situs ${siteTitle}.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'terms');
    schemaType = 'WebPage';
    currentBreadcrumbName = en ? 'Terms & Conditions' : 'Syarat & Ketentuan';
  } else if (options.view === 'disclaimer') {
    pageTitle = `Disclaimer | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Technical information disclaimer, code usage responsibility, and external link transparency on ${siteTitle}.`
      : `Penyangkalan informasi teknis, tanggung jawab penggunaan kode, dan transparansi tautan pada ${siteTitle}.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'disclaimer');
    schemaType = 'WebPage';
    currentBreadcrumbName = 'Disclaimer';
  } else if (options.view === 'contact') {
    pageTitle = en ? `Contact Us | ${siteTitle}` : `Hubungi Kami | ${siteTitle}`;
    ogTitle = pageTitle;
    description = en
      ? `Official contact channels, publisher details, and correspondence information for ${siteTitle}.`
      : `Informasi kontak resmi, lokasi, dan saluran korespondensi pengelola ${siteTitle}.`;
    ogDescription = description;
    canonicalUrl = buildPagePublicUrl(baseUrl, 'contact');
    schemaType = 'ContactPage';
    currentBreadcrumbName = en ? 'Contact' : 'Kontak';
  } else if (note && articleCopy) {
    pageTitle = articleCopy.metaTitle;
    ogTitle = articleCopy.ogTitle;
    description = articleCopy.metaDescription;
    ogDescription = articleCopy.socialHook;
    canonicalUrl = buildNotePublicUrl(baseUrl, note.slug);
    ogType = 'article';
    robotsContent = note.status === 'published' ? 'index, follow' : 'noindex, nofollow';
    schemaType = 'TechArticle';
    currentBreadcrumbName = note.title;
  }

  const latestUpdatedIso =
    note?.updatedAt || publishedNotes[0]?.updatedAt || new Date().toISOString();
  const activeAuthor = note?.author || config.site.author || 'Developer Owner';

  document.title = pageTitle;
  setMetaTag('meta[name="description"]', 'name', 'description', description);
  setMetaTag('meta[name="author"]', 'name', 'author', activeAuthor);
  setMetaTag('meta[name="robots"]', 'name', 'robots', robotsContent);
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', ogType);
  setMetaTag('meta[property="og:locale"]', 'property', 'og:locale', ogLocale);
  setMetaTag('meta[property="og:site_name"]', 'property', 'og:site_name', siteTitle);
  setMetaTag('meta[property="og:updated_time"]', 'property', 'og:updated_time', latestUpdatedIso);
  setMetaTag('meta[property="og:title"]', 'property', 'og:title', ogTitle);
  setMetaTag('meta[property="og:description"]', 'property', 'og:description', ogDescription);
  setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonicalUrl);
  setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMetaTag('meta[name="twitter:url"]', 'name', 'twitter:url', canonicalUrl);
  setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', ogTitle);
  setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', ogDescription);

  removeMetaTag('meta[data-mindlog-article-meta="1"]');
  if (note && ogType === 'article') {
    const appendArticleMeta = (prop: string, val: string) => {
      const m = document.createElement('meta');
      m.setAttribute('property', prop);
      m.setAttribute('content', val);
      m.setAttribute('data-mindlog-article-meta', '1');
      document.head.appendChild(m);
    };
    appendArticleMeta('article:published_time', note.createdAt || latestUpdatedIso);
    appendArticleMeta('article:modified_time', note.updatedAt || latestUpdatedIso);
    appendArticleMeta('article:author', activeAuthor);
    for (const tag of (note.tags || []).slice(0, 4)) {
      if (tag.trim()) appendArticleMeta('article:tag', tag.trim());
    }
  }

  const firstPublishedThumb =
    publishedNotes.map((n) => extractNoteThumbnail(n)).find((u) => u && !u.startsWith('data:')) ||
    null;

  const frontpageResolvedImage = resolveAbsoluteImageUrl(
    config.site.frontpageOgImage || config.site.heroBgImageUrl || firstPublishedThumb,
    baseUrl,
    d1WorkerUrl
  );

  const activeOgImage = isAdmin
    ? null
    : note
    ? resolveAbsoluteImageUrl(extractNoteThumbnail(note), baseUrl, d1WorkerUrl) ||
      frontpageResolvedImage
    : frontpageResolvedImage;

  if (activeOgImage) {
    const imgAlt = note?.title || ogTitle || pageTitle;
    const isUsingFrontpageCover =
      activeOgImage === frontpageResolvedImage && Boolean(config.site.frontpageOgImage);
    const squareDim = inferSquareDimensionFromUrl(activeOgImage, isUsingFrontpageCover);

    setMetaTag('meta[property="og:image"]', 'property', 'og:image', activeOgImage);
    if (activeOgImage.startsWith('https://')) {
      setMetaTag('meta[property="og:image:secure_url"]', 'property', 'og:image:secure_url', activeOgImage);
    } else {
      removeMetaTag('meta[property="og:image:secure_url"]');
    }
    setMetaTag(
      'meta[property="og:image:type"]',
      'property',
      'og:image:type',
      inferImageMimeType(activeOgImage)
    );
    setMetaTag('meta[property="og:image:alt"]', 'property', 'og:image:alt', imgAlt);
    setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', activeOgImage);
    setMetaTag('meta[name="twitter:image:alt"]', 'name', 'twitter:image:alt', imgAlt);

    if (squareDim) {
      setMetaTag('meta[property="og:image:width"]', 'property', 'og:image:width', String(squareDim));
      setMetaTag('meta[property="og:image:height"]', 'property', 'og:image:height', String(squareDim));
    } else {
      removeMetaTag('meta[property="og:image:width"]');
      removeMetaTag('meta[property="og:image:height"]');
    }
  } else {
    removeMetaTag('meta[property="og:image"]');
    removeMetaTag('meta[property="og:image:secure_url"]');
    removeMetaTag('meta[property="og:image:type"]');
    removeMetaTag('meta[property="og:image:alt"]');
    removeMetaTag('meta[property="og:image:width"]');
    removeMetaTag('meta[property="og:image:height"]');
    removeMetaTag('meta[name="twitter:image"]');
    removeMetaTag('meta[name="twitter:image:alt"]');
  }

  setLinkTag('canonical', canonicalUrl);
  syncHreflangTags(shortLang, canonicalUrl, robotsContent === 'index, follow');

  const homeUrl = buildPagePublicUrl(baseUrl, 'home');
  const siteAuthor = config.site.author || 'Developer Owner';
  const publisherObj = {
    '@type': 'Organization',
    name: siteTitle,
    url: homeUrl,
  };

  const toPostSchema = (item: Note) => {
    const postUrl = buildNotePublicUrl(baseUrl, item.slug);
    const thumb = resolveAbsoluteImageUrl(extractNoteThumbnail(item), baseUrl, d1WorkerUrl);
    const itemCopy = buildArticleSocialCopy(item, config.site);
    return {
      '@type': 'BlogPosting',
      headline: item.title,
      description: itemCopy.metaDescription,
      url: postUrl,
      mainEntityOfPage: postUrl,
      datePublished: item.createdAt,
      dateModified: item.updatedAt,
      inLanguage: resolvedLang,
      author: {
        '@type': 'Person',
        name: item.author || siteAuthor,
      },
      publisher: publisherObj,
      keywords: item.tags.join(', '),
      ...(thumb ? { image: thumb } : {}),
      isAccessibleForFree: true,
    };
  };

  const frontpageNavPages: Array<{ view: Exclude<SeoViewType, 'note' | 'home' | 'admin'>; name: string }> = [
    { view: 'tags', name: en ? 'Tag Archive' : 'Arsip Tag' },
    { view: 'about', name: en ? 'About Us' : 'Tentang Kami' },
    { view: 'privacy', name: en ? 'Privacy Policy' : 'Kebijakan Privasi' },
    { view: 'terms', name: en ? 'Terms & Conditions' : 'Syarat & Ketentuan' },
    { view: 'disclaimer', name: 'Disclaimer' },
    { view: 'contact', name: en ? 'Contact' : 'Kontak' },
    { view: 'guide', name: en ? 'Deploy Guide' : 'Panduan Deploy' },
    { view: 'seo', name: 'Sitemap & JSON-LD' },
  ];

  let jsonLd: Record<string, unknown>;

  if (note) {
    const thumb = resolveAbsoluteImageUrl(extractNoteThumbnail(note), baseUrl, d1WorkerUrl);
    const tocItems = extractPublicTocItemsFromNote(note.contentMd);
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

    const graphNodes: Record<string, unknown>[] = [
      {
        '@type': 'TechArticle',
        '@id': `${canonicalUrl}#article`,
        headline: note.title,
        description,
        url: canonicalUrl,
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl,
          ...(webPageParts.length > 0 ? { hasPart: webPageParts } : {}),
        },
        datePublished: note.createdAt,
        dateModified: note.updatedAt,
        inLanguage: resolvedLang,
        author: {
          '@type': 'Person',
          name: note.author || siteAuthor,
        },
        publisher: publisherObj,
        keywords: note.tags.join(', '),
        ...(articleSections.length > 0 ? { articleSection: articleSections } : {}),
        ...(thumb ? { image: thumb } : {}),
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
            name: note.title,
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

    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': graphNodes,
    };
  } else if (options.view === 'home' || !options.view) {
    const allFrontpageItems = [
      ...publishedNotes.map((n) => ({
        name: n.title,
        url: buildNotePublicUrl(baseUrl, n.slug),
      })),
      ...frontpageNavPages.map((p) => ({
        name: p.name,
        url: buildPagePublicUrl(baseUrl, p.view),
      })),
    ];

    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebSite',
          '@id': `${homeUrl}#website`,
          name: siteTitle,
          description: siteDesc,
          url: homeUrl,
          inLanguage: resolvedLang,
          potentialAction: {
            '@type': 'SearchAction',
            target: `${homeUrl}?q={search_term_string}`,
            'query-input': 'required name=search_term_string',
          },
        },
        {
          '@type': 'Blog',
          '@id': `${homeUrl}#blog`,
          name: pageTitle,
          description,
          url: homeUrl,
          inLanguage: resolvedLang,
          ...(frontpageResolvedImage ? { image: frontpageResolvedImage } : {}),
          author: {
            '@type': 'Person',
            name: siteAuthor,
          },
          publisher: publisherObj,
          blogPost: publishedNotes.map(toPostSchema),
        },
        {
          '@type': 'ItemList',
          '@id': `${homeUrl}#frontpage-urls`,
          name: en ? 'Frontpage Crawl Index' : 'Daftar URL Publik Beranda',
          numberOfItems: allFrontpageItems.length,
          itemListElement: allFrontpageItems.map((entry, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: entry.name,
            url: entry.url,
          })),
        },
      ],
    };
  } else {
    const pageEntity: Record<string, unknown> = {
      '@type': schemaType,
      '@id': `${canonicalUrl}#webpage`,
      name: pageTitle,
      description,
      url: canonicalUrl,
      inLanguage: resolvedLang,
      author: {
        '@type': 'Person',
        name: siteAuthor,
      },
      publisher: publisherObj,
    };

    if (options.view === 'tags' && publishedNotes.length > 0) {
      pageEntity.mainEntity = {
        '@type': 'ItemList',
        numberOfItems: publishedNotes.length,
        itemListElement: publishedNotes.map((n, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: n.title,
          url: buildNotePublicUrl(baseUrl, n.slug),
        })),
      };
    }

    jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        pageEntity,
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
              name: currentBreadcrumbName,
              item: canonicalUrl,
            },
          ],
        },
      ],
    };
  }

  let ldScript = document.getElementById('devlog-jsonld') as HTMLScriptElement | null;
  if (!ldScript) {
    ldScript = document.createElement('script');
    ldScript.id = 'devlog-jsonld';
    ldScript.type = 'application/ld+json';
    document.head.appendChild(ldScript);
  }
  ldScript.textContent = JSON.stringify(jsonLd, null, 2);

  return jsonLd;
}

export function generateSitemapXml(notes: Note[], baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const published = notes.filter((n) => n.status === 'published');
  const today = new Date().toISOString().split('T')[0];

  const staticPages = [
    { loc: `${cleanBase}/`, changefreq: 'daily', priority: '1.0' },
    { loc: `${cleanBase}/tags`, changefreq: 'weekly', priority: '0.7' },
    { loc: `${cleanBase}/about`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${cleanBase}/privacy`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${cleanBase}/terms`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${cleanBase}/disclaimer`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${cleanBase}/contact`, changefreq: 'monthly', priority: '0.6' },
    { loc: `${cleanBase}/guide`, changefreq: 'monthly', priority: '0.5' },
    { loc: `${cleanBase}/seo`, changefreq: 'weekly', priority: '0.5' },
  ];

  const urls = [
    ...staticPages.map(
      (p) =>
        `  <url>\n    <loc>${escapeXml(p.loc)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>${p.changefreq}</changefreq>\n    <priority>${p.priority}</priority>\n  </url>`
    ),
    ...published.map((n) => {
      const lastmod = (n.updatedAt || today).split('T')[0];
      const loc = buildNotePublicUrl(cleanBase, n.slug);
      return `  <url>\n    <loc>${escapeXml(loc)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`;
    }),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function generateRobotsTxt(baseUrl: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: ${cleanBase}/sitemap.xml\n`;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
