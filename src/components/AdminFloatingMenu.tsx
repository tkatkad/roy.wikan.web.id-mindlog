import { BarChart3, ChevronDown, Edit3, FileText, MessageSquareText, Settings } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ParentMenuPaletteSet } from '../lib/heroThemes';
import type { AdminTab } from './AdminDashboard';

interface AdminFloatingMenuProps {
  tab: AdminTab;
  onSelectTab: (tab: AdminTab) => void;
  notesCount: number;
  isEditingNote: boolean;
  en: boolean;
  paletteColors: ParentMenuPaletteSet;
}

export function AdminFloatingMenu({
  tab,
  onSelectTab,
  notesCount,
  isEditingNote,
  en,
  paletteColors,
}: AdminFloatingMenuProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const inlineNavRef = useRef<HTMLElement | null>(null);
  const floatingNavRef = useRef<HTMLElement | null>(null);

  const [isFloating, setIsFloating] = useState(false);
  const [dockHidden, setDockHidden] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(64);
  const [measuredHeight, setMeasuredHeight] = useState<number>(56);

  const lastScrollYRef = useRef(0);
  const hideTimerRef = useRef<number | null>(null);
  const isHoveredRef = useRef(false);
  const isFocusedRef = useRef(false);
  const isFloatingRef = useRef(false);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(
    (delayMs = 3600) => {
      clearHideTimer();
      hideTimerRef.current = window.setTimeout(() => {
        if (isFloatingRef.current && !isHoveredRef.current && !isFocusedRef.current) {
          setDockHidden(true);
        }
      }, delayMs);
    },
    [clearHideTimer]
  );

  // Measure inline bar height so transitioning to fixed floating causes zero layout jump
  useEffect(() => {
    const updateMetrics = () => {
      const hdr = document.querySelector('header');
      if (hdr) {
        const h = Math.round(hdr.getBoundingClientRect().height);
        if (h > 0) setHeaderHeight(h);
      }
      if (!isFloatingRef.current && inlineNavRef.current) {
        const navH = Math.round(inlineNavRef.current.getBoundingClientRect().height);
        if (navH > 0) setMeasuredHeight(navH);
      }
    };

    updateMetrics();
    window.addEventListener('resize', updateMetrics, { passive: true });
    return () => window.removeEventListener('resize', updateMetrics);
  }, [tab, notesCount]);

  // Scroll & focus listeners for sticky-floating + intelligent auto-hide
  useEffect(() => {
    lastScrollYRef.current = window.scrollY;
    let rafId: number | null = null;

    const evaluateScroll = () => {
      rafId = null;
      const anchor = anchorRef.current;
      if (!anchor) return;

      const hdr = document.querySelector('header');
      const currentHeaderH = hdr ? Math.round(hdr.getBoundingClientRect().height) : 64;
      setHeaderHeight(currentHeaderH);

      const rect = anchor.getBoundingClientRect();
      const scrollY = window.scrollY;
      const delta = scrollY - lastScrollYRef.current;
      lastScrollYRef.current = scrollY;

      const shouldFloat = scrollY > 36 && rect.top < currentHeaderH + 4;

      if (!shouldFloat) {
        if (isFloatingRef.current) {
          isFloatingRef.current = false;
          setIsFloating(false);
        }
        clearHideTimer();
        setDockHidden(false);
        return;
      }

      if (!isFloatingRef.current) {
        isFloatingRef.current = true;
        setIsFloating(true);
        // Entering floating mode from downward scroll -> immediately tuck away smoothly
        if (delta >= 0 && !isHoveredRef.current && !isFocusedRef.current) {
          setDockHidden(true);
        } else {
          setDockHidden(false);
          scheduleAutoHide(3200);
        }
        return;
      }

      // Already floating: respond to scroll direction
      if (delta > 6 && !isHoveredRef.current && !isFocusedRef.current) {
        clearHideTimer();
        setDockHidden(true);
      } else if (delta < -6) {
        setDockHidden(false);
        scheduleAutoHide(3600);
      }
    };

    const onScroll = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(evaluateScroll);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      if (!isFloatingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (floatingNavRef.current?.contains(target)) return;
      const tag = target.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target.isContentEditable
      ) {
        clearHideTimer();
        setDockHidden(true);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    document.addEventListener('focusin', onFocusIn);
    return () => {
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('focusin', onFocusIn);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      clearHideTimer();
    };
  }, [clearHideTimer, scheduleAutoHide]);

  const items = useMemo(
    () => [
      {
        id: 'notes' as const,
        fullLabel: en ? `Notes (${notesCount})` : `Daftar Catatan (${notesCount})`,
        shortLabel: en ? `Notes (${notesCount})` : `Catatan (${notesCount})`,
        microLabel: en ? `Notes (${notesCount})` : `Catatan (${notesCount})`,
        subtitle: en ? 'Browse, search & manage posts' : 'Cari, filter & kelola artikel',
        icon: FileText,
        badge: notesCount,
        colors: paletteColors.notes,
      },
      {
        id: 'editor' as const,
        fullLabel: isEditingNote
          ? en
            ? 'Edit Note'
            : 'Edit Catatan'
          : en
          ? 'Write New'
          : 'Tulis Baru',
        shortLabel: isEditingNote ? (en ? 'Edit' : 'Sunting') : en ? 'Write New' : 'Tulis Baru',
        microLabel: isEditingNote ? (en ? 'Edit' : 'Edit') : en ? 'New' : 'Tulis Baru',
        subtitle: isEditingNote
          ? en
            ? 'Editing selected article'
            : 'Sedang menyunting artikel'
          : en
          ? 'Write & format new article'
          : 'Tulis & terbitkan artikel baru',
        icon: Edit3,
        badge: null as number | null,
        colors: paletteColors.editor,
      },
      {
        id: 'stats' as const,
        fullLabel: en ? 'Statistics' : 'Statistik',
        shortLabel: en ? 'Stats' : 'Statistik',
        microLabel: en ? 'Stats' : 'Stats',
        subtitle: en ? 'Human readers & bot crawlers' : 'Pembaca & log crawler bot',
        icon: BarChart3,
        badge: null as number | null,
        colors: paletteColors.stats,
      },
      {
        id: 'comments' as const,
        fullLabel: en ? 'Comments' : 'Komentar',
        shortLabel: en ? 'Comments' : 'Komentar',
        microLabel: en ? 'Comments' : 'Komentar',
        subtitle: en ? 'Moderation, SEO filter & Turnstile' : 'Moderasi, filter SEO & Turnstile',
        icon: MessageSquareText,
        badge: null as number | null,
        colors: paletteColors.comments,
      },
      {
        id: 'settings' as const,
        fullLabel: en ? 'Appearance & Config' : 'Tampilan & Config',
        shortLabel: en ? 'Config' : 'Tampilan',
        microLabel: en ? 'Config' : 'Config',
        subtitle: en ? 'Palette, hero, brand & SEO' : 'Palet warna, hero & pengaturan',
        icon: Settings,
        badge: null as number | null,
        colors: paletteColors.settings,
      },
    ],
    [en, isEditingNote, notesCount, paletteColors]
  );

  const activeItem = items.find((item) => item.id === tab) || items[0];

  const handleSelect = (nextTab: AdminTab) => {
    onSelectTab(nextTab);
    if (isFloatingRef.current) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const revealFloatingDock = () => {
    setDockHidden(false);
    scheduleAutoHide(4200);
  };

  return (
    <div
      ref={anchorRef}
      className="relative w-full mb-5 sm:mb-6"
      style={isFloating ? { minHeight: `${measuredHeight}px` } : undefined}
    >
      {/* Inline Compact Bar (when near top of workspace) */}
      {!isFloating && (
        <nav
          ref={inlineNavRef}
          aria-label={en ? 'Workspace Main Menu' : 'Menu Induk Ruang Editorial'}
          className="flex sm:grid sm:grid-cols-5 items-center gap-1.5 sm:gap-2.5 lg:gap-3 w-full"
        >
          {items.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                title={`${item.fullLabel} — ${item.subtitle}`}
                aria-label={`${item.fullLabel} — ${item.subtitle}`}
                aria-current={active ? 'page' : undefined}
                style={{
                  ['--menu-bg' as string]: item.colors.bg,
                  ['--menu-hover' as string]: item.colors.hoverBg,
                  color: item.colors.text,
                  borderColor: item.colors.border,
                }}
                className={`group relative flex items-center rounded-xl border transition-all duration-150 bg-[var(--menu-bg)] hover:bg-[var(--menu-hover)] min-h-[46px] sm:min-h-[50px] lg:min-h-[54px] ${
                  active
                    ? 'flex-1 sm:flex-initial justify-start px-3 sm:px-3.5 gap-2 sm:gap-2.5 ring-2 ring-offset-2 ring-offset-white dark:ring-offset-slate-950 ring-slate-900 dark:ring-white shadow-md opacity-100'
                    : 'w-11 sm:w-auto shrink-0 justify-center sm:justify-start px-0 sm:px-3 lg:px-3.5 sm:gap-2.5 opacity-[0.88] hover:opacity-100 hover:-translate-y-0.5 hover:shadow-sm'
                }`}
              >
                <span
                  className="relative w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                  style={{ backgroundColor: item.colors.iconBg }}
                >
                  <Icon className="w-4 h-4" />
                  {!active && item.badge !== null && (
                    <span className="sm:hidden absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[10px] font-bold leading-none flex items-center justify-center shadow-xs">
                      {item.badge}
                    </span>
                  )}
                </span>

                {/* Mobile (<640px): only show micro text for the active item; inactive items are crisp icon tiles */}
                <span
                  className={`min-w-0 text-left ${
                    active ? 'block sm:hidden' : 'hidden'
                  }`}
                >
                  <span className="block text-xs font-display font-bold leading-tight truncate">
                    {item.microLabel}
                  </span>
                </span>

                {/* Tablet (640px-1023px): short text for all 4 */}
                <span className="hidden sm:block lg:hidden min-w-0 text-left flex-1">
                  <span className="block text-xs font-display font-bold leading-tight truncate">
                    {item.shortLabel}
                  </span>
                </span>

                {/* Desktop (>=1024px): full concise menu text */}
                <span className="hidden lg:block min-w-0 text-left flex-1">
                  <span className="block text-[13px] font-display font-bold leading-tight truncate">
                    {item.fullLabel}
                  </span>
                </span>

                {active && (
                  <span
                    aria-hidden="true"
                    className="hidden sm:block absolute bottom-1 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full"
                    style={{ backgroundColor: item.colors.activeIndicator }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Sticky Floating Auto-Hide Dock (when scrolled down past header) */}
      {isFloating && (
        <>
          <nav
            ref={floatingNavRef}
            aria-label={en ? 'Floating Workspace Menu' : 'Menu Mengambang Ruang Editorial'}
            aria-hidden={dockHidden}
            onMouseEnter={() => {
              isHoveredRef.current = true;
              clearHideTimer();
              setDockHidden(false);
            }}
            onMouseLeave={() => {
              isHoveredRef.current = false;
              scheduleAutoHide(1600);
            }}
            onFocus={() => {
              isFocusedRef.current = true;
              clearHideTimer();
              setDockHidden(false);
            }}
            onBlur={(e) => {
              if (!floatingNavRef.current?.contains(e.relatedTarget as Node | null)) {
                isFocusedRef.current = false;
                scheduleAutoHide(1800);
              }
            }}
            style={{ top: `${headerHeight + 8}px` }}
            className={`fixed left-1/2 -translate-x-1/2 z-30 w-fit max-w-[calc(100vw-1rem)] rounded-2xl p-1.5 backdrop-blur-md bg-white/90 dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/85 shadow-xl shadow-slate-900/12 dark:shadow-black/45 transition-all duration-200 ease-out flex items-center gap-1.5 ${
              dockHidden
                ? '-translate-y-4 opacity-0 scale-[0.97] pointer-events-none'
                : 'translate-y-0 opacity-100 scale-100'
            }`}
          >
            {items.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  tabIndex={dockHidden ? -1 : 0}
                  onClick={() => handleSelect(item.id)}
                  title={`${item.fullLabel} — ${item.subtitle}`}
                  aria-label={`${item.fullLabel} — ${item.subtitle}`}
                  aria-current={active ? 'page' : undefined}
                  style={{
                    ['--menu-bg' as string]: item.colors.bg,
                    ['--menu-hover' as string]: item.colors.hoverBg,
                    color: item.colors.text,
                    borderColor: item.colors.border,
                  }}
                  className={`group relative flex items-center rounded-xl border transition-all duration-150 bg-[var(--menu-bg)] hover:bg-[var(--menu-hover)] h-10 ${
                    active
                      ? 'px-2.5 sm:px-3 gap-2 ring-2 ring-slate-900 dark:ring-white shadow-sm opacity-100'
                      : 'w-10 sm:w-auto justify-center sm:justify-start px-0 sm:px-2.5 sm:gap-1.5 opacity-90 hover:opacity-100'
                  }`}
                >
                  <span
                    className="relative w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
                    style={{ backgroundColor: item.colors.iconBg }}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {!active && item.badge !== null && (
                      <span className="sm:hidden absolute -top-1.5 -right-1.5 min-w-[15px] h-[15px] px-1 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900 text-[9px] font-bold leading-none flex items-center justify-center">
                        {item.badge}
                      </span>
                    )}
                  </span>

                  {/* Mobile (<640px): active tab shows micro text, inactive tabs are pure icon tiles */}
                  <span
                    className={`${
                      active ? 'inline sm:hidden' : 'hidden'
                    } text-xs font-display font-bold whitespace-nowrap pr-0.5`}
                  >
                    {item.microLabel}
                  </span>

                  {/* Tablet & Desktop (>=640px): compact short menu text */}
                  <span className="hidden sm:inline text-xs font-display font-bold whitespace-nowrap">
                    {item.shortLabel}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Discreet Peek Handle when Auto-Hidden */}
          {dockHidden && (
            <button
              type="button"
              onMouseEnter={revealFloatingDock}
              onClick={revealFloatingDock}
              style={{ top: `${headerHeight + 2}px` }}
              aria-label={en ? 'Show workspace menu dock' : 'Tampilkan menu utama workspace'}
              title={en ? 'Show 5 workspace tabs' : 'Tampilkan 5 menu utama'}
              className="fixed left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 h-6 px-2.5 rounded-full backdrop-blur-md bg-white/88 dark:bg-slate-900/88 border border-slate-200/85 dark:border-slate-700/80 shadow-md text-[11px] font-display font-semibold text-slate-700 dark:text-slate-200 opacity-80 hover:opacity-100 hover:scale-105 transition-all"
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: activeItem.colors.bg }}
              />
              <span>{activeItem.shortLabel}</span>
              <ChevronDown className="w-3 h-3 opacity-75" />
            </button>
          )}
        </>
      )}
    </div>
  );
}
