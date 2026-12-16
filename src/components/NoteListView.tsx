import { ArrowUpRight, ChevronLeft, ChevronRight, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isEnglishLang } from '../lib/i18n';
import { extractNoteThumbnail } from '../lib/markdown';
import {
  buildNoteHref,
  buildPageHref,
  buildTagHref,
  isPlainSpaClick,
  resolveSitePathPrefix,
  resolveTagHubDescription,
} from '../lib/seo';
import { useResolvedAutoHeroHeadline } from '../lib/heroAutoHeadline';
import { useResolvedHeroStyle } from '../lib/useHourlyHeroStyle';
import type { DevLogConfig, Note } from '../types/note';
import { HeroSection } from './HeroSection';

function NoteCardThumbnail({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;

  return (
    <div className="w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-800/60 shadow-2xs">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
      />
    </div>
  );
}

interface NoteListViewProps {
  config: DevLogConfig;
  notes: Note[];
  loading: boolean;
  isDark: boolean;
  selectedTag: string;
  onSelectTag: (tag: string) => void;
  onOpenNote: (slug: string) => void;
  backendLabel: string;
}

function getPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  if (current > 3) pages.push('ellipsis');
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (current < total - 2) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function NoteListView({
  config,
  notes,
  loading,
  isDark,
  selectedTag,
  onSelectTag,
  onOpenNote,
  backendLabel,
}: NoteListViewProps) {
  const [query, setQuery] = useState(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('q') || '';
  });
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [currentPage, setCurrentPage] = useState(() => {
    if (typeof window === 'undefined') return 1;
    const raw = Number(new URLSearchParams(window.location.search).get('page'));
    return Number.isFinite(raw) && raw >= 1 ? Math.floor(raw) : 1;
  });

  const en = isEnglishLang(config.site.language);
  const { activeHeadline: autoHeroHeadline } = useResolvedAutoHeroHeadline({
    enabled: config.site.heroTitleMode === 'auto-article-quote',
    interval: config.site.heroTitleRotationInterval || '1h',
    notes,
    en,
  });
  const pageSize = Math.max(2, config.site.notesPerPage || 5);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tagQ = q.replace(/^#+/, '');
    const list = notes.filter((n) => {
      if (
        selectedTag &&
        !n.tags.some((t) => t.toLowerCase() === selectedTag.toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      if (q.startsWith('#')) {
        return tagQ ? n.tags.some((t) => t.toLowerCase().includes(tagQ)) : true;
      }
      return (
        n.title.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) =>
      sortOrder === 'newest'
        ? b.updatedAt.localeCompare(a.updatedAt)
        : a.updatedAt.localeCompare(b.updatedAt)
    );
  }, [notes, selectedTag, query, sortOrder]);

  const popularTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const note of notes) {
      for (const tag of note.tags || []) {
        const clean = tag.trim();
        if (clean) counts.set(clean, (counts.get(clean) || 0) + 1);
      }
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([tag]) => tag);
  }, [notes]);

  const recentNoteSnippets = useMemo(
    () =>
      [...notes]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 2)
        .map((n) => ({
          title: n.title,
          slug: n.slug,
          tag: n.tags?.[0],
        })),
    [notes]
  );

  const feedSectionRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [hasUserScrolled, setHasUserScrolled] = useState(false);
  const hasUserScrolledRef = useRef(false);
  const [revealedSlugs, setRevealedSlugs] = useState<Set<string>>(() => new Set());
  const revealedSlugsRef = useRef<Set<string>>(revealedSlugs);
  revealedSlugsRef.current = revealedSlugs;
  const [activeFlowSlug, setActiveFlowSlug] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const handleScrollToFeed = () => {
    feedSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Reset ke halaman 1 hanya saat filter/pencarian/urutan berubah setelah mount
  const hasMountedRef = useRef(false);
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }
    setCurrentPage(1);
  }, [query, selectedTag, sortOrder, pageSize]);

  const totalPages = Math.max(1, Math.ceil(filteredNotes.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const paginatedNotes = filteredNotes.slice(startIdx, startIdx + pageSize);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Tetap statis saat first load; baru aktif "hidup mengalir" setelah user scroll
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;

    const updateActiveFlowCard = () => {
      if (prefersReducedMotion) {
        setActiveFlowSlug(null);
        return;
      }
      const focalY = window.innerHeight * 0.4;
      let bestSlug: string | null = null;
      let bestDist = Number.POSITIVE_INFINITY;

      cardRefs.current.forEach((el, slug) => {
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 40 || rect.top > window.innerHeight - 20) return;
        const centerY = rect.top + rect.height / 2;
        const dist = Math.abs(centerY - focalY);
        if (dist < bestDist) {
          bestDist = dist;
          bestSlug = slug;
        }
      });

      setActiveFlowSlug((prev) => (prev === bestSlug ? prev : bestSlug));
    };

    const activateFlowOnScroll = () => {
      if (window.scrollY > 10) {
        if (!hasUserScrolledRef.current) {
          hasUserScrolledRef.current = true;
          const visibleNow: string[] = [];
          cardRefs.current.forEach((el, slug) => {
            const rect = el.getBoundingClientRect();
            if (rect.top < window.innerHeight - 12) {
              visibleNow.push(slug);
            }
          });
          if (visibleNow.length > 0) {
            setRevealedSlugs((prev) => {
              const next = new Set(prev);
              for (const s of visibleNow) next.add(s);
              return next;
            });
          }
          setHasUserScrolled(true);
        }

        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(updateActiveFlowCard);
      }
    };

    window.addEventListener('scroll', activateFlowOnScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', activateFlowOnScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [prefersReducedMotion]);

  // Saat daftar hasil filter/halaman berubah setelah user scroll, pastikan kartu di viewport langsung tampil dan sisanya mengalir via IntersectionObserver
  useEffect(() => {
    if (!hasUserScrolled || prefersReducedMotion || typeof window === 'undefined') return;

    const visibleNow: string[] = [];
    cardRefs.current.forEach((el, slug) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight - 12 && !revealedSlugsRef.current.has(slug)) {
        visibleNow.push(slug);
      }
    });
    if (visibleNow.length > 0) {
      setRevealedSlugs((prev) => {
        const next = new Set(prev);
        for (const s of visibleNow) next.add(s);
        return next;
      });
    }

    if (typeof IntersectionObserver === 'undefined') {
      setRevealedSlugs(new Set(paginatedNotes.map((n) => n.slug)));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: string[] = [];
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight - 12) {
            const slug = (entry.target as HTMLElement).dataset.noteSlug;
            if (slug) {
              newlyVisible.push(slug);
              observer.unobserve(entry.target);
            }
          }
        }
        if (newlyVisible.length > 0) {
          setRevealedSlugs((prev) => {
            let changed = false;
            const next = new Set(prev);
            for (const s of newlyVisible) {
              if (!next.has(s)) {
                next.add(s);
                changed = true;
              }
            }
            return changed ? next : prev;
          });
        }
      },
      {
        threshold: 0.05,
        rootMargin: '0px 0px -20px 0px',
      }
    );

    cardRefs.current.forEach((el) => {
      const slug = el.dataset.noteSlug;
      if (slug && !revealedSlugsRef.current.has(slug) && !visibleNow.includes(slug)) {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [hasUserScrolled, prefersReducedMotion, paginatedNotes]);

  const buildListPageHref = (page: number): string => {
    const basePath = selectedTag.trim()
      ? buildTagHref(selectedTag, config.site.baseUrl)
      : `${resolveSitePathPrefix(config.site.baseUrl)}/`;
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    return `${basePath}${qs ? `?${qs}` : ''}`;
  };

  const goToPage = (page: number) => {
    const clamped = Math.max(1, Math.min(totalPages, page));
    setCurrentPage(clamped);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', buildListPageHref(clamped));
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resolvedKickerText =
    config.site.heroKicker.trim() ||
    `${backendLabel} · ${
      en
        ? 'Partial AES-GCM Encryption · Auto-SEO JSON-LD'
        : 'Enkripsi Parsial AES-GCM · Auto-SEO JSON-LD'
    }`;

  const effectiveHeroStyle = useResolvedHeroStyle(config.site.heroStyle || 'default');
  const isIntegratedSearchHero = effectiveHeroStyle === 'gradient-backdrop-search';

  const searchToolbarContent = (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              en
                ? 'Search note titles, summaries, or #tag...'
                : 'Cari judul catatan, ringkasan, atau #tag...'
            }
            className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)] min-h-[42px]"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 min-h-[42px]">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mx-2 hidden sm:block" />
            <button
              type="button"
              onClick={() => setSortOrder('newest')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sortOrder === 'newest'
                  ? 'ml-accent-bg'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en ? 'Newest' : 'Terbaru'}
            </button>
            <button
              type="button"
              onClick={() => setSortOrder('oldest')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                sortOrder === 'oldest'
                  ? 'ml-accent-bg'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en ? 'Oldest' : 'Terlama'}
            </button>
          </div>
        </div>
      </div>

      {selectedTag && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span>
            {en ? 'Active topic filter:' : 'Filter topik aktif:'}{' '}
            <strong className="ml-accent-text">#{selectedTag}</strong>
          </span>
          <a
            href={buildPageHref('home', config.site.baseUrl)}
            onClick={(e) => {
              if (isPlainSpaClick(e)) {
                e.preventDefault();
                onSelectTag('');
              }
            }}
            className="font-medium underline underline-offset-4 hover:text-slate-900 dark:hover:text-white"
          >
            {en ? 'Show all notes' : 'Tampilkan semua catatan'}
          </a>
        </div>
      )}
    </div>
  );

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <HeroSection
        heroTitle={autoHeroHeadline?.text || config.site.heroTitle}
        heroTitleTargetSlug={autoHeroHeadline?.noteSlug}
        heroTitleTargetNoteTitle={autoHeroHeadline?.noteTitle}
        baseUrl={config.site.baseUrl}
        description={config.site.description}
        kickerText={resolvedKickerText}
        showKicker={config.site.showHeroKicker !== false}
        heroStyle={effectiveHeroStyle}
        heroFont={config.site.heroFont || 'auto'}
        heroHighlight={config.site.heroHighlight}
        heroAccentOverride={config.site.heroAccentOverride}
        heroBgImageUrl={config.site.heroBgImageUrl}
        paletteId={config.site.palette}
        isDark={isDark}
        language={config.site.language}
        authorName={config.site.author}
        popularTags={popularTags}
        selectedTag={selectedTag}
        onSelectTag={onSelectTag}
        totalNotesCount={notes.length}
        recentNoteTitles={recentNoteSnippets}
        onOpenNote={onOpenNote}
        onScrollToFeed={handleScrollToFeed}
        searchSlot={
          isIntegratedSearchHero ? (
            <div className="rounded-xl bg-white/95 dark:bg-slate-950/90 p-2.5 sm:p-3 shadow-sm border border-white/25 text-slate-900 dark:text-slate-100">
              {searchToolbarContent}
            </div>
          ) : undefined
        }
      />

      {!isIntegratedSearchHero && (
        <section
          aria-label={en ? 'Search and filter notes' : 'Pencarian dan filter catatan'}
          className="pb-6 mb-8 border-b border-slate-200 dark:border-slate-800"
        >
          {searchToolbarContent}
        </section>
      )}

      {/* Notes Feed */}
      <div ref={feedSectionRef} className="scroll-mt-20" />
      {selectedTag && (
        <section
          aria-label={en ? `Topic #${selectedTag}` : `Topik #${selectedTag}`}
          className="mb-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/75 dark:bg-slate-900/50 p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-white">
              {en ? `Topic: #${selectedTag}` : `Topik: #${selectedTag}`}
            </h2>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredNotes.length} {en ? (filteredNotes.length === 1 ? 'note' : 'notes') : 'catatan'}
            </span>
          </div>
          {(() => {
            const hubDesc = resolveTagHubDescription(config.site.tagDescriptions, selectedTag);
            if (!hubDesc) {
              return (
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  {filteredNotes.length > 0
                    ? en
                      ? `Curated collection of published articles tagged #${selectedTag} on ${config.site.title}.`
                      : `Kumpulan catatan terpublikasi dengan topik #${selectedTag} di ${config.site.title}.`
                    : en
                    ? `There are currently no published notes under #${selectedTag}.`
                    : `Saat ini belum ada catatan terpublikasi pada topik #${selectedTag}.`}
                </p>
              );
            }
            return (
              <div className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {hubDesc
                  .split(/\n{2,}|\n/)
                  .map((p) => p.trim())
                  .filter(Boolean)
                  .map((paragraph, pIdx) => (
                    <p key={pIdx}>{paragraph}</p>
                  ))}
              </div>
            );
          })()}
        </section>
      )}
      {loading && notes.length === 0 ? (
        <div className="space-y-4">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 animate-pulse"
            >
              <div className="h-6 w-2/3 bg-slate-200 dark:bg-slate-800 rounded mb-3" />
              <div className="h-4 w-full bg-slate-100 dark:bg-slate-800/70 rounded" />
            </div>
          ))}
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-10 text-center">
          <p className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            {en ? 'No matching notes found' : 'Tidak ada catatan yang cocok'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            {en
              ? 'Try changing your search keywords or resetting the active tag filter.'
              : 'Coba ubah kata kunci pencarian atau reset filter tag yang aktif.'}
          </p>
          {(query || selectedTag) && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                onSelectTag('');
              }}
              className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
            >
              {en ? 'Reset Filters' : 'Reset Filter'}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border-y border-slate-200 dark:border-slate-800">
            {paginatedNotes.map((note, idx) => {
              const thumbnailUrl = extractNoteThumbnail(note);
              const noteHref = buildNoteHref(note.slug, config.site.baseUrl);
              const flowEnabled = hasUserScrolled && !prefersReducedMotion;
              const isRevealed = !flowEnabled || revealedSlugs.has(note.slug);
              const isFlowActive = flowEnabled && activeFlowSlug === note.slug;

              return (
                <article
                  key={note.slug}
                  data-note-slug={note.slug}
                  ref={(el) => {
                    if (el) {
                      cardRefs.current.set(note.slug, el);
                    } else {
                      cardRefs.current.delete(note.slug);
                    }
                  }}
                  style={
                    flowEnabled && !isRevealed
                      ? { transitionDelay: `${Math.min(idx % 4, 3) * 45}ms` }
                      : undefined
                  }
                  className={`relative py-7 first:pt-6 last:pb-6 group ${
                    flowEnabled
                      ? 'transition-[opacity,transform,background-color] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] px-3 -mx-3 rounded-xl'
                      : ''
                  } ${
                    isRevealed ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-5'
                  } ${
                    isFlowActive
                      ? 'bg-[var(--ml-accent-soft)]/45 dark:bg-[var(--ml-accent-soft)]/35'
                      : ''
                  }`}
                >
                  {flowEnabled && (
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-0 top-6 bottom-6 w-[3px] rounded-full bg-[var(--ml-accent)] transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isFlowActive
                          ? 'opacity-100 scale-y-100'
                          : 'opacity-0 scale-y-50 group-hover:opacity-70 group-hover:scale-y-90'
                      }`}
                    />
                  )}
                  <a
                    href={noteHref}
                    onClick={(e) => {
                      if (isPlainSpaClick(e)) {
                        e.preventDefault();
                        onOpenNote(note.slug);
                      }
                    }}
                    className={`w-full text-left block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ml-accent)] rounded-lg ${
                      flowEnabled
                        ? 'transition-transform duration-300 ease-out group-hover:translate-x-1'
                        : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4 sm:gap-6">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-3">
                          <h2
                            className={`text-xl sm:text-2xl font-display font-bold tracking-tight transition-colors ${
                              isFlowActive
                                ? 'text-[var(--ml-accent-text)]'
                                : 'text-slate-900 dark:text-slate-50 group-hover:text-[var(--ml-accent-text)]'
                            }`}
                          >
                            {note.title}
                          </h2>
                          {!thumbnailUrl && (
                            <ArrowUpRight
                              className={`w-5 h-5 shrink-0 mt-1 transition-transform duration-300 ${
                                isFlowActive
                                  ? 'text-[var(--ml-accent-text)] translate-x-0.5 -translate-y-0.5'
                                  : 'text-slate-400 group-hover:text-[var(--ml-accent-text)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5'
                              }`}
                            />
                          )}
                        </div>

                        <p className="mt-2.5 text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl line-clamp-3">
                          {note.summary}
                        </p>
                      </div>

                      {thumbnailUrl && (
                        <NoteCardThumbnail src={thumbnailUrl} alt={note.title} />
                      )}
                    </div>
                  </a>
                </article>
              );
            })}
          </div>

          {/* Frontpage Pagination Navigation */}
          <nav
            aria-label={en ? 'Notes list pagination' : 'Paginasi daftar catatan'}
            className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4"
          >
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {en
                ? `Showing ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredNotes.length)} of ${filteredNotes.length} notes (Page ${safePage} of ${totalPages})`
                : `Menampilkan ${startIdx + 1}–${Math.min(startIdx + pageSize, filteredNotes.length)} dari ${filteredNotes.length} catatan (Halaman ${safePage} dari ${totalPages})`}
            </p>

            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              {safePage <= 1 ? (
                <span
                  aria-disabled="true"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 opacity-40 pointer-events-none whitespace-nowrap min-h-[40px]"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{en ? 'Previous' : 'Sebelumnya'}</span>
                </span>
              ) : (
                <a
                  href={buildListPageHref(safePage - 1)}
                  rel="prev"
                  onClick={(e) => {
                    if (isPlainSpaClick(e)) {
                      e.preventDefault();
                      goToPage(safePage - 1);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>{en ? 'Previous' : 'Sebelumnya'}</span>
                </a>
              )}

              {getPageNumbers(safePage, totalPages).map((item, idx) =>
                item === 'ellipsis' ? (
                  <span
                    key={`el-${idx}`}
                    className="px-2 text-xs text-slate-400 select-none"
                    aria-hidden="true"
                  >
                    …
                  </span>
                ) : (
                  <a
                    key={item}
                    href={buildListPageHref(item)}
                    aria-current={item === safePage ? 'page' : undefined}
                    onClick={(e) => {
                      if (isPlainSpaClick(e)) {
                        e.preventDefault();
                        goToPage(item);
                      }
                    }}
                    className={`inline-flex items-center justify-center min-w-[40px] min-h-[40px] px-3 py-2 text-xs font-semibold rounded-lg transition-colors tabular-nums ${
                      item === safePage
                        ? 'ml-accent-bg'
                        : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {item}
                  </a>
                )
              )}

              {safePage >= totalPages ? (
                <span
                  aria-disabled="true"
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 opacity-40 pointer-events-none whitespace-nowrap min-h-[40px]"
                >
                  <span>{en ? 'Next' : 'Berikutnya'}</span>
                  <ChevronRight className="w-4 h-4" />
                </span>
              ) : (
                <a
                  href={buildListPageHref(safePage + 1)}
                  rel="next"
                  onClick={(e) => {
                    if (isPlainSpaClick(e)) {
                      e.preventDefault();
                      goToPage(safePage + 1);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <span>{en ? 'Next' : 'Berikutnya'}</span>
                  <ChevronRight className="w-4 h-4" />
                </a>
              )}
            </div>
          </nav>
        </>
      )}
    </main>
  );
}
