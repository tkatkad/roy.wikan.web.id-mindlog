import { ArrowUp, ArrowUpRight, ChevronDown, ChevronUp, Hash, Lock, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isEnglishLang } from '../lib/i18n';
import { buildNoteHref, isPlainSpaClick, resolveSitePathPrefix } from '../lib/seo';
import type { Note, SiteLanguage } from '../types/note';

interface TagArchiveViewProps {
  notes: Note[];
  language?: SiteLanguage;
  baseUrl?: string;
  onOpenNote: (slug: string) => void;
  onFilterByTag: (tag: string) => void;
}

interface TagGroupEntry {
  tag: string;
  anchorId: string;
  initial: string;
  items: Note[];
}

const NOTES_PER_CARD = 5;
const ALPHABET_INDEX = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')];

function toTagSlug(raw: string): string {
  const clean = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  return clean || 'topic';
}

function getTagInitial(raw: string): string {
  const normalized = raw
    .trim()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const match = normalized.match(/[A-Z0-9]/);
  if (!match) return '#';
  const ch = match[0];
  return /[A-Z]/.test(ch) ? ch : '#';
}

export function TagArchiveView({
  notes,
  language = 'id-ID',
  baseUrl,
  onOpenNote,
  onFilterByTag,
}: TagArchiveViewProps) {
  const en = isEnglishLang(language);
  const pathPrefix = resolveSitePathPrefix(baseUrl);

  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'popular' | 'az'>('popular');
  const [expandedTags, setExpandedTags] = useState<Set<string>>(() => new Set());
  const [highlightedTag, setHighlightedTag] = useState<string | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  const allGroups = useMemo<TagGroupEntry[]>(() => {
    const map = new Map<string, Note[]>();
    for (const note of notes) {
      const tags = note.tags.length > 0 ? note.tags : [en ? 'untagged' : 'tanpa-tag'];
      const seenInNote = new Set<string>();
      for (const rawTag of tags) {
        const cleanTag = rawTag.trim();
        if (!cleanTag || seenInNote.has(cleanTag)) continue;
        seenInNote.add(cleanTag);
        const list = map.get(cleanTag) || [];
        list.push(note);
        map.set(cleanTag, list);
      }
    }

    const usedIds = new Set<string>();
    const entries = Array.from(map.entries()).map(([tag, items]) => {
      const sortedNotes = [...items].sort((a, b) =>
        (b.updatedAt || '').localeCompare(a.updatedAt || '')
      );
      const baseSlug = `tag-${toTagSlug(tag)}`;
      let anchorId = baseSlug;
      let suffix = 2;
      while (usedIds.has(anchorId)) {
        anchorId = `${baseSlug}-${suffix++}`;
      }
      usedIds.add(anchorId);
      return {
        tag,
        anchorId,
        initial: getTagInitial(tag),
        items: sortedNotes,
      };
    });

    return entries.sort(
      (a, b) => b.items.length - a.items.length || a.tag.localeCompare(b.tag)
    );
  }, [notes, en]);

  const topTopics = useMemo(() => allGroups.slice(0, 12), [allGroups]);

  const displayedGroups = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^#+/, '');

    const filtered = !q
      ? allGroups
      : allGroups
          .map((group) => {
            const tagMatches = group.tag.toLowerCase().includes(q);
            const matchingNotes = group.items.filter(
              (n) =>
                n.title.toLowerCase().includes(q) ||
                n.summary.toLowerCase().includes(q)
            );
            if (!tagMatches && matchingNotes.length === 0) return null;
            return {
              ...group,
              items: tagMatches && matchingNotes.length === 0 ? group.items : matchingNotes.length > 0 && !tagMatches ? matchingNotes : group.items,
            };
          })
          .filter((item): item is TagGroupEntry => item !== null);

    if (sortBy === 'az') {
      return [...filtered].sort((a, b) => a.tag.localeCompare(b.tag));
    }
    return [...filtered].sort(
      (a, b) => b.items.length - a.items.length || a.tag.localeCompare(b.tag)
    );
  }, [allGroups, query, sortBy]);

  const firstAnchorByLetter = useMemo(() => {
    const map = new Map<string, { anchorId: string; tag: string }>();
    const azOrder = [...displayedGroups].sort((a, b) => a.tag.localeCompare(b.tag));
    for (const entry of azOrder) {
      if (!map.has(entry.initial)) {
        map.set(entry.initial, { anchorId: entry.anchorId, tag: entry.tag });
      }
    }
    return map;
  }, [displayedGroups]);

  const jumpToTagCard = (anchorId: string, tag: string) => {
    setHighlightedTag(tag);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedTag(null);
    }, 1800);

    if (typeof document !== 'undefined') {
      const el = document.getElementById(anchorId);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const toggleExpandTag = (tag: string) => {
    setExpandedTags((prev) => {
      const next = new Set(prev);
      if (next.has(tag)) {
        next.delete(tag);
      } else {
        next.add(tag);
      }
      return next;
    });
  };

  const hasActiveSearch = query.trim().length > 0;

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <header className="mb-6 pb-6 border-b border-slate-200 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
          {en
            ? `Topic Index · ${allGroups.length} Active Tags · ${notes.length} Published Notes`
            : `Indeks Topik · ${allGroups.length} Tag Aktif · ${notes.length} Catatan Publik`}
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-slate-900 dark:text-white">
          {en ? 'Notes Archive by Tag' : 'Arsip Catatan Berdasarkan Tag'}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
          {en
            ? 'Browse every topic across the archive, jump straight to popular or alphabetical sections, or open a dedicated topic feed.'
            : 'Telusuri seluruh topik di dalam arsip, lompat cepat ke tag populer atau indeks abjad, atau buka feed khusus per topik.'}
        </p>
      </header>

      {allGroups.length > 0 && (
        <section
          aria-label={en ? 'Tag directory controls' : 'Kontrol navigasi direktori tag'}
          className="mb-8 space-y-4"
        >
          {/* Search & Sort Controls */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label={en ? 'Search tags or article titles' : 'Cari tag atau judul artikel'}
                placeholder={
                  en
                    ? 'Filter tags or article titles...'
                    : 'Cari nama tag atau judul artikel...'
                }
                className="w-full pl-10 pr-9 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)] min-h-[42px]"
              />
              {hasActiveSearch && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label={en ? 'Clear filter' : 'Hapus pencarian'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 min-h-[42px] shrink-0 self-start sm:self-auto">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mx-2 hidden sm:block" />
              <button
                type="button"
                onClick={() => setSortBy('popular')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sortBy === 'popular'
                    ? 'ml-accent-bg'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {en ? 'Most Notes' : 'Terbanyak'}
              </button>
              <button
                type="button"
                onClick={() => setSortBy('az')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  sortBy === 'az'
                    ? 'ml-accent-bg'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                A–Z
              </button>
            </div>
          </div>

          {/* Popular Topics Quick-Jump Strip */}
          {!hasActiveSearch && topTopics.length >= 2 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                {en ? 'Top Topics:' : 'Topik Utama:'}
              </span>
              {topTopics.map((topic) => (
                <a
                  key={`jump-${topic.tag}`}
                  href={`#${topic.anchorId}`}
                  onClick={(e) => {
                    if (isPlainSpaClick(e)) {
                      e.preventDefault();
                      jumpToTagCard(topic.anchorId, topic.tag);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/70 text-slate-700 dark:text-slate-300 hover:border-[var(--ml-accent)] hover:text-[var(--ml-accent-text)] transition-colors"
                >
                  <span>#{topic.tag}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {topic.items.length}
                  </span>
                </a>
              ))}
            </div>
          )}

          {/* Alphabetical Quick-Jump Index Bar */}
          {allGroups.length >= 4 && displayedGroups.length > 0 && (
            <nav
              aria-label={en ? 'Alphabetical tag index' : 'Indeks abjad tag'}
              className="flex flex-wrap items-center gap-1 pt-2 border-t border-slate-100 dark:border-slate-800/80"
            >
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1.5">
                {en ? 'Jump:' : 'Lompat:'}
              </span>
              {ALPHABET_INDEX.map((letter) => {
                const target = firstAnchorByLetter.get(letter);
                if (!target) {
                  return (
                    <span
                      key={letter}
                      aria-hidden="true"
                      className="inline-flex items-center justify-center w-6 h-6 text-[11px] font-mono text-slate-300 dark:text-slate-700 select-none"
                    >
                      {letter}
                    </span>
                  );
                }
                return (
                  <a
                    key={letter}
                    href={`#${target.anchorId}`}
                    onClick={(e) => {
                      if (isPlainSpaClick(e)) {
                        e.preventDefault();
                        jumpToTagCard(target.anchorId, target.tag);
                      }
                    }}
                    title={
                      en
                        ? `Jump to tags starting with ${letter}`
                        : `Lompat ke tag berawalan ${letter}`
                    }
                    className="inline-flex items-center justify-center w-6 h-6 text-[11px] font-mono font-semibold rounded text-slate-700 dark:text-slate-200 hover:bg-[var(--ml-accent-soft)] hover:text-[var(--ml-accent-text)] transition-colors"
                  >
                    {letter}
                  </a>
                );
              })}
            </nav>
          )}

          {hasActiveSearch && (
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {en
                ? `Showing ${displayedGroups.length} of ${allGroups.length} matching ${allGroups.length === 1 ? 'tag' : 'tags'}.`
                : `Menampilkan ${displayedGroups.length} dari ${allGroups.length} tag yang cocok.`}
            </p>
          )}
        </section>
      )}

      {allGroups.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {en ? 'No published notes yet.' : 'Belum ada catatan yang dipublikasikan.'}
        </p>
      ) : displayedGroups.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-10 text-center">
          <p className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            {en ? 'No matching tags or notes' : 'Tidak ada tag atau catatan yang cocok'}
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
            {en
              ? 'Try another keyword or clear the search filter to see all active topics.'
              : 'Coba kata kunci lain atau bersihkan pencarian untuk menampilkan semua topik.'}
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="mt-4 px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity"
          >
            {en ? 'Show All Tags' : 'Tampilkan Semua Tag'}
          </button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {displayedGroups.map(({ tag, anchorId, items }) => {
              const isExpanded = hasActiveSearch || expandedTags.has(tag);
              const visibleItems = isExpanded ? items : items.slice(0, NOTES_PER_CARD);
              const hiddenCount = Math.max(0, items.length - NOTES_PER_CARD);
              const isHighlighted = highlightedTag === tag;
              const tagFeedHref = `${pathPrefix}/?tag=${encodeURIComponent(tag)}`;

              return (
                <section
                  key={tag}
                  id={anchorId}
                  className={`scroll-mt-24 p-5 rounded-xl border bg-white dark:bg-slate-900/60 flex flex-col justify-between transition-all duration-300 ${
                    isHighlighted
                      ? 'border-[var(--ml-accent)] ring-2 ring-[var(--ml-accent)]/30 shadow-sm'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
                      <a
                        href={tagFeedHref}
                        onClick={(e) => {
                          if (isPlainSpaClick(e)) {
                            e.preventDefault();
                            onFilterByTag(tag);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-base font-display font-bold text-slate-900 dark:text-white hover:text-[var(--ml-accent-text)] transition-colors min-w-0"
                      >
                        <Hash className="w-4 h-4 ml-accent-text shrink-0" />
                        <span className="truncate">{tag}</span>
                      </a>
                      <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                        {en
                          ? `${items.length} ${items.length === 1 ? 'note' : 'notes'}`
                          : `${items.length} catatan`}
                      </span>
                    </div>

                    <ul className="space-y-2.5">
                      {visibleItems.map((note) => (
                        <li key={`${tag}-${note.slug}`}>
                          <a
                            href={buildNoteHref(note.slug, baseUrl)}
                            onClick={(e) => {
                              if (isPlainSpaClick(e)) {
                                e.preventDefault();
                                onOpenNote(note.slug);
                              }
                            }}
                            className="w-full text-left flex items-start justify-between gap-2 text-sm text-slate-700 dark:text-slate-300 hover:text-[var(--ml-accent-text)] transition-colors"
                          >
                            <span className="line-clamp-1">{note.title}</span>
                            <span className="inline-flex items-center gap-1 shrink-0 text-slate-400">
                              {note.hasLockedBlocks && (
                                <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                              )}
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {!hasActiveSearch && items.length > NOTES_PER_CARD && (
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => toggleExpandTag(tag)}
                        className="inline-flex items-center gap-1 font-medium text-slate-600 dark:text-slate-300 hover:text-[var(--ml-accent-text)] transition-colors"
                      >
                        {expandedTags.has(tag) ? (
                          <>
                            <ChevronUp className="w-3.5 h-3.5" />
                            <span>{en ? 'Show fewer' : 'Ringkas daftar'}</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-3.5 h-3.5" />
                            <span>
                              {en
                                ? `Show +${hiddenCount} more`
                                : `Lihat +${hiddenCount} lainnya`}
                            </span>
                          </>
                        )}
                      </button>

                      <a
                        href={tagFeedHref}
                        onClick={(e) => {
                          if (isPlainSpaClick(e)) {
                            e.preventDefault();
                            onFilterByTag(tag);
                          }
                        }}
                        className="inline-flex items-center gap-1 font-medium ml-accent-text hover:underline underline-offset-4"
                      >
                        <span>{en ? 'Open topic feed' : 'Buka feed topik'}</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </a>
                    </div>
                  )}
                </section>
              );
            })}
          </div>

          {displayedGroups.length >= 6 && (
            <div className="mt-8 flex justify-end">
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-[var(--ml-accent-text)] hover:border-[var(--ml-accent)] transition-colors"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>{en ? 'Back to top' : 'Kembali ke atas'}</span>
              </button>
            </div>
          )}
        </>
      )}
    </main>
  );
}
