import { Check, Menu, Monitor, Moon, RotateCcw, Smartphone, Sun, Type } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { generateHarmonizedHeroPalette } from '../lib/heroThemes';
import { isEnglishLang } from '../lib/i18n';
import {
  LOGO_FONT_OPTIONS,
  LOGO_SLOGAN_FONT_OPTIONS,
  LOGO_SLOGAN_LAYOUT_OPTIONS,
  LOGO_WORDMARK_MODE_OPTIONS,
  extractLogoMonogram,
} from '../lib/logoThemes';
import { LOGO_STYLE_OPTIONS, THEME_PALETTES } from '../lib/palettes';
import type {
  DevLogConfig,
  LogoFontId,
  LogoSloganFontId,
  LogoSloganLayoutId,
  LogoStyleMode,
  LogoWordmarkMode,
} from '../types/note';
import { BrandLogo } from './BrandLogo';

interface LogoCustomizerProps {
  site: DevLogConfig['site'];
  isDark: boolean;
  compact?: boolean;
  standalone?: boolean;
  onUpdateLogo: (
    patch: Partial<
      Pick<
        DevLogConfig['site'],
        | 'logoStyle'
        | 'logoFont'
        | 'logoSlogan'
        | 'logoSloganLayout'
        | 'logoSloganFont'
        | 'logoWordmarkMode'
      >
    >,
    immediateRemote?: boolean
  ) => void;
}

function LogoStyleMiniDiagram({
  styleId,
  primary,
  secondary,
  monogram,
}: {
  styleId: LogoStyleMode;
  primary: string;
  secondary: string;
  monogram: string;
}) {
  switch (styleId) {
    case 'modern-tech':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect x="4" y="10" width="14" height="14" rx="4" fill={primary} />
          <rect x="23" y="13" width="38" height="8" rx="2" fill="currentColor" fillOpacity="0.88" />
          <circle cx="66" cy="19" r="3" fill={secondary} />
        </svg>
      );
    case 'monogram-emblem':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect x="4" y="8" width="22" height="22" rx="6" fill={primary} />
          <text
            x="15"
            y="22"
            textAnchor="middle"
            fontSize="9"
            fontWeight="800"
            fill="#ffffff"
            fontFamily="sans-serif"
          >
            {monogram}
          </text>
          <rect x="31" y="13" width="44" height="7" rx="2" fill="currentColor" fillOpacity="0.88" />
          <rect x="31" y="23" width="26" height="3" rx="1.5" fill={secondary} fillOpacity="0.8" />
        </svg>
      );
    case 'editorial-split-rule':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <line x1="4" y1="8" x2="74" y2="8" stroke={primary} strokeWidth="2" />
          <rect x="4" y="14" width="54" height="9" rx="1.5" fill="currentColor" fillOpacity="0.88" />
          <line x1="4" y1="29" x2="74" y2="29" stroke={secondary} strokeOpacity="0.55" strokeWidth="1.2" />
        </svg>
      );
    case 'boxed-stamp':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect x="7" y="10" width="66" height="20" rx="2.5" fill={secondary} />
          <rect
            x="4"
            y="7"
            width="66"
            height="20"
            rx="2.5"
            fill="var(--ml-canvas, #ffffff)"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <rect x="10" y="14" width="5" height="5" fill={primary} />
          <rect x="19" y="13.5" width="42" height="7" rx="1.5" fill="currentColor" fillOpacity="0.9" />
        </svg>
      );
    case 'pill-soft-emblem':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect
            x="4"
            y="8"
            width="74"
            height="22"
            rx="7"
            fill={primary}
            fillOpacity="0.12"
            stroke={primary}
            strokeOpacity="0.35"
          />
          <circle cx="15" cy="19" r="5" stroke={primary} strokeWidth="2.2" />
          <circle cx="15" cy="19" r="2" fill={secondary} />
          <rect x="25" y="15.5" width="44" height="7" rx="2" fill="currentColor" fillOpacity="0.85" />
        </svg>
      );
    case 'terminal-badge':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect
            x="4"
            y="8"
            width="76"
            height="22"
            rx="5"
            fill={primary}
            fillOpacity="0.1"
            stroke={primary}
            strokeOpacity="0.45"
          />
          <path d="M11 15L15 19L11 23" stroke={primary} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="17" y1="23" x2="22" y2="23" stroke={primary} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="27" y="16" width="38" height="6" rx="1.5" fill="currentColor" fillOpacity="0.82" />
          <rect x="69" y="14" width="4" height="10" rx="1" fill={secondary} />
        </svg>
      );
    case 'saas-gradient':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="mlGradLogoCard" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={primary} />
              <stop offset="100%" stopColor={secondary} />
            </linearGradient>
          </defs>
          <rect x="4" y="9" width="15" height="15" rx="4.5" fill="url(#mlGradLogoCard)" />
          <rect x="24" y="12" width="52" height="8" rx="2" fill="url(#mlGradLogoCard)" />
          <line x1="24" y1="26" x2="76" y2="26" stroke="url(#mlGradLogoCard)" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'editorial-minimalist':
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <circle cx="9" cy="17" r="4" fill={primary} />
          <rect x="18" y="13" width="50" height="8" rx="2" fill="currentColor" fillOpacity="0.88" />
          <line x1="4" y1="28" x2="64" y2="28" stroke={secondary} strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'auto':
    default:
      return (
        <svg viewBox="0 0 88 38" className="w-full h-9" fill="none" aria-hidden="true">
          <rect x="4" y="9" width="14" height="14" rx="3.5" fill={primary} fillOpacity="0.22" stroke={primary} strokeWidth="1.5" />
          <circle cx="11" cy="16" r="2.8" fill={secondary} />
          <rect x="23" y="12.5" width="44" height="7" rx="2" fill="currentColor" fillOpacity="0.85" />
          <rect x="23" y="23" width="32" height="3" rx="1.5" fill="currentColor" fillOpacity="0.32" />
        </svg>
      );
  }
}

