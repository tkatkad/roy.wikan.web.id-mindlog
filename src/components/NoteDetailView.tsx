import { ArrowLeft, ArrowRight, Check, Copy, Edit3, Lock, Share2, ZoomIn } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isManualAdsGloballyReady, normalizeManualAdsConfig } from '../lib/adsense';
import { isEnglishLang, normalizeSiteLanguage } from '../lib/i18n';
import {
  extractPublicImages,
  injectTocAnchorsAndCollect,
  pickBestFeaturedImage,
  renderSafeMarkdownHtml,
  sanitizeBodyHeadingsH1,
  splitContentSegments,
  splitHtmlForMidArticleAd,
  type ArticleTocItem,
  type MeasuredImageCandidate,
} from '../lib/markdown';
import {
  buildNoteHref,
  buildNotePublicUrl,
  buildPageHref,
  isPlainSpaClick,
  resolveSitePathPrefix,
} from '../lib/seo';
import { buildArticleSocialCopy } from '../lib/socialSeoCopy';
import type { DevLogConfig, Note, SiteLanguage } from '../types/note';
import { AdSenseSlot } from './AdSenseSlot';
import { ArticleTocCard } from './ArticleTocCard';
import { ImageLightbox, type LightboxImageItem } from './ImageLightbox';
import { LockedBlockCard } from './LockedBlockCard';
import { ShareBar } from './ShareBar';

