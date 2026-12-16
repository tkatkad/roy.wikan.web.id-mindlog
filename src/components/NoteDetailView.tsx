import { ArrowLeft, ArrowRight, Check, Lock, Share2, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  isManualAdsGloballyReady,
  normalizeManualAdsConfig,
  resolveHeroArticleAd,
} from '../lib/adsense';
import { isEnglishLang, normalizeSiteLanguage } from '../lib/i18n';
import {
  extractPublicExcerpt,
  extractPublicImages,
  injectTocAnchorsAndCollect,
  pickBestFeaturedImage,
  renderSafeMarkdownHtml,
  sanitizeBodyHeadingsH1,
  splitContentSegments,
  splitHtmlForMidArticleInsertions,
  type ArticleTocItem,
  type MeasuredImageCandidate,
  type MidArticleChunk,
} from '../lib/markdown';
import { pickRelatedNotes } from '../lib/relatedNotes';
import { getArticleTypographyVars } from '../lib/readingTypography';
import { resolveArticleVisibility } from '../lib/articleVisibility';
import {
  buildNoteHref,
  buildNotePublicUrl,
  buildPageHref,
  buildTagHref,
  isPlainSpaClick,
} from '../lib/seo';
import { buildArticleSocialCopy } from '../lib/socialSeoCopy';
import {
  collectManualShopeeBlockRefs,
  isArticleEligibleForShopeeRotator,
  normalizeShopeeRotatorConfig,
  resolveShopeeManualBlockItem,
  selectShopeeProductForPlacement,
  selectShopeeProductWithDiagnostics,
} from '../lib/shopeeAffiliate';
import { StorageAdapter } from '../lib/storage/adapter';
import type { DevLogConfig, Note, ShopeeProductItem, SiteLanguage } from '../types/note';
import { AdSenseSlot } from './AdSenseSlot';
import { ArticleCommentsSection } from './ArticleCommentsSection';
import { ArticleTocCard } from './ArticleTocCard';
import { HeroArticleAdBox } from './HeroArticleAdBox';
import { ImageLightbox, type LightboxImageItem } from './ImageLightbox';
import { InlineRelatedNotesBox } from './InlineRelatedNotesBox';
import { InteractiveWidgetCard } from './InteractiveWidgetCard';
import { LockedBlockCard } from './LockedBlockCard';
import { ShareBar } from './ShareBar';
import { ShopeeAffiliateCard } from './ShopeeAffiliateCard';

interface NoteDetailViewProps {
  config: DevLogConfig;
  note: Note;
  allPublishedNotes: Note[];
  isAuthenticated: boolean;
  isDark?: boolean;
  onBack: () => void;
  onOpenNote: (slug: string) => void;
  onSelectTag: (tag: string) => void;
}