function SloganLayoutMiniDiagram({
  layoutId,
  primary,
  secondary,
}: {
  layoutId: LogoSloganLayoutId;
  primary: string;
  secondary: string;
}) {
  switch (layoutId) {
    case 'inline-divider':
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="12" width="30" height="9" rx="2" fill="currentColor" fillOpacity="0.88" />
          <line x1="40" y1="10" x2="40" y2="24" stroke={primary} strokeWidth="1.6" />
          <rect x="46" y="14" width="36" height="5" rx="1.5" fill={secondary} fillOpacity="0.75" />
        </svg>
      );
    case 'inline-slash':
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="12" width="30" height="9" rx="2" fill="currentColor" fillOpacity="0.88" />
          <line x1="38" y1="24" x2="44" y2="10" stroke={secondary} strokeWidth="1.8" strokeLinecap="round" />
          <rect x="49" y="14" width="34" height="5" rx="1.5" fill="currentColor" fillOpacity="0.48" />
        </svg>
      );
    case 'kicker-above':
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="6" width="34" height="4" rx="1.5" fill={primary} />
          <rect x="4" y="14" width="56" height="11" rx="2" fill="currentColor" fillOpacity="0.88" />
        </svg>
      );
    case 'accent-tag-inline':
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="12" width="30" height="9" rx="2" fill="currentColor" fillOpacity="0.88" />
          <rect
            x="40"
            y="10"
            width="42"
            height="13"
            rx="3.5"
            fill={secondary}
            fillOpacity="0.16"
            stroke={secondary}
            strokeOpacity="0.45"
          />
          <rect x="45" y="15" width="32" height="3.5" rx="1.5" fill={secondary} />
        </svg>
      );
    case 'hidden':
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="11" width="52" height="12" rx="2.5" fill="currentColor" fillOpacity="0.88" />
          <circle cx="63" cy="17" r="3" fill={primary} />
        </svg>
      );
    case 'stacked-below':
    default:
      return (
        <svg viewBox="0 0 88 34" className="w-full h-8" fill="none" aria-hidden="true">
          <rect x="4" y="7" width="46" height="10" rx="2" fill="currentColor" fillOpacity="0.88" />
          <rect x="4" y="21" width="60" height="4.5" rx="1.5" fill={secondary} fillOpacity="0.72" />
        </svg>
      );
  }
}