interface NoteDetailViewProps {
  config: DevLogConfig;
  note: Note;
  allPublishedNotes: Note[];
  isAuthenticated: boolean;
  isDark?: boolean;
  onBack: () => void;
  onOpenNote: (slug: string) => void;
  onSelectTag: (tag: string) => void;
  onEditNote: (note: Note) => void;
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
  onEditNote,
}: NoteDetailViewProps) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [featuredImageSrc, setFeaturedImageSrc] = useState<string | null>(null);
  const [featuredAspectRatio, setFeaturedAspectRatio] = useState<number | null>(null);
  const [lightboxState, setLightboxState] = useState<{
    images: LightboxImageItem[];
    index: number;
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
      if (!target || target.tagName !== 'IMG') return;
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

  const { renderedSegments, tocItems } = useMemo(() => {
    const usedIds = new Set<string>();
    const collectedToc: ArticleTocItem[] = [];

    const base = segments.map((seg) => {
      if (seg.type !== 'markdown') {
        return {
          seg,
          html: '',
          split: null as { beforeHtml: string; afterHtml: string } | null,
          insertMidAdAfter: false,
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
        split: null as { beforeHtml: string; afterHtml: string } | null,
        insertMidAdAfter: false,
      };
    });

    const wantMidAd =
      manualAdsReady &&
      manualAdsCfg.midArticle.enabled &&
      Boolean(manualAdsCfg.midArticle.slotId || manualAdsCfg.midArticle.customHtml?.trim());

    if (!wantMidAd) {
      return { renderedSegments: base, tocItems: collectedToc };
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
      const splitResult = splitHtmlForMidArticleAd(base[bestIdx].html);
      if (splitResult) {
        base[bestIdx].split = splitResult;
        return { renderedSegments: base, tocItems: collectedToc };
      }
    }

    // Fallback untuk artikel yang memiliki beberapa segmen (misal Markdown + Locked Block)
    const firstMdIdx = base.findIndex((item) => item.seg.type === 'markdown');
    const totalPublicWords = base
      .filter((item) => item.seg.type === 'markdown')
      .map((item) => item.seg.content)
      .join(' ')
      .split(/\s+/)
      .filter(Boolean).length;
    if (firstMdIdx >= 0 && base.length >= 2 && totalPublicWords >= 120) {
      base[firstMdIdx].insertMidAdAfter = true;
    }

    return { renderedSegments: base, tocItems: collectedToc };
  }, [segments, manualAdsReady, manualAdsCfg.midArticle]);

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

  const { prevNote, nextNote, relatedNotes } = useMemo(() => {
    const idx = allPublishedNotes.findIndex((n) => n.slug === note.slug);
    const prev = idx > 0 ? allPublishedNotes[idx - 1] : null;
    const next = idx >= 0 && idx < allPublishedNotes.length - 1 ? allPublishedNotes[idx + 1] : null;

    const noteTags = new Set(note.tags);
    const related = allPublishedNotes
      .filter((n) => n.slug !== note.slug)
      .map((candidate) => ({
        note: candidate,
        overlap: candidate.tags.filter((t) => noteTags.has(t)).length,
      }))
      .filter((item) => item.overlap > 0)
      .sort((a, b) => b.overlap - a.overlap || b.note.updatedAt.localeCompare(a.note.updatedAt))
      .slice(0, 3)
      .map((item) => item.note);

    return { prevNote: prev, nextNote: next, relatedNotes: related };
  }, [allPublishedNotes, note]);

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
  const hasToc = tocItems.length > 0;
  const isSidebarTocLayout =
    hasToc && (rawTocLayout === 'sidebar-right' || rawTocLayout === 'sidebar-left');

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

          {isAuthenticated && (
            <button
              type="button"
              onClick={() => onEditNote(note)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity min-h-[38px]"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{en ? 'Edit Note' : 'Edit Catatan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Article Header */}
      <article ref={articleRef} onClick={handleArticleClick}>
        <header className="mb-8">
          {featuredImageSrc && (() => {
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
                const tagHref = `${resolveSitePathPrefix(config.site.baseUrl)}/?tag=${encodeURIComponent(tag)}`;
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

              {/* Segmented Content: Public Markdown + Encrypted Locked Blocks + Mid-Article In-Article Ad */}
              <div className="space-y-2">
                {renderedSegments.map(({ seg, html, split, insertMidAdAfter }, idx) => {
                  if (seg.type === 'locked' && seg.lockedBlock) {
                    return (
                      <LockedBlockCard
                        key={`${seg.lockedBlock.id}-${idx}`}
                        block={seg.lockedBlock}
                        language={config.site.language}
                      />
                    );
                  }
                  if (split) {
                    return (
                      <div key={`md-split-${idx}`} className="space-y-2">
                        <div
                          className="devlog-prose devlog-article-prose"
                          dangerouslySetInnerHTML={{ __html: split.beforeHtml }}
                        />
                        <AdSenseSlot
                          config={config}
                          placement="midArticle"
                          noteSlug={note.slug}
                          isPublished={note.status === 'published'}
                        />
                        <div
                          className="devlog-prose devlog-article-prose"
                          dangerouslySetInnerHTML={{ __html: split.afterHtml }}
                        />
                      </div>
                    );
                  }
                  return (
                    <div key={`md-${idx}`} className="space-y-2">
                      <div
                        className="devlog-prose devlog-article-prose"
                        dangerouslySetInnerHTML={{ __html: html }}
                      />
                      {insertMidAdAfter && (
                        <AdSenseSlot
                          config={config}
                          placement="midArticle"
                          noteSlug={note.slug}
                          isPublished={note.status === 'published'}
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
              />
            )}

            {/* Slot Iklan AdSense #1: Atas Artikel (Tepat di atas Paragraf Pertama) */}
            <AdSenseSlot
              config={config}
              placement="topArticle"
              noteSlug={note.slug}
              isPublished={note.status === 'published'}
            />

            {/* Segmented Content: Public Markdown + Encrypted Locked Blocks + Mid-Article In-Article Ad */}
            <div className="space-y-2">
              {renderedSegments.map(({ seg, html, split, insertMidAdAfter }, idx) => {
                if (seg.type === 'locked' && seg.lockedBlock) {
                  return (
                    <LockedBlockCard
                      key={`${seg.lockedBlock.id}-${idx}`}
                      block={seg.lockedBlock}
                      language={config.site.language}
                    />
                  );
                }
                if (split) {
                  return (
                    <div key={`md-split-${idx}`} className="space-y-2">
                      <div
                        className="devlog-prose devlog-article-prose"
                        dangerouslySetInnerHTML={{ __html: split.beforeHtml }}
                      />
                      <AdSenseSlot
                        config={config}
                        placement="midArticle"
                        noteSlug={note.slug}
                        isPublished={note.status === 'published'}
                      />
                      <div
                        className="devlog-prose devlog-article-prose"
                        dangerouslySetInnerHTML={{ __html: split.afterHtml }}
                      />
                    </div>
                  );
                }
                return (
                  <div key={`md-${idx}`} className="space-y-2">
                    <div
                      className="devlog-prose devlog-article-prose"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                    {insertMidAdAfter && (
                      <AdSenseSlot
                        config={config}
                        placement="midArticle"
                        noteSlug={note.slug}
                        isPublished={note.status === 'published'}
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

      {/* Related Notes by Tags */}
      {relatedNotes.length > 0 && (
        <section className="mt-10 pt-8 border-t border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-display font-bold text-slate-900 dark:text-slate-100 mb-4">
            {en ? 'Related Notes by Topic' : 'Catatan Terkait Berdasarkan Topik'}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {relatedNotes.map((rel) => (
              <a
                key={rel.slug}
                href={buildNoteHref(rel.slug, config.site.baseUrl)}
                onClick={(e) => {
                  if (isPlainSpaClick(e)) {
                    e.preventDefault();
                    onOpenNote(rel.slug);
                  }
                }}
                className="text-left p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-blue-500/60 transition-colors flex flex-col justify-between"
              >
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                    {rel.tags.slice(0, 2).join(' · ')}
                  </p>
                  <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                    {rel.title}
                  </h3>
                </div>
                <span className="mt-3 text-xs font-medium text-blue-600 dark:text-blue-400 inline-flex items-center gap-1">
                  {en ? 'Read note' : 'Baca catatan'}
                  <Copy className="w-3 h-3 hidden" />
                </span>
              </a>
            ))}
          </div>
        </section>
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