function formatDateLong(iso: string, language: SiteLanguage): string {
  try {
    return new Date(iso).toLocaleDateString(normalizeSiteLanguage(language), {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function NoteDetailView({
  config,
  note,
  allPublishedNotes,
  isAuthenticated,
  isDark,
  onBack,
  onOpenNote,
  onSelectTag,
}: NoteDetailViewProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [featuredImageSrc, setFeaturedImageSrc] = useState<string | null>(null);
  const [featuredAspectRatio, setFeaturedAspectRatio] = useState<number | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: LightboxImageItem[];
    index: number;
  } | null>(null);
  const [d1MatchedOverlay, setD1MatchedOverlay] = useState<{
    slug: string;
    items: ShopeeProductItem[];
  } | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const articleBottomRef = useRef<HTMLDivElement | null>(null);
  const en = isEnglishLang(config.site.language);
  const resolvedDark =
    typeof isDark === 'boolean'
      ? isDark
      : typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

  const explicitCover = note.coverImage?.trim() || '';
  const isCardOgOnly = note.coverDisplayMode === 'card-og-only';

  const candidateImageUrls = useMemo(() => {
    const inlineUrls = extractPublicImages(note.contentMd);
    const merged: string[] = [...inlineUrls];
    if (explicitCover && !isCardOgOnly && !merged.includes(explicitCover)) {
      merged.push(explicitCover);
    }
    return merged;
  }, [note.contentMd, explicitCover, isCardOgOnly]);

  useEffect(() => {
    let cancelled = false;
    setFeaturedAspectRatio(null);

    if (explicitCover) {
      if (isCardOgOnly) {
        setFeaturedImageSrc(null);
      } else {
        setFeaturedImageSrc(explicitCover);
      }
      return;
    }

    setFeaturedImageSrc(null);

    if (candidateImageUrls.length < 2) {
      return;
    }

    const probeImage = (url: string): Promise<MeasuredImageCandidate | null> =>
      new Promise((resolve) => {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        const timer = window.setTimeout(() => resolve(null), 8000);
        img.onload = () => {
          window.clearTimeout(timer);
          resolve({
            url,
            width: img.naturalWidth || 0,
            height: img.naturalHeight || 0,
          });
        };
        img.onerror = () => {
          window.clearTimeout(timer);
          resolve(null);
        };
        img.src = url;
      });

    Promise.all(candidateImageUrls.map(probeImage)).then((results) => {
      if (cancelled) return;
      const valid = results.filter((r): r is MeasuredImageCandidate => r !== null);
      setFeaturedImageSrc(pickBestFeaturedImage(valid, undefined));
    });

    return () => {
      cancelled = true;
    };
  }, [candidateImageUrls, explicitCover, isCardOgOnly]);

  const openLightboxForImg = useCallback((targetImg: HTMLImageElement) => {
    const targetSrc = targetImg.currentSrc || targetImg.getAttribute('src') || '';
    if (!targetSrc) return;

    const root = articleRef.current;
    const domImages = root
      ? Array.from(root.querySelectorAll<HTMLImageElement>('img'))
          .map((el) => ({
            el,
            src: el.currentSrc || el.getAttribute('src') || '',
            alt: el.getAttribute('alt') || undefined,
          }))
          .filter((item) => Boolean(item.src))
      : [];

    if (domImages.length === 0) {
      setLightboxState({
        images: [{ src: targetSrc, alt: targetImg.getAttribute('alt') || undefined }],
        index: 0,
      });
      return;
    }

    let matchedIndex = domImages.findIndex((item) => item.el === targetImg);
    if (matchedIndex < 0) {
      matchedIndex = domImages.findIndex((item) => item.src === targetSrc);
    }

    setLightboxState({
      images: domImages.map(({ src, alt }) => ({ src, alt })),
      index: Math.max(0, matchedIndex),
    });
  }, []);

  const handleArticleClick = useCallback(
    (e: React.MouseEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('[data-no-lightbox="true"]')) return;
      if (target.tagName !== 'IMG') return;
      const imgEl = target as HTMLImageElement;
      const parentAnchor = imgEl.closest('a');
      if (parentAnchor) {
        const href = parentAnchor.getAttribute('href') || '';
        const src = imgEl.getAttribute('src') || '';
        if (href && href !== src && !href.startsWith('#')) {
          return;
        }
        e.preventDefault();
      }
      openLightboxForImg(imgEl);
    },
    [openLightboxForImg]
  );

  const sanitizedContentMd = useMemo(
    () => sanitizeBodyHeadingsH1(note.contentMd, note.title).contentMd,
    [note.contentMd, note.title]
  );
  const segments = useMemo(() => splitContentSegments(sanitizedContentMd), [sanitizedContentMd]);

  const manualAdsReady = useMemo(
    () => note.status === 'published' && isManualAdsGloballyReady(config),
    [config, note.status]
  );
  const manualAdsCfg = useMemo(
    () => normalizeManualAdsConfig(config.adsense.manualAds),
    [config.adsense.manualAds]
  );
  const heroAdResolution = useMemo(
    () => resolveHeroArticleAd(config, note),
    [config, note]
  );

  const { prevNote, nextNote, rankedRelatedPool, inlineRelatedNotes } = useMemo(() => {
    const idx = allPublishedNotes.findIndex((n) => n.slug === note.slug);
    const prev = idx > 0 ? allPublishedNotes[idx - 1] : null;
    const next = idx >= 0 && idx < allPublishedNotes.length - 1 ? allPublishedNotes[idx + 1] : null;

    const inlineRelated = pickRelatedNotes(note, allPublishedNotes, 2, {
      fillWithRecentIfSparse: true,
    });
    const pool = pickRelatedNotes(note, allPublishedNotes, 5);

    return {
      prevNote: prev,
      nextNote: next,
      rankedRelatedPool: pool,
      inlineRelatedNotes: inlineRelated,
    };
  }, [allPublishedNotes, note]);

  const articleVisibility = useMemo(
    () => resolveArticleVisibility(config, note),
    [config, note]
  );

  const shopeeRotator = useMemo(
    () => normalizeShopeeRotatorConfig(config.site.shopeeRotator, config.site.baseUrl),
    [config.site.shopeeRotator, config.site.baseUrl]
  );

  const effectiveShopeeRotator = useMemo(() => {
    if (
      !d1MatchedOverlay ||
      d1MatchedOverlay.slug !== note.slug ||
      d1MatchedOverlay.items.length === 0
    ) {
      return shopeeRotator;
    }
    const existingIds = new Set(shopeeRotator.items.map((it) => it.id));
    const extras = d1MatchedOverlay.items.filter((it) => !existingIds.has(it.id));
    if (extras.length === 0) return shopeeRotator;
    return {
      ...shopeeRotator,
      items: [...shopeeRotator.items, ...extras],
    };
  }, [shopeeRotator, d1MatchedOverlay, note.slug]);

  const shopeeEligibility = useMemo(
    () => isArticleEligibleForShopeeRotator(config, note),
    [config, note]
  );

  useEffect(() => {
    const workerUrl = config.d1?.workerUrl?.trim() || '';
    if (config.storageMode !== 'd1' || !workerUrl) {
      return;
    }
    const totalCatalog = Number(shopeeRotator.catalogTotal || 0);
    if (totalCatalog <= shopeeRotator.items.length) {
      return;
    }
    const manualRefs = collectManualShopeeBlockRefs(sanitizedContentMd);
    const missingManualRefs = manualRefs.filter(
      (ref) => !resolveShopeeManualBlockItem(shopeeRotator, ref)
    );
    const autoDiag = shopeeEligibility.eligible
      ? selectShopeeProductWithDiagnostics(shopeeRotator, note, {
          placement: shopeeRotator.placement === 'mid' ? 'mid' : 'bottom',
          advancePointer: false,
        })
      : null;
    const needsAutoFallbackMatch =
      shopeeEligibility.eligible && autoDiag && autoDiag.mode !== 'matched-pool';

    if (missingManualRefs.length === 0 && !needsAutoFallbackMatch) {
      return;
    }

    let cancelled = false;
    const adapter = new StorageAdapter(config);
    adapter
      .matchShopeeProductsForNoteD1(note.slug, missingManualRefs)
      .then((res) => {
        if (cancelled || res.items.length === 0) return;
        setD1MatchedOverlay({ slug: note.slug, items: res.items });
      })
      .catch(() => {
        // Fallback aman: tetap gunakan Hot Pool 70
      });

    return () => {
      cancelled = true;
    };
  }, [config, note, sanitizedContentMd, shopeeRotator, shopeeEligibility.eligible]);

  const hasManualShopeeBlocks = useMemo(
    () => segments.some((s) => s.type === 'shopee' && Boolean(s.shopeeBlock)),
    [segments]
  );

  const manualShopeeEligible =
    hasManualShopeeBlocks &&
    (shopeeEligibility.eligible || shopeeEligibility.reason === 'below-min-words');

  const wantShopeeMid =
    shopeeEligibility.eligible &&
    !hasManualShopeeBlocks &&
    (shopeeRotator.placement === 'mid' || shopeeRotator.placement === 'both');
  const wantShopeeBottom =
    shopeeEligibility.eligible &&
    (shopeeRotator.placement === 'bottom' || shopeeRotator.placement === 'both');

  const {
    renderedSegments,
    articleBodyTocItems,
    usedBodyAnchorIds,
    hasInlineRelatedBox,
  } = useMemo(() => {
    const usedIds = new Set<string>();
    const collectedToc: ArticleTocItem[] = [];

    const base = segments.map((seg) => {
      if (seg.type !== 'markdown') {
        return {
          seg,
          html: '',
          chunks: null as MidArticleChunk[] | null,
          insertAfterType: null as 'related' | 'midAd' | null,
        };
      }
      const safeHtml = renderSafeMarkdownHtml(seg.content);
      const anchored = injectTocAnchorsAndCollect(safeHtml, usedIds);
      if (anchored.items.length > 0) {
        collectedToc.push(...anchored.items);
      }
      return {
        seg,
        html: anchored.html,
        chunks: null as MidArticleChunk[] | null,
        insertAfterType: null as 'related' | 'midAd' | null,
      };
    });

    const wantMidAd =
      manualAdsReady &&
      manualAdsCfg.midArticle.enabled &&
      Boolean(manualAdsCfg.midArticle.slotId || manualAdsCfg.midArticle.customHtml?.trim());

    const totalPublicWords = base
      .filter((item) => item.seg.type === 'markdown')
      .map((item) => item.seg.content)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;

    const wantInlineRelated =
      articleVisibility.related &&
      inlineRelatedNotes.length > 0 &&
      (totalPublicWords >= 80 || base.length >= 2);

    if (!wantMidAd && !wantInlineRelated && !wantShopeeMid) {
      return {
        renderedSegments: base,
        articleBodyTocItems: collectedToc,
        usedBodyAnchorIds: Array.from(usedIds),
        hasInlineRelatedBox: false,
      };
    }

    let bestIdx = -1;
    let bestLen = 0;
    for (let i = 0; i < base.length; i++) {
      if (base[i].seg.type === 'markdown' && base[i].seg.content.length > bestLen) {
        bestLen = base[i].seg.content.length;
        bestIdx = i;
      }
    }

    if (bestIdx >= 0) {
      const splitChunks = splitHtmlForMidArticleInsertions(base[bestIdx].html, {
        wantInlineRelated,
        wantMidAd,
        wantMidShopee: wantShopeeMid,
      });
      if (splitChunks) {
        base[bestIdx].chunks = splitChunks;
        const hasInlineRelatedInChunks = splitChunks.some((c) => c.insertAfter === 'related');
        const hasMidAdInChunks = splitChunks.some((c) => c.insertAfter === 'midAd');

        if (wantMidAd && !hasMidAdInChunks) {
          const otherMdIdx = base.findIndex(
            (item, i) => i !== bestIdx && item.seg.type === 'markdown'
          );
          if (otherMdIdx >= 0 && totalPublicWords >= 120) {
            base[otherMdIdx].insertAfterType = 'midAd';
          }
        }
        if (wantInlineRelated && !hasInlineRelatedInChunks) {
          const otherMdIdx = base.findIndex(
            (item, i) => i !== bestIdx && item.seg.type === 'markdown' && !item.insertAfterType
          );
          if (otherMdIdx >= 0) {
            base[otherMdIdx].insertAfterType = 'related';
          }
        }
        const hasInlineNow =
          hasInlineRelatedInChunks || base.some((item) => item.insertAfterType === 'related');
        return {
          renderedSegments: base,
          articleBodyTocItems: collectedToc,
          usedBodyAnchorIds: Array.from(usedIds),
          hasInlineRelatedBox: hasInlineNow,
        };
      }
    }

    // Fallback untuk artikel yang memiliki beberapa segmen (misal Markdown + Locked/Widget Block)
    const mdIndices = base
      .map((item, idx) => (item.seg.type === 'markdown' ? idx : -1))
      .filter((idx) => idx >= 0);

    if (mdIndices.length > 0 && base.length >= 2) {
      if (wantInlineRelated) {
        const relTarget = mdIndices.length > 1 ? mdIndices[1] : mdIndices[0];
        base[relTarget].insertAfterType = 'related';
      }
      if (wantMidAd && totalPublicWords >= 120) {
        const adTargetIdx =
          mdIndices.length > 2
            ? mdIndices[2]
            : mdIndices.length > 1
            ? mdIndices[1]
            : mdIndices[0];
        if (!base[adTargetIdx].insertAfterType) {
          base[adTargetIdx].insertAfterType = 'midAd';
        }
      }
    }

    const hasInlineNow = base.some(
      (item) =>
        item.insertAfterType === 'related' ||
        Boolean(item.chunks?.some((c) => c.insertAfter === 'related'))
    );
    return {
      renderedSegments: base,
      articleBodyTocItems: collectedToc,
      usedBodyAnchorIds: Array.from(usedIds),
      hasInlineRelatedBox: hasInlineNow,
    };
  }, [
    segments,
    manualAdsReady,
    manualAdsCfg.midArticle,
    inlineRelatedNotes.length,
    articleVisibility.related,
    wantShopeeMid,
  ]);

  const midShopeeTarget = useMemo(() => {
    if (!wantShopeeMid) return null;
    for (let sIdx = 0; sIdx < renderedSegments.length; sIdx++) {
      const item = renderedSegments[sIdx];
      if (item.chunks && item.chunks.length >= 2) {
        const explicitIdx = item.chunks.findIndex(
          (chunk, cIdx) =>
            chunk.insertAfter === 'midShopee' && cIdx < item.chunks!.length - 1
        );
        if (explicitIdx >= 0) {
          return { segIdx: sIdx, chunkIdx: explicitIdx };
        }
        const safeChunkIdx = item.chunks.findIndex(
          (chunk, cIdx) => !chunk.insertAfter && cIdx < item.chunks!.length - 1
        );
        if (safeChunkIdx >= 0) {
          return { segIdx: sIdx, chunkIdx: safeChunkIdx };
        }
      }
    }
    if (renderedSegments.length >= 2) {
      for (let sIdx = 0; sIdx < renderedSegments.length - 1; sIdx++) {
        if (!renderedSegments[sIdx].insertAfterType) {
          return { segIdx: sIdx, chunkIdx: -1 };
        }
      }
    }
    if (shopeeRotator.placement === 'mid' && renderedSegments.length > 0) {
      return { segIdx: renderedSegments.length - 1, chunkIdx: -1 };
    }
    return null;
  }, [wantShopeeMid, renderedSegments, shopeeRotator.placement]);

  const { manualShopeeResolvedMap, firstManualShopeeItemId } = useMemo(() => {
    const resolvedMap = new Map<
      number,
      { item: ShopeeProductItem; hook?: string; variantOverride?: 'card' | 'link' }
    >();
    if (!manualShopeeEligible) {
      return { manualShopeeResolvedMap: resolvedMap, firstManualShopeeItemId: undefined };
    }
    let lastPickedId: string | undefined;
    let firstId: string | undefined;

    for (let idx = 0; idx < renderedSegments.length; idx++) {
      const seg = renderedSegments[idx].seg;
      if (seg.type !== 'shopee' || !seg.shopeeBlock) continue;
      const block = seg.shopeeBlock;

      let baseItem = resolveShopeeManualBlockItem(effectiveShopeeRotator, block.id);
      if (!baseItem) {
        baseItem = selectShopeeProductForPlacement(effectiveShopeeRotator, note, {
          placement: 'mid',
          excludeItemId: lastPickedId,
          advancePointer: true,
        });
      }
      if (!baseItem) continue;

      if (!firstId) firstId = baseItem.id;
      lastPickedId = baseItem.id;

      const resolvedItem: ShopeeProductItem = {
        ...baseItem,
        title: block.title || baseItem.title,
        description: block.desc !== undefined ? block.desc : baseItem.description,
        ctaLabel: block.cta || baseItem.ctaLabel,
        badge: block.badge !== undefined ? block.badge : baseItem.badge,
      };
      const variantOverride =
        block.mode === 'card' || block.mode === 'link' ? block.mode : undefined;

      resolvedMap.set(idx, {
        item: resolvedItem,
        hook: block.hook,
        variantOverride,
      });
    }

    return {
      manualShopeeResolvedMap: resolvedMap,
      firstManualShopeeItemId: firstId,
    };
  }, [manualShopeeEligible, renderedSegments, effectiveShopeeRotator, note]);

  const { midShopeeItem, bottomShopeeItem } = useMemo(() => {
    if (!shopeeEligibility.eligible) {
      return { midShopeeItem: null, bottomShopeeItem: null };
    }
    const mid =
      wantShopeeMid && midShopeeTarget
        ? selectShopeeProductForPlacement(effectiveShopeeRotator, note, { placement: 'mid' })
        : null;
    const bottom = wantShopeeBottom
      ? selectShopeeProductForPlacement(effectiveShopeeRotator, note, {
          placement: 'bottom',
          excludeItemId: mid?.id || firstManualShopeeItemId,
        })
      : null;
    return { midShopeeItem: mid, bottomShopeeItem: bottom };
  }, [
    shopeeEligibility.eligible,
    wantShopeeMid,
    midShopeeTarget,
    wantShopeeBottom,
    firstManualShopeeItemId,
    note,
    effectiveShopeeRotator,
  ]);

  const relatedNotes = useMemo(() => {
    if (!hasInlineRelatedBox || inlineRelatedNotes.length === 0) {
      return rankedRelatedPool.slice(0, 3);
    }
    const shownSlugs = new Set(inlineRelatedNotes.map((n) => n.slug));
    return rankedRelatedPool.filter((n) => !shownSlugs.has(n.slug)).slice(0, 3);
  }, [hasInlineRelatedBox, inlineRelatedNotes, rankedRelatedPool]);

  const isD1CommentsReady =
    config.storageMode === 'd1' && Boolean(config.d1.workerUrl.trim());
  const showCommentsSection = note.status === 'published' && articleVisibility.comments;
  const showCommentsTocEntry =
    showCommentsSection && (isD1CommentsReady || isAuthenticated);

  const { tocItems, relatedNotesAnchorId, commentsAnchorId } = useMemo(() => {
    const taken = new Set(usedBodyAnchorIds);
    const pickUniqueId = (preferred: string, fallbackPrefix: string): string => {
      if (!taken.has(preferred)) {
        taken.add(preferred);
        return preferred;
      }
      let n = 2;
      while (taken.has(`${fallbackPrefix}-${n}`)) n += 1;
      const next = `${fallbackPrefix}-${n}`;
      taken.add(next);
      return next;
    };

    const relId = pickUniqueId('catatan-terkait', 'catatan-terkait');
    const comId = pickUniqueId('comments', 'comments');

    if (articleBodyTocItems.length === 0) {
      return {
        tocItems: articleBodyTocItems,
        relatedNotesAnchorId: relId,
        commentsAnchorId: comId,
      };
    }

    const appended: ArticleTocItem[] = [...articleBodyTocItems];

    if (relatedNotes.length > 0) {
      appended.push({
        id: relId,
        text: en ? `Related Notes: ${note.title}` : `Catatan Terkait ${note.title}`,
        tag: 'h2',
        level: 0,
        isQuote: false,
      });
    }

    if (showCommentsTocEntry) {
      appended.push({
        id: comId,
        text: en ? 'Reader Comments' : 'Komentar Pembaca',
        tag: 'h2',
        level: 0,
        isQuote: false,
      });
    }

    return {
      tocItems: appended,
      relatedNotesAnchorId: relId,
      commentsAnchorId: comId,
    };
  }, [
    articleBodyTocItems,
    usedBodyAnchorIds,
    relatedNotes.length,
    showCommentsTocEntry,
    en,
    note.title,
  ]);

  useEffect(() => {
    if (typeof window === 'undefined' || tocItems.length === 0) return;
    const rawHash = window.location.hash.replace(/^#/, '');
    if (!rawHash) return;
    let decodedHash = rawHash;
    try {
      decodedHash = decodeURIComponent(rawHash);
    } catch {
      // ignore
    }
    const target = document.getElementById(decodedHash);
    if (target) {
      window.setTimeout(() => {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  }, [note.slug, tocItems]);

  // prevNote, nextNote, relatedNotes, dan inlineRelatedNotes dihitung di atas sebelum renderedSegments

  const publicShareUrl = useMemo(() => {
    const base =
      config.site.baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    return buildNotePublicUrl(base, note.slug);
  }, [config.site.baseUrl, note.slug]);

  const handleShareLink = async () => {
    try {
      await navigator.clipboard.writeText(publicShareUrl);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleScrollToArticleTop = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, []);

  const handleScrollToArticleBottom = useCallback(() => {
    if (articleBottomRef.current) {
      articleBottomRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    }
  }, []);

  const rawTocLayout = config.site.articleTocLayout || 'sidebar-right';
  const hasToc = articleVisibility.toc && tocItems.length > 0;
  const isSidebarTocLayout =
    hasToc && (rawTocLayout === 'sidebar-right' || rawTocLayout === 'sidebar-left');
  const articleTypographyVars = useMemo(
    () => getArticleTypographyVars(config.site.readingFontPreset),
    [config.site.readingFontPreset]
  );

  return (
    <main
      className={`${
        isSidebarTocLayout ? 'max-w-4xl lg:max-w-6xl' : 'max-w-4xl'
      } mx-auto px-4 sm:px-6 py-8 sm:py-12`}
    >
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 mb-8 border-b border-slate-200 dark:border-slate-800">
        <a
          href={buildPageHref('home', config.site.baseUrl)}
          onClick={(e) => {
            if (isPlainSpaClick(e)) {
              e.preventDefault();
              onBack();
            }
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{en ? 'Back to All Notes' : 'Kembali ke Daftar Catatan'}</span>
        </a>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleShareLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors min-h-[38px]"
          >
            {linkCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{linkCopied ? (en ? 'Link Copied' : 'Tautan Tersalin') : en ? 'Copy Link' : 'Salin Tautan'}</span>
          </button>
        </div>
      </div>

      {/* Article Header */}
      <article ref={articleRef} onClick={handleArticleClick} style={articleTypographyVars}>
        <header className="mb-8">
          {heroAdResolution.shouldReplaceHeroCover ? (
            <HeroArticleAdBox config={config} note={note} />
          ) : featuredImageSrc && (() => {
            const isSquareOrPortrait =
              featuredAspectRatio !== null
                ? featuredAspectRatio <= 1.25
                : Boolean(explicitCover && featuredImageSrc === explicitCover);
            return (
              <figure className="mb-7">
                <div
                  className={
                    isSquareOrPortrait
                      ? 'relative group mx-auto w-full max-w-[440px] sm:max-w-[480px]'
                      : 'relative group inline-block w-full'
                  }
                >
                  <img
                    src={featuredImageSrc}
                    alt={note.title}
                    referrerPolicy="no-referrer"
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setFeaturedAspectRatio(img.naturalWidth / img.naturalHeight);
                      }
                    }}
                    className={
                      isSquareOrPortrait
                        ? 'w-full h-auto rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm cursor-zoom-in'
                        : 'w-full max-h-[420px] object-cover rounded-xl border border-slate-200 dark:border-slate-800 cursor-zoom-in'
                    }
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900/75 text-white text-xs font-medium opacity-80 group-hover:opacity-100 transition-opacity backdrop-blur-xs"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                    <span>{en ? 'Tap to zoom' : 'Ketuk untuk zoom'}</span>
                  </span>
                </div>
              </figure>
            );
          })()}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.825rem] text-slate-500 dark:text-slate-400 mb-3 tabular-nums">
            <span>{note.author}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={note.updatedAt}>
              {en ? 'Updated' : 'Diperbarui'} {formatDateLong(note.updatedAt, config.site.language)}
            </time>
            <span aria-hidden="true">·</span>
            <span>
              {note.readingTimeMin} {en ? 'min read' : 'menit baca'}
            </span>
            {note.status === 'draft' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-amber-700 dark:text-amber-400">Draft (Noindex)</span>
              </>
            )}
            {note.hasLockedBlocks && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {note.lockedCount}{' '}
                    {en
                      ? note.lockedCount === 1
                        ? 'encrypted block'
                        : 'encrypted blocks'
                      : 'blok terenkripsi'}
                  </span>
                </span>
              </>
            )}
          </div>

          <h1 className="text-[1.65rem] sm:text-[2.475rem] font-display font-bold tracking-tight text-slate-900 dark:text-white leading-[1.2] text-balance">
            {note.title}
          </h1>

          {note.tags.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.825rem] text-slate-500 dark:text-slate-400">
              <span>{en ? 'Topics:' : 'Topik:'}</span>
              {note.tags.map((tag, idx) => {
                const tagHref = buildTagHref(tag, config.site.baseUrl);
                return (
                  <span key={tag} className="inline-flex items-center gap-3">
                    <a
                      href={tagHref}
                      onClick={(e) => {
                        if (isPlainSpaClick(e)) {
                          e.preventDefault();
                          onSelectTag(tag);
                        }
                      }}
                      className="font-medium ml-accent-text hover:underline"
                    >
                      #{tag}
                    </a>
                    {idx < note.tags.length - 1 && <span aria-hidden="true">·</span>}
                  </span>
                );
              })}
            </div>
          )}
        </header>

        {isSidebarTocLayout ? (
          <div className="lg:grid lg:grid-cols-12 lg:gap-8 xl:gap-10 lg:items-start">
            <aside
              className={`lg:sticky lg:top-24 lg:self-start z-20 ${
                rawTocLayout === 'sidebar-left'
                  ? 'lg:col-span-4 lg:order-1'
                  : 'lg:col-span-4 lg:order-2'
              }`}
            >
              <ArticleTocCard
                items={tocItems}
                heroStyle={config.site.heroStyle}
                heroFont={config.site.heroFont}
                heroAccentOverride={config.site.heroAccentOverride}
                paletteId={config.site.palette}
                isDark={resolvedDark}
                language={config.site.language}
                layoutVariant="sidebar"
                readingFontPreset={config.site.readingFontPreset}
                onScrollTop={handleScrollToArticleTop}
                onScrollBottom={handleScrollToArticleBottom}
              />
            </aside>

            <div
              className={`min-w-0 ${
                rawTocLayout === 'sidebar-left'
                  ? 'lg:col-span-8 lg:order-2'
                  : 'lg:col-span-8 lg:order-1'
              }`}
            >
              {/* Slot Iklan AdSense #1: Atas Artikel (Langsung menyentuh paragraf pembuka) */}
              <AdSenseSlot
                config={config}
                placement="topArticle"
                noteSlug={note.slug}
                isPublished={note.status === 'published'}
              />

              {/* Segmented Content: Public Markdown + Encrypted Locked Blocks + Baca Juga + Mid-Article Ad */}
              <div className="space-y-2">
                {renderedSegments.map(({ seg, html, chunks, insertAfterType }, idx) => {
                  if (seg.type === 'locked' && seg.lockedBlock) {
                    return (
                      <LockedBlockCard
                        key={`${seg.lockedBlock.id}-${idx}`}
                        block={seg.lockedBlock}
                        language={config.site.language}
                      />
                    );
                  }
                  if (seg.type === 'widget' && seg.widgetBlock) {
                    return (
                      <InteractiveWidgetCard
                        key={`${seg.widgetBlock.id}-${idx}`}
                        block={seg.widgetBlock}
                        language={config.site.language}
                        isDark={resolvedDark}
                      />
                    );
                  }
                  if (seg.type === 'shopee') {
                    const resolvedManual = manualShopeeResolvedMap.get(idx);
                    if (!resolvedManual) return null;
                    return (
                      <ShopeeAffiliateCard
                        key={`manual-shopee-${resolvedManual.item.id}-${idx}`}
                        item={resolvedManual.item}
                        rotator={effectiveShopeeRotator}
                        noteSlug={note.slug}
                        placement="mid"
                        hookText={resolvedManual.hook}
                        variantOverride={resolvedManual.variantOverride}
                        language={config.site.language}
                      />
                    );
                  }
                  if (chunks && chunks.length > 0) {
                    return (
                      <div key={`md-split-${idx}`} className="space-y-2">
                        {chunks.map((chunk, chunkIdx) => (
                          <div key={`chunk-${idx}-${chunkIdx}`} className="space-y-2">
                            <div
                              className="devlog-prose devlog-article-prose"
                              dangerouslySetInnerHTML={{ __html: chunk.html }}
                            />
                            {chunk.insertAfter === 'related' && (
                              <InlineRelatedNotesBox
                                notes={inlineRelatedNotes}
                                baseUrl={config.site.baseUrl}
                                language={config.site.language}
                                onOpenNote={onOpenNote}
                              />
                            )}
                            {chunk.insertAfter === 'midAd' && (
                              <AdSenseSlot
                                config={config}
                                placement="midArticle"
                                noteSlug={note.slug}
                                isPublished={note.status === 'published'}
                              />
                            )}
                            {midShopeeItem &&
                              midShopeeTarget?.segIdx === idx &&
                              midShopeeTarget?.chunkIdx === chunkIdx && (
                                <ShopeeAffiliateCard
                                  item={midShopeeItem}
                                  rotator={effectiveShopeeRotator}
                                  noteSlug={note.slug}
                                  placement="mid"
                                  variantOverride={
                                    shopeeRotator.placement === 'both' ? 'link' : undefined
                                  }
                                  language={config.site.language}
                                />
                              )}
                          </div>
                        ))}
                      </div>
                    );
                  }
                  return (
                    <div key={`md-${idx}`} className="space-y-2">
                      <div
                        className="devlog-prose devlog-article-prose"
                        dangerouslySetInnerHTML={{ __html: html }}
                      />
                      {insertAfterType === 'related' && (
                        <InlineRelatedNotesBox
                          notes={inlineRelatedNotes}
                          baseUrl={config.site.baseUrl}
                          language={config.site.language}
                          onOpenNote={onOpenNote}
                        />
                      )}
                      {insertAfterType === 'midAd' && (
                        <AdSenseSlot
                          config={config}
                          placement="midArticle"
                          noteSlug={note.slug}
                          isPublished={note.status === 'published'}
                        />
                      )}
                      {midShopeeItem &&
                        midShopeeTarget?.segIdx === idx &&
                        midShopeeTarget?.chunkIdx === -1 && (
                          <ShopeeAffiliateCard
                            item={midShopeeItem}
                            rotator={effectiveShopeeRotator}
                            noteSlug={note.slug}
                            placement="mid"
                            variantOverride={
                              shopeeRotator.placement === 'both' ? 'link' : undefined
                            }
                            language={config.site.language}
                          />
                        )}
                    </div>
                  );
                })}
              </div>

              {/* Slot Iklan AdSense #3: Bawah Artikel (Akhir Konten) */}
              <AdSenseSlot
                config={config}
                placement="bottomArticle"
                noteSlug={note.slug}
                isPublished={note.status === 'published'}
              />

              {bottomShopeeItem && (
                <ShopeeAffiliateCard
                  item={bottomShopeeItem}
                  rotator={effectiveShopeeRotator}
                  noteSlug={note.slug}
                  placement="bottom"
                  language={config.site.language}
                />
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Daftar Isi Horizontal Full-Width (Multi-Kolom Ringkas) sebelum Iklan Pembuka & Paragraf 1 */}
            {hasToc && (
              <ArticleTocCard
                items={tocItems}
                heroStyle={config.site.heroStyle}
                heroFont={config.site.heroFont}
                heroAccentOverride={config.site.heroAccentOverride}
                paletteId={config.site.palette}
                isDark={resolvedDark}
                language={config.site.language}
                layoutVariant="horizontal"
                readingFontPreset={config.site.readingFontPreset}
              />
            )}

            {/* Slot Iklan AdSense #1: Atas Artikel (Tepat di atas Paragraf Pertama) */}
            <AdSenseSlot
              config={config}
              placement="topArticle"
              noteSlug={note.slug}
              isPublished={note.status === 'published'}
            />

            {/* Segmented Content: Public Markdown + Encrypted Locked Blocks + Baca Juga + Mid-Article Ad */}
            <div className="space-y-2">
              {renderedSegments.map(({ seg, html, chunks, insertAfterType }, idx) => {
                if (seg.type === 'locked' && seg.lockedBlock) {
                  return (
                    <LockedBlockCard
                      key={`${seg.lockedBlock.id}-${idx}`}
                      block={seg.lockedBlock}
                      language={config.site.language}
                    />
                  );
                }
                if (seg.type === 'widget' && seg.widgetBlock) {
                  return (
                    <InteractiveWidgetCard
                      key={`${seg.widgetBlock.id}-${idx}`}
                      block={seg.widgetBlock}
                      language={config.site.language}
                      isDark={resolvedDark}
                    />
                  );
                }
                if (seg.type === 'shopee') {
                  const resolvedManual = manualShopeeResolvedMap.get(idx);
                  if (!resolvedManual) return null;
                  return (
                    <ShopeeAffiliateCard
                      key={`manual-shopee-${resolvedManual.item.id}-${idx}`}
                      item={resolvedManual.item}
                      rotator={effectiveShopeeRotator}
                      noteSlug={note.slug}
                      placement="mid"
                      hookText={resolvedManual.hook}
                      variantOverride={resolvedManual.variantOverride}
                      language={config.site.language}
                    />
                  );
                }
                if (chunks && chunks.length > 0) {
                  return (
                    <div key={`md-split-${idx}`} className="space-y-2">
                      {chunks.map((chunk, chunkIdx) => (
                        <div key={`chunk-${idx}-${chunkIdx}`} className="space-y-2">
                          <div
                            className="devlog-prose devlog-article-prose"
                            dangerouslySetInnerHTML={{ __html: chunk.html }}
                          />
                          {chunk.insertAfter === 'related' && (
                            <InlineRelatedNotesBox
                              notes={inlineRelatedNotes}
                              baseUrl={config.site.baseUrl}
                              language={config.site.language}
                              onOpenNote={onOpenNote}
                            />
                          )}
                          {chunk.insertAfter === 'midAd' && (
                            <AdSenseSlot
                              config={config}
                              placement="midArticle"
                              noteSlug={note.slug}
                              isPublished={note.status === 'published'}
                            />
                          )}
                          {midShopeeItem &&
                            midShopeeTarget?.segIdx === idx &&
                            midShopeeTarget?.chunkIdx === chunkIdx && (
                              <ShopeeAffiliateCard
                                item={midShopeeItem}
                                rotator={effectiveShopeeRotator}
                                noteSlug={note.slug}
                                placement="mid"
                                variantOverride={
                                  shopeeRotator.placement === 'both' ? 'link' : undefined
                                }
                                language={config.site.language}
                              />
                            )}
                        </div>
                      ))}
                    </div>
                  );
                }
                return (
                  <div key={`md-${idx}`} className="space-y-2">
                    <div
                      className="devlog-prose devlog-article-prose"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                    {insertAfterType === 'related' && (
                      <InlineRelatedNotesBox
                        notes={inlineRelatedNotes}
                        baseUrl={config.site.baseUrl}
                        language={config.site.language}
                        onOpenNote={onOpenNote}
                      />
                    )}
                    {insertAfterType === 'midAd' && (
                      <AdSenseSlot
                        config={config}
                        placement="midArticle"
                        noteSlug={note.slug}
                        isPublished={note.status === 'published'}
                      />
                    )}
                    {midShopeeItem &&
                      midShopeeTarget?.segIdx === idx &&
                      midShopeeTarget?.chunkIdx === -1 && (
                        <ShopeeAffiliateCard
                          item={midShopeeItem}
                          rotator={effectiveShopeeRotator}
                          noteSlug={note.slug}
                          placement="mid"
                          variantOverride={
                            shopeeRotator.placement === 'both' ? 'link' : undefined
                          }
                          language={config.site.language}
                        />
                      )}
                  </div>
                );
              })}
            </div>

            {/* Slot Iklan AdSense #3: Bawah Artikel (Akhir Konten) */}
            <AdSenseSlot
              config={config}
              placement="bottomArticle"
              noteSlug={note.slug}
              isPublished={note.status === 'published'}
            />

            {bottomShopeeItem && (
              <ShopeeAffiliateCard
                item={bottomShopeeItem}
                rotator={effectiveShopeeRotator}
                noteSlug={note.slug}
                placement="bottom"
                language={config.site.language}
              />
            )}
          </>
        )}
      </article>

      <div ref={articleBottomRef} className="scroll-mt-24" aria-hidden="true" />

      <ShareBar
        title={`${note.title} — ${config.site.title}`}
        hookText={buildArticleSocialCopy(note, config.site).socialHook}
        url={publicShareUrl}
        compact
        language={config.site.language}
      />

      {/* Previous / Next Note Navigation */}
      {(prevNote || nextNote) && (
        <nav
          aria-label={en ? 'Note navigation' : 'Navigasi antar catatan'}
          className="mt-14 pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          {prevNote ? (
            <a
              href={buildNoteHref(prevNote.slug, config.site.baseUrl)}
              onClick={(e) => {
                if (isPlainSpaClick(e)) {
                  e.preventDefault();
                  onOpenNote(prevNote.slug);
                }
              }}
              className="block text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-blue-500/60 transition-colors"
            >
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{en ? 'Newer Note' : 'Catatan Lebih Baru'}</span>
              </span>
              <p className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                {prevNote.title}
              </p>
            </a>
          ) : (
            <div />
          )}

          {nextNote && (
            <a
              href={buildNoteHref(nextNote.slug, config.site.baseUrl)}
              onClick={(e) => {
                if (isPlainSpaClick(e)) {
                  e.preventDefault();
                  onOpenNote(nextNote.slug);
                }
              }}
              className="block text-left sm:text-right p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-blue-500/60 transition-colors"
            >
              <span className="inline-flex items-center justify-end gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-1">
                <span>{en ? 'Older Note' : 'Catatan Sebelumnya'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </span>
              <p className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                {nextNote.title}
              </p>
            </a>
          )}
        </nav>
      )}

      {/* Related Notes by Title & Topic */}
      {relatedNotes.length > 0 && (
        <section
          id={relatedNotesAnchorId}
          className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800 scroll-mt-24"
        >
          <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-slate-100 mb-4 leading-snug">
            {en ? `Related Notes: ${note.title}` : `Catatan Terkait ${note.title}`}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedNotes.map((rel) => {
              const relSummary =
                rel.summary?.trim() || extractPublicExcerpt(rel.contentMd, 135);
              return (
                <a
                  key={rel.slug}
                  href={buildNoteHref(rel.slug, config.site.baseUrl)}
                  onClick={(e) => {
                    if (isPlainSpaClick(e)) {
                      e.preventDefault();
                      onOpenNote(rel.slug);
                    }
                  }}
                  className="group text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-[var(--ml-accent)] transition-colors flex flex-col justify-between"
                >
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-1.5 flex flex-wrap items-center gap-1">
                      {rel.tags.length > 0 && (
                        <span>
                          {rel.tags
                            .slice(0, 2)
                            .map((t) => `#${t}`)
                            .join(' · ')}
                        </span>
                      )}
                      {rel.tags.length > 0 && <span aria-hidden="true">·</span>}
                      <span>
                        {rel.readingTimeMin} {en ? 'min read' : 'menit baca'}
                      </span>
                    </p>
                    <h3 className="text-sm font-display font-bold text-slate-900 dark:text-slate-100 group-hover:text-[var(--ml-accent-text)] transition-colors line-clamp-2 leading-snug">
                      {rel.title}
                    </h3>
                    {relSummary && (
                      <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                        {relSummary}
                      </p>
                    )}
                  </div>
                  <span className="mt-3 text-xs font-semibold ml-accent-text inline-flex items-center gap-1">
                    <span>{en ? 'Read note' : 'Baca catatan'}</span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5" />
                  </span>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {showCommentsSection && (
        <ArticleCommentsSection
          config={config}
          note={note}
          isDark={isDark}
          isAuthenticated={isAuthenticated}
          sectionId={commentsAnchorId}
        />
      )}

      {lightboxState && (
        <ImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          language={config.site.language}
          onClose={() => setLightboxState(null)}
        />
      )}
    </main>
  );
}