export function LogoCustomizer({
  site,
  isDark,
  compact = false,
  standalone = false,
  onUpdateLogo,
}: LogoCustomizerProps) {
  const en = isEnglishLang(site.language);
  const [previewDark, setPreviewDark] = useState<boolean>(isDark);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const previewPanelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setPreviewDark(isDark);
  }, [isDark]);

  const activeStyle: LogoStyleMode = site.logoStyle || 'auto';
  const activeFont: LogoFontId = site.logoFont || 'auto';
  const activeSloganLayout: LogoSloganLayoutId = site.logoSloganLayout || 'stacked-below';
  const activeSloganFont: LogoSloganFontId = site.logoSloganFont || 'auto';
  const activeWordmarkMode: LogoWordmarkMode = site.logoWordmarkMode || 'solid';

  const activeStyleMeta =
    LOGO_STYLE_OPTIONS.find((o) => o.id === activeStyle) || LOGO_STYLE_OPTIONS[0];

  const harmonized = useMemo(
    () =>
      generateHarmonizedHeroPalette(
        site.palette,
        previewDark ? 'dark' : 'light',
        site.heroAccentOverride
      ),
    [site.palette, previewDark, site.heroAccentOverride]
  );

  const previewPaletteDef =
    THEME_PALETTES.find((p) => p.id === site.palette) || THEME_PALETTES[0];
  const previewCanvasHex = previewDark ? previewPaletteDef.darkCanvas : previewPaletteDef.lightCanvas;
  const monogram = extractLogoMonogram(site.logoText || 'Mind Log');

  const previewCssVars = {
    backgroundColor: previewCanvasHex,
    '--ml-logo-accent-1': previewDark ? harmonized.darkSurfaceAccent : harmonized.primary,
    '--ml-logo-accent-2': previewDark ? harmonized.darkSurfaceSecondary : harmonized.secondary,
    '--ml-accent': harmonized.primary,
    '--ml-accent-text': harmonized.primaryText,
    '--ml-accent-soft': harmonized.highlightBg,
  } as CSSProperties;

  const hasCustomOverrides =
    activeStyle !== 'auto' ||
    activeFont !== 'auto' ||
    activeSloganLayout !== 'stacked-below' ||
    activeSloganFont !== 'auto' ||
    activeWordmarkMode !== 'solid';

  return (
    <div
      className={
        standalone
          ? 'space-y-5'
          : !compact
          ? 'space-y-5'
          : 'pt-4 border-t border-violet-200/70 dark:border-violet-800/40 space-y-5'
      }
    >
      {/* Studio Header, Quick Dropdowns & Live Navbar Preview */}
      <div
        className={
          !compact
            ? 'rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/25 p-5 sm:p-6 space-y-4'
            : 'space-y-5'
        }
      >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3
            className={
              compact
                ? 'text-base font-display font-bold text-slate-900 dark:text-white'
                : 'text-lg sm:text-xl font-display font-extrabold tracking-tight text-amber-950 dark:text-amber-50 leading-snug'
            }
          >
            {en
              ? compact
                ? 'Logo Styling, Brand Fonts & Slogan Layout Studio'
                : '5. Logo Style, Slogan & Brand Fonts'
              : compact
              ? 'Gaya Logo Header, Tipografi Font & Layout Teks Slogan'
              : '5. Gaya Logo, Slogan, & Font'}
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
            {en
              ? 'Pair your header wordmark and slogan with curated layouts and expressive Google Fonts, then inspect live desktop/mobile previews.'
              : 'Padukan bentuk emblem logo, pilihan font kontemporer, serta tata letak teks slogan lalu uji langsung di pratinjau desktop maupun mobile.'}
          </p>
        </div>

        <div className="w-full sm:w-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
          <div className="w-full sm:w-52">
            <label htmlFor={compact ? 'newbie-logo-style-select' : 'logo-style-select'} className="sr-only">
              {en ? 'Header Logo Style' : 'Mode Gaya Logo Header'}
            </label>
            <select
              id={compact ? 'newbie-logo-style-select' : 'logo-style-select'}
              value={activeStyle}
              onChange={(e) =>
                onUpdateLogo({ logoStyle: e.target.value as LogoStyleMode }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              {LOGO_STYLE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {en ? opt.labelEn : opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-52">
            <label htmlFor={compact ? 'newbie-logo-font-select' : 'logo-font-select'} className="sr-only">
              {en ? 'Logo Wordmark Font' : 'Pilihan Font Logo'}
            </label>
            <select
              id={compact ? 'newbie-logo-font-select' : 'logo-font-select'}
              value={activeFont}
              onChange={(e) =>
                onUpdateLogo({ logoFont: e.target.value as LogoFontId }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              {LOGO_FONT_OPTIONS.map((font) => (
                <option key={font.id} value={font.id}>
                  {en ? font.nameEn : font.nameId}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* LIVE NAVBAR PREVIEW PANEL */}
      <div
        ref={previewPanelRef}
        className="rounded-xl border border-slate-300/80 dark:border-slate-700 overflow-hidden bg-slate-100 dark:bg-slate-950"
      >
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100">
            <span>{en ? 'Live Navbar Logo Preview' : 'Pratinjau Langsung Logo Header'}</span>
            <span aria-hidden="true" className="text-slate-400">
              ·
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-normal">
              {en ? activeStyleMeta.labelEn : activeStyleMeta.label}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hasCustomOverrides && (
              <button
                type="button"
                onClick={() =>
                  onUpdateLogo(
                    {
                      logoStyle: 'auto',
                      logoFont: 'auto',
                      logoSloganLayout: 'stacked-below',
                      logoSloganFont: 'auto',
                      logoWordmarkMode: 'solid',
                    },
                    true
                  )
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{en ? 'Reset Defaults' : 'Reset Bawaan'}</span>
              </button>
            )}

            {/* Preview Light / Dark Toggle */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPreviewDark(false)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  !previewDark
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Sun className="w-3 h-3" />
                <span>{en ? 'Light' : 'Terang'}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewDark(true)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  previewDark
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Moon className="w-3 h-3" />
                <span>{en ? 'Dark' : 'Gelap'}</span>
              </button>
            </div>

            {/* Preview Desktop / Mobile Toggle */}
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  previewViewport === 'desktop'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Monitor className="w-3 h-3" />
                <span>Desktop</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                  previewViewport === 'mobile'
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="w-3 h-3" />
                <span>Mobile</span>
              </button>
            </div>
          </div>
        </div>

        {/* Simulated Navbar Header Canvas */}
        <div className="p-2.5 sm:p-5 flex justify-center">
          <div
            style={previewCssVars}
            className={`w-full transition-all duration-200 rounded-xl border px-4 sm:px-5 min-h-[68px] py-2.5 flex items-center justify-between gap-4 ${
              previewViewport === 'mobile' ? 'max-w-[390px] shadow-sm' : ''
            } ${previewDark ? 'border-slate-800 text-slate-100' : 'border-slate-200 text-slate-900'}`}
          >
            <div className="min-w-0 flex items-center">
              <BrandLogo
                logoText={site.logoText}
                logoSlogan={
                  (site.logoSlogan || '').trim() ||
                  (en ? 'Structured developer notes' : 'Catatan terstruktur & aman')
                }
                palette={site.palette}
                logoStyle={activeStyle}
                logoFont={activeFont}
                logoSloganLayout={activeSloganLayout}
                logoSloganFont={activeSloganFont}
                logoWordmarkMode={activeWordmarkMode}
                compactMobile={previewViewport === 'mobile'}
                previewTheme={previewDark ? 'dark' : 'light'}
              />
            </div>

            {previewViewport === 'desktop' ? (
              <div className="hidden md:flex items-center gap-5 text-xs font-medium shrink-0 pointer-events-none select-none">
                <span className={previewDark ? 'text-slate-200 font-semibold' : 'text-slate-900 font-semibold'}>
                  {en ? 'Notes' : 'Catatan'}
                </span>
                <span className={previewDark ? 'text-slate-400' : 'text-slate-500'}>
                  {en ? 'Tags' : 'Arsip Tag'}
                </span>
                <span className={previewDark ? 'text-slate-400' : 'text-slate-500'}>
                  {en ? 'About' : 'Tentang'}
                </span>
                <span
                  className="px-3 py-1.5 rounded-lg text-[11px] font-semibold"
                  style={{
                    backgroundColor: harmonized.primary,
                    color: harmonized.onPrimaryText,
                  }}
                >
                  Editor Room
                </span>
              </div>
            ) : (
              <div
                className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border shrink-0 pointer-events-none ${
                  previewDark ? 'border-slate-700 text-slate-200' : 'border-slate-300 text-slate-700'
                }`}
                aria-hidden="true"
              >
                <Menu className="w-4 h-4" />
              </div>
            )}
          </div>
        </div>
        {!(site.logoSlogan || '').trim() && (
          <p className="px-5 pb-3 text-[11px] text-slate-500 dark:text-slate-400 text-center">
            {en
              ? 'Note: Sample slogan shown in preview because your Slogan field is currently empty.'
              : 'Catatan: Slogan contoh ditampilkan di pratinjau karena kolom Teks Slogan masih kosong.'}
          </p>
        )}
      </div>
      </div>

      {/* GRID PILIHAN GAYA MARK & WORDMARK LOGO (9 KARTU) */}
      <div
        className={
          !compact
            ? 'rounded-xl border border-violet-200/90 dark:border-violet-800/60 bg-violet-50/80 dark:bg-violet-950/25 p-3.5 sm:p-5 lg:p-6 space-y-2.5 lg:space-y-3'
            : 'space-y-2.5'
        }
      >
        <div className="flex items-center justify-between gap-2">
          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
            {en ? '1. Choose Logo Mark & Wordmark Style' : '1. Pilih Gaya Emblem & Wordmark Logo'}
          </span>
          <button
            type="button"
            onClick={() =>
              previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <span>↑ {en ? 'Preview' : 'Pratinjau'}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-2 lg:gap-2.5">
          {LOGO_STYLE_OPTIONS.map((opt) => {
            const selected = activeStyle === opt.id;
            const titleText = en ? opt.labelEn : opt.label;
            const descText = en ? opt.descriptionEn : opt.description;
            return (
              <button
                key={opt.id}
                type="button"
                title={`${titleText} — ${descText}`}
                onClick={() => onUpdateLogo({ logoStyle: opt.id }, true)}
                aria-pressed={selected}
                className={`p-2 sm:p-2.5 lg:p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 lg:gap-2 ${
                  selected
                    ? 'ml-accent-border ring-2 ring-[var(--ml-accent)] bg-white dark:bg-slate-900 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-slate-800 dark:text-slate-200">
                  <LogoStyleMiniDiagram
                    styleId={opt.id}
                    primary={harmonized.primary}
                    secondary={harmonized.secondary}
                    monogram={monogram}
                  />
                </div>
                <div>
                  <div className="flex items-start justify-between gap-1">
                    <p className="text-[11px] sm:text-xs font-display font-bold text-slate-900 dark:text-white leading-tight line-clamp-2">
                      {titleText}
                    </p>
                    {selected && <Check className="w-3.5 h-3.5 ml-accent-text shrink-0 mt-0.5" />}
                  </div>
                  {!compact && (
                    <p className="hidden lg:block mt-1 text-[11px] text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                      {descText}
                    </p>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* GRID PILIHAN LAYOUT SLOGAN (6 KARTU) */}
      <div
        className={
          !compact
            ? 'rounded-xl border border-teal-200/90 dark:border-teal-800/60 bg-teal-50/80 dark:bg-teal-950/25 p-3.5 sm:p-5 lg:p-6 space-y-2.5 lg:space-y-3'
            : 'space-y-2.5'
        }
      >
        <div className="flex items-center justify-between gap-2">
          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
            {en ? '2. Choose Slogan Layout & Position' : '2. Pilih Gaya Layout & Posisi Slogan'}
          </span>
          <button
            type="button"
            onClick={() =>
              previewPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <span>↑ {en ? 'Preview' : 'Pratinjau'}</span>
          </button>
        </div>
        <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 lg:gap-2.5">
          {LOGO_SLOGAN_LAYOUT_OPTIONS.map((layout) => {
            const selected = activeSloganLayout === layout.id;
            const layoutName = en ? layout.nameEn : layout.nameId;
            return (
              <button
                key={layout.id}
                type="button"
                title={layoutName}
                onClick={() => onUpdateLogo({ logoSloganLayout: layout.id }, true)}
                aria-pressed={selected}
                className={`p-2 sm:p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 lg:gap-2 ${
                  selected
                    ? 'ml-accent-border ring-2 ring-[var(--ml-accent)] bg-white dark:bg-slate-900 shadow-xs'
                    : 'border-slate-200 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="text-slate-800 dark:text-slate-200">
                  <SloganLayoutMiniDiagram
                    layoutId={layout.id}
                    primary={harmonized.primary}
                    secondary={harmonized.secondary}
                  />
                </div>
                <div className="flex items-start justify-between gap-1">
                  <p className="text-[11px] font-display font-bold text-slate-900 dark:text-white leading-tight line-clamp-2">
                    {layoutName}
                  </p>
                  {selected && <Check className="w-3.5 h-3.5 ml-accent-text shrink-0 mt-0.5" />}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* SLOGAN INPUT + FONT PAIRING + WORDMARK TONE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Slogan Input & Slogan Font */}
        <div
          className={
            !compact
              ? 'rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/25 p-5 space-y-3'
              : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 p-4 space-y-3'
          }
        >
          <div>
            <label
              htmlFor={compact ? 'newbie-slogan' : 'logo-slogan-input'}
              className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5"
            >
              {en ? 'Logo Slogan / Tagline Text (Optional)' : 'Teks Slogan / Tagline Logo (Opsional)'}
            </label>
            <input
              id={compact ? 'newbie-slogan' : 'logo-slogan-input'}
              type="text"
              value={site.logoSlogan || ''}
              onChange={(e) => onUpdateLogo({ logoSlogan: e.target.value })}
              placeholder={
                en
                  ? 'Leave empty for compact header, or enter a short tagline...'
                  : 'Kosongkan untuk header ringkas, atau isi tagline singkat...'
              }
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label
              htmlFor={compact ? 'newbie-slogan-font' : 'logo-slogan-font-select'}
              className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5"
            >
              {en ? 'Slogan Typography Font' : 'Pilihan Font Teks Slogan'}
            </label>
            <select
              id={compact ? 'newbie-slogan-font' : 'logo-slogan-font-select'}
              value={activeSloganFont}
              onChange={(e) =>
                onUpdateLogo({ logoSloganFont: e.target.value as LogoSloganFontId }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              {LOGO_SLOGAN_FONT_OPTIONS.map((font) => (
                <option key={font.id} value={font.id}>
                  {en ? font.nameEn : font.nameId}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Wordmark Accent Mode & Font Family */}
        <div
          className={
            !compact
              ? 'rounded-xl border border-indigo-200/90 dark:border-indigo-800/60 bg-indigo-50/80 dark:bg-indigo-950/25 p-5 space-y-3'
              : 'rounded-xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/85 p-4 space-y-3'
          }
        >
          <div className="flex items-center gap-1.5">
            <Type className="w-4 h-4 ml-accent-text shrink-0" />
            <span className="text-xs font-semibold text-slate-900 dark:text-white">
              {en ? 'Wordmark Color Tone & Font Rhythm' : 'Gaya Warna Kata & Kontras Huruf Logo'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {LOGO_WORDMARK_MODE_OPTIONS.map((mode) => {
              const selected = activeWordmarkMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => onUpdateLogo({ logoWordmarkMode: mode.id }, true)}
                  aria-pressed={selected}
                  className={`p-2.5 rounded-lg border text-left transition-all ${
                    selected
                      ? 'ml-accent-border ring-2 ring-[var(--ml-accent)] bg-slate-50 dark:bg-slate-950'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[11px] font-bold text-slate-900 dark:text-white">
                      {en ? mode.nameEn : mode.nameId}
                    </span>
                    {selected && <Check className="w-3 h-3 ml-accent-text shrink-0" />}
                  </div>
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                    {en ? mode.descEn : mode.descId}
                  </p>
                </button>
              );
            })}
          </div>

          {!compact && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {en
                ? 'Tip: Try "Editorial Weight + Italic" with Fraunces or Bricolage Grotesque font for a modern magazine masthead feel.'
                : 'Tips: Coba "Kontras Berat + Miring" dengan font Fraunces atau Bricolage Grotesque untuk kesan majalah modern.'}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
