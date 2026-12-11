import {
  generateHarmonizedHeroPalette,
  getContrastRatio,
  resolveHeroFontFamily,
} from './heroThemes';
import { isEnglishLang, normalizeSiteLanguage } from './i18n';
import { THEME_PALETTES } from './palettes';
import type {
  CompressedImageResult,
  HeroFontId,
  HeroStyleId,
  SiteLanguage,
  ThemeBackgroundMode,
  ThemePaletteId,
} from '../types/note';

export type HeroCoverResolution = 540 | 720 | 1080;

export interface HeroCoverGenerationInput {
  title: string;
  summary?: string;
  tags?: string[];
  author?: string;
  dateIso?: string;
  siteTitle?: string;
  siteBaseUrl?: string;
  heroStyle: HeroStyleId;
  heroFont?: HeroFontId;
  heroAccentOverride?: string;
  paletteId: ThemePaletteId;
  bgMode: ThemeBackgroundMode;
  language: SiteLanguage;
  readingTimeMin?: number;
  size?: HeroCoverResolution;
  isFrontpage?: boolean;
  articleCount?: number;
  badgeTextOverride?: string;
  format?: 'jpeg' | 'webp';
}

const CSS_VAR_TO_FONT_STACK: Record<string, { stack: string; primary: string; uppercase?: boolean }> = {
  'var(--font-display)': {
    stack: '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    primary: 'Plus Jakarta Sans',
  },
  'var(--font-fraunces)': {
    stack: '"Fraunces", Georgia, Cambria, serif',
    primary: 'Fraunces',
  },
  'var(--font-serif)': {
    stack: '"Playfair Display", Georgia, Cambria, serif',
    primary: 'Playfair Display',
  },
  'var(--font-bricolage)': {
    stack: '"Bricolage Grotesque", system-ui, sans-serif',
    primary: 'Bricolage Grotesque',
  },
  'var(--font-outfit)': {
    stack: '"Outfit", system-ui, sans-serif',
    primary: 'Outfit',
  },
  'var(--font-urbanist)': {
    stack: '"Urbanist", system-ui, sans-serif',
    primary: 'Urbanist',
  },
  'var(--font-condensed)': {
    stack: '"Barlow Condensed", system-ui, sans-serif',
    primary: 'Barlow Condensed',
    uppercase: true,
  },
  'var(--font-collegiate)': {
    stack: '"Graduate", Georgia, serif',
    primary: 'Graduate',
  },
  'var(--font-ivy)': {
    stack: '"Libre Baskerville", Georgia, Cambria, serif',
    primary: 'Libre Baskerville',
  },
  'var(--font-chapel)': {
    stack: '"Cinzel", Georgia, Cambria, serif',
    primary: 'Cinzel',
  },
  'var(--font-sacred)': {
    stack: '"Cormorant Garamond", Georgia, Cambria, serif',
    primary: 'Cormorant Garamond',
  },
  'var(--font-patriot)': {
    stack: '"Oswald", system-ui, sans-serif',
    primary: 'Oswald',
    uppercase: true,
  },
  'var(--font-heritage)': {
    stack: '"Merriweather", Georgia, Cambria, serif',
    primary: 'Merriweather',
  },
  'var(--font-merdeka)': {
    stack: '"Bebas Neue", "Barlow Condensed", system-ui, sans-serif',
    primary: 'Bebas Neue',
    uppercase: true,
  },
  'var(--font-proklamasi)': {
    stack: '"Lora", Georgia, Cambria, serif',
    primary: 'Lora',
  },
  'var(--font-vatican)': {
    stack: '"Cinzel Decorative", "Cinzel", Georgia, serif',
    primary: 'Cinzel Decorative',
  },
  'var(--font-apostolic)': {
    stack: '"EB Garamond", Georgia, Cambria, serif',
    primary: 'EB Garamond',
  },
  'var(--font-revolution)': {
    stack: '"Bodoni Moda", "Playfair Display", Georgia, serif',
    primary: 'Bodoni Moda',
  },
  'var(--font-gazette)': {
    stack: '"Spectral", Georgia, Cambria, serif',
    primary: 'Spectral',
  },
  'var(--font-christmas)': {
    stack: '"Mountains of Christmas", "Playfair Display", Georgia, serif',
    primary: 'Mountains of Christmas',
  },
  'var(--font-yuletide)': {
    stack: '"Alice", Georgia, Cambria, serif',
    primary: 'Alice',
  },
  'var(--font-valentine)': {
    stack: '"Yeseva One", "Playfair Display", Georgia, serif',
    primary: 'Yeseva One',
  },
  'var(--font-romance)': {
    stack: '"Dancing Script", Georgia, cursive',
    primary: 'Dancing Script',
  },
  'var(--font-euro)': {
    stack: '"Montserrat", "Plus Jakarta Sans", system-ui, sans-serif',
    primary: 'Montserrat',
  },
  'var(--font-europa)': {
    stack: '"Source Serif 4", Georgia, Cambria, serif',
    primary: 'Source Serif 4',
  },
  'var(--font-memoriam)': {
    stack: '"Crimson Pro", Georgia, Cambria, serif',
    primary: 'Crimson Pro',
  },
  'var(--font-elegy)': {
    stack: '"Cardo", Georgia, Cambria, serif',
    primary: 'Cardo',
  },
  'var(--font-messiri)': {
    stack: '"El Messiri", "Playfair Display", Georgia, serif',
    primary: 'El Messiri',
  },
  'var(--font-amiri)': {
    stack: '"Amiri", Georgia, Cambria, serif',
    primary: 'Amiri',
  },
  'var(--font-philosopher)': {
    stack: '"Philosopher", Georgia, Cambria, serif',
    primary: 'Philosopher',
  },
  'var(--font-prata)': {
    stack: '"Prata", "Playfair Display", Georgia, serif',
    primary: 'Prata',
  },
  'var(--font-vollkorn)': {
    stack: '"Vollkorn", Georgia, Cambria, serif',
    primary: 'Vollkorn',
  },
  'var(--font-broadsheet)': {
    stack: '"DM Serif Display", "Playfair Display", Georgia, serif',
    primary: 'DM Serif Display',
  },
  'var(--font-blackletter)': {
    stack: '"UnifrakturMaguntia", "Cinzel", Georgia, serif',
    primary: 'UnifrakturMaguntia',
  },
  'var(--font-fredoka)': {
    stack: '"Fredoka", "Plus Jakarta Sans", system-ui, sans-serif',
    primary: 'Fredoka',
  },
  'var(--font-anniversary)': {
    stack: '"Great Vibes", "Dancing Script", Georgia, cursive',
    primary: 'Great Vibes',
  },
  'var(--font-abril)': {
    stack: '"Abril Fatface", "Playfair Display", Georgia, serif',
    primary: 'Abril Fatface',
  },
  'var(--font-mincho)': {
    stack: '"Shippori Mincho", "Playfair Display", Georgia, serif',
    primary: 'Shippori Mincho',
  },
  'var(--font-zen)': {
    stack: '"Zen Kaku Gothic New", "DM Sans", system-ui, sans-serif',
    primary: 'Zen Kaku Gothic New',
  },
  'var(--font-ibm-mono)': {
    stack: '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace',
    primary: 'IBM Plex Mono',
  },
  'var(--font-tech-mono)': {
    stack: '"Share Tech Mono", ui-monospace, SFMono-Regular, monospace',
    primary: 'Share Tech Mono',
  },
  'var(--font-mono)': {
    stack: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
    primary: 'JetBrains Mono',
  },
};

type CrestKind =
  | 'none'
  | 'dots'
  | 'geometric-art'
  | 'doodle'
  | 'shield'
  | 'arch'
  | 'usa-flag'
  | 'merdeka-star'
  | 'vatican-keys'
  | 'cockade'
  | 'holly'
  | 'heart'
  | 'euro-stars'
  | 'mourning-ribbon'
  | 'ketupat'
  | 'crescent'
  | 'mihrab'
  | 'lantern'
  | 'frangipani'
  | 'lotus'
  | 'botanical'
  | 'compass'
  | 'fireworks'
  | 'bunting'
  | 'rings'
  | 'tumpeng'
  | 'broadsheet'
  | 'terminal'
  | 'hacker'
  | 'enso-hanko';

type HighlightStyleMode =
  | 'none'
  | 'last-words-tint'
  | 'last-words-box'
  | 'last-line-block'
  | 'doodle-underline'
  | 'weight-contrast';

interface CoverThemeSpec {
  surfaceColor: string;
  gradientColors?: [string, string, string?];
  isDarkSurface: boolean;
  frameBorderColor: string;
  doubleInnerBorder?: string;
  topBands: Array<{ color: string; height: number }>;
  titleColor: string;
  mutedColor: string;
  quoteBgColor: string;
  quoteBorderColor: string;
  accentColor: string;
  accentBg: string;
  accentOnBgText: string;
  secondaryAccent: string;
  highlightMode: HighlightStyleMode;
  crest: CrestKind;
  centered?: boolean;
}

function hexOrFallback(hex: string | undefined, fallback: string): string {
  return hex && /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : fallback;
}

function ensureReadableText(fg: string, bg: string, isDarkBg: boolean): string {
  try {
    if (getContrastRatio(fg, bg) >= 4.5) return fg;
  } catch {
    // ignore non-hex edge cases
  }
  return isDarkBg ? '#f8fafc' : '#0f172a';
}

function resolveCoverThemeSpec(
  heroStyle: HeroStyleId,
  paletteId: ThemePaletteId,
  bgMode: ThemeBackgroundMode,
  heroAccentOverride?: string
): CoverThemeSpec {
  const hp = generateHarmonizedHeroPalette(paletteId, bgMode, heroAccentOverride);
  const paletteDef = THEME_PALETTES.find((p) => p.id === paletteId) || THEME_PALETTES[0];
  const isDark = bgMode === 'dark';
  const canvasHex = hexOrFallback(isDark ? paletteDef.darkCanvas : paletteDef.lightCanvas, isDark ? '#090d16' : '#ffffff');

  const baseTitle = isDark ? '#f8fafc' : '#0f172a';
  const baseMuted = isDark ? '#94a3b8' : '#475569';
  const baseBorder = isDark ? 'rgba(148, 163, 184, 0.25)' : 'rgba(15, 23, 42, 0.14)';

  const spec: CoverThemeSpec = {
    surfaceColor: canvasHex,
    isDarkSurface: isDark,
    frameBorderColor: baseBorder,
    topBands: [{ color: hp.primary, height: 14 }],
    titleColor: baseTitle,
    mutedColor: baseMuted,
    quoteBgColor: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.03)',
    quoteBorderColor: hp.primary,
    accentColor: hp.primaryText,
    accentBg: hp.primary,
    accentOnBgText: hp.onPrimaryText,
    secondaryAccent: hp.secondary,
    highlightMode: 'none',
    crest: 'dots',
  };

  switch (heroStyle) {
    case 'editorial-serif-boxed':
      return {
        ...spec,
        highlightMode: 'last-words-box',
        crest: 'dots',
      };

    case 'photo-overlay-editorial':
    case 'gradient-backdrop-search':
      return {
        ...spec,
        surfaceColor: hp.vividPrimaryDeep,
        gradientColors: [hp.vividPrimaryDeep, hp.primary, hp.vividSecondaryDeep],
        isDarkSurface: true,
        frameBorderColor: 'rgba(255,255,255,0.2)',
        topBands: [{ color: hp.darkSurfaceSecondary, height: 10 }],
        titleColor: '#ffffff',
        mutedColor: 'rgba(241, 245, 249, 0.84)',
        quoteBgColor: 'rgba(8, 12, 22, 0.34)',
        quoteBorderColor: hp.darkSurfaceSecondary,
        accentColor: hp.darkSurfaceSecondary,
        accentBg: 'rgba(255,255,255,0.16)',
        accentOnBgText: '#ffffff',
        highlightMode: 'none',
        crest: 'dots',
      };

    case 'split-typography-art':
      return {
        ...spec,
        highlightMode: 'last-words-tint',
        crest: 'geometric-art',
      };

    case 'minimalist-dark-statement':
      return {
        ...spec,
        surfaceColor: '#05070b',
        isDarkSurface: true,
        frameBorderColor: '#1e293b',
        topBands: [{ color: hp.darkSurfaceSecondary, height: 8 }],
        titleColor: '#cbd5e1',
        mutedColor: '#94a3b8',
        quoteBgColor: 'rgba(255, 255, 255, 0.03)',
        quoteBorderColor: hp.darkSurfaceSecondary,
        accentColor: hp.darkSurfaceSecondary,
        accentBg: hp.darkSurfaceAccent,
        accentOnBgText: '#0b1120',
        highlightMode: 'weight-contrast',
        crest: 'none',
      };

    case 'typographic-poster-frame':
      return {
        ...spec,
        frameBorderColor: isDark ? '#334155' : '#cbd5e1',
        topBands: [],
        highlightMode: 'last-words-tint',
        crest: 'none',
      };

    case 'inline-media-doodle':
      return {
        ...spec,
        gradientColors: isDark
          ? ['#0b1220', hp.vividPrimaryDeep, '#0f172a']
          : ['#ffffff', '#f8fafc', '#f1f5f9'],
        highlightMode: 'doodle-underline',
        crest: 'doodle',
        centered: true,
      };

    case 'centered-stack':
      return {
        ...spec,
        highlightMode: 'last-words-tint',
        crest: 'none',
        centered: true,
      };

    case 'bold-display-block':
      return {
        ...spec,
        surfaceColor: hp.primary,
        gradientColors: [hp.vividPrimaryDeep, hp.primary, hp.vividSecondaryDeep],
        isDarkSurface: true,
        frameBorderColor: 'rgba(255,255,255,0.18)',
        topBands: [],
        titleColor: '#ffffff',
        mutedColor: 'rgba(255,255,255,0.88)',
        quoteBgColor: 'rgba(15,23,42,0.28)',
        quoteBorderColor: hp.secondary,
        accentColor: hp.secondary,
        accentBg: hp.secondary,
        accentOnBgText: hp.onSecondaryText,
        highlightMode: 'last-line-block',
        crest: 'dots',
      };

    case 'usa-university': {
      const accent = hp.isManualOverride ? hp.primary : '#1e3a8a';
      const gold = '#b45309';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B1222' : '#FCFBF7',
        frameBorderColor: isDark ? 'rgba(148,163,184,0.34)' : 'rgba(30,58,138,0.28)',
        doubleInnerBorder: isDark ? 'rgba(217,119,6,0.28)' : 'rgba(180,83,9,0.22)',
        topBands: [
          { color: accent, height: 14 },
          { color: gold, height: 4 },
        ],
        titleColor: ensureReadableText(isDark ? '#f8fafc' : '#0f172a', isDark ? '#0B1222' : '#FCFBF7', isDark),
        accentColor: isDark ? '#FDE68A' : accent,
        accentBg: accent,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-tint',
        crest: 'shield',
      };
    }

    case 'usa-church': {
      const navy = hp.isManualOverride ? hp.primary : '#1e293b';
      const gold = '#B8860B';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B101B' : '#FBF9F4',
        frameBorderColor: isDark ? 'rgba(184,134,11,0.35)' : 'rgba(184,134,11,0.32)',
        doubleInnerBorder: isDark ? 'rgba(148,163,184,0.22)' : 'rgba(30,41,59,0.18)',
        topBands: [{ color: gold, height: 10 }],
        accentColor: isDark ? '#FDE68A' : navy,
        accentBg: navy,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-tint',
        crest: 'arch',
      };
    }

    case 'usa-patriot-flag': {
      const unionNavy = '#0A3161';
      const flagRed = hp.isManualOverride ? hp.primary : '#B31942';
      return {
        ...spec,
        surfaceColor: isDark ? '#071124' : '#FAF9F5',
        frameBorderColor: isDark ? 'rgba(226,232,240,0.24)' : 'rgba(10,49,97,0.25)',
        topBands: [
          { color: flagRed, height: 8 },
          { color: '#ffffff', height: 6 },
          { color: flagRed, height: 8 },
        ],
        accentColor: isDark ? '#93C5FD' : unionNavy,
        accentBg: flagRed,
        accentOnBgText: '#ffffff',
        secondaryAccent: unionNavy,
        highlightMode: 'last-words-box',
        crest: 'usa-flag',
      };
    }

    case 'kemerdekaan-indonesia': {
      const merah = hp.isManualOverride ? hp.primary : '#CE1126';
      const emas = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#140A0D' : '#FDFBF6',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.3)' : 'rgba(206,17,38,0.25)',
        doubleInnerBorder: isDark ? 'rgba(206,17,38,0.25)' : 'rgba(212,175,55,0.25)',
        topBands: [
          { color: merah, height: 12 },
          { color: '#ffffff', height: 8 },
        ],
        accentColor: isDark ? '#FCA5A5' : merah,
        accentBg: merah,
        accentOnBgText: '#ffffff',
        secondaryAccent: emas,
        highlightMode: 'last-words-box',
        crest: 'merdeka-star',
      };
    }

    case 'vatican-city': {
      const papalGold = '#F5C400';
      const burgundy = hp.isManualOverride ? hp.primary : '#7A1B24';
      return {
        ...spec,
        surfaceColor: isDark ? '#120E14' : '#FCF9F2',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.35)' : 'rgba(122,27,36,0.28)',
        topBands: [
          { color: papalGold, height: 12 },
          { color: '#ffffff', height: 8 },
        ],
        accentColor: isDark ? '#FDE68A' : burgundy,
        accentBg: burgundy,
        accentOnBgText: '#ffffff',
        secondaryAccent: '#D4AF37',
        highlightMode: 'last-words-tint',
        crest: 'vatican-keys',
      };
    }

    case 'france-revolution': {
      const bleu = '#002654';
      const rouge = hp.isManualOverride ? hp.primary : '#CE1126';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B101E' : '#FAF7F0',
        frameBorderColor: isDark ? 'rgba(197,155,39,0.32)' : 'rgba(0,38,84,0.24)',
        topBands: [
          { color: bleu, height: 8 },
          { color: '#ffffff', height: 6 },
          { color: rouge, height: 8 },
        ],
        accentColor: isDark ? '#FDE68A' : bleu,
        accentBg: rouge,
        accentOnBgText: '#ffffff',
        secondaryAccent: '#C59B27',
        highlightMode: 'last-words-tint',
        crest: 'cockade',
      };
    }

    case 'christmas': {
      const pine = '#14532D';
      const holly = hp.isManualOverride ? hp.primary : '#B91C1C';
      const gold = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B1611' : '#FBF8F1',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.36)' : 'rgba(20,83,45,0.26)',
        doubleInnerBorder: isDark ? 'rgba(185,28,28,0.28)' : 'rgba(212,175,55,0.26)',
        topBands: [
          { color: pine, height: 12 },
          { color: holly, height: 6 },
          { color: gold, height: 3 },
        ],
        accentColor: isDark ? '#FDE68A' : pine,
        accentBg: holly,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'holly',
      };
    }

    case 'valentines-day': {
      const rose = hp.isManualOverride ? hp.primary : '#9F1239';
      const gold = '#C89B54';
      return {
        ...spec,
        surfaceColor: isDark ? '#180A11' : '#FFF7F8',
        frameBorderColor: isDark ? 'rgba(200,155,84,0.32)' : 'rgba(159,18,57,0.24)',
        doubleInnerBorder: isDark ? 'rgba(244,114,182,0.2)' : 'rgba(200,155,84,0.24)',
        topBands: [
          { color: rose, height: 12 },
          { color: gold, height: 3 },
        ],
        accentColor: isDark ? '#FBCFE8' : rose,
        accentBg: rose,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-tint',
        crest: 'heart',
      };
    }

    case 'euro-flag': {
      const euroBlue = hp.isManualOverride ? hp.primary : '#003399';
      const euroGold = '#FFCC00';
      return {
        ...spec,
        surfaceColor: isDark ? '#07112B' : '#F8FAFD',
        frameBorderColor: isDark ? 'rgba(255,204,0,0.32)' : 'rgba(0,51,153,0.26)',
        topBands: [
          { color: euroBlue, height: 14 },
          { color: euroGold, height: 4 },
        ],
        accentColor: isDark ? euroGold : euroBlue,
        accentBg: euroBlue,
        accentOnBgText: '#ffffff',
        secondaryAccent: euroGold,
        highlightMode: 'last-words-box',
        crest: 'euro-stars',
      };
    }

    case 'berduka-cita': {
      const obsidian = hp.isManualOverride ? hp.primary : '#18181B';
      const silver = '#A1A1AA';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B0C0E' : '#F8F8F7',
        frameBorderColor: isDark ? 'rgba(161,161,170,0.3)' : 'rgba(24,24,27,0.24)',
        topBands: [
          { color: '#09090B', height: 16 },
          { color: silver, height: 3 },
        ],
        titleColor: isDark ? '#F4F4F5' : '#18181B',
        mutedColor: isDark ? '#A1A1AA' : '#52525B',
        accentColor: isDark ? '#E4E4E7' : '#27272A',
        accentBg: isDark ? '#27272A' : obsidian,
        accentOnBgText: '#F4F4F5',
        secondaryAccent: silver,
        highlightMode: 'none',
        crest: 'mourning-ribbon',
      };
    }

    case 'idul-fitri': {
      const emerald = hp.isManualOverride ? hp.primary : '#047857';
      const gold = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#071611' : '#FAF9F2',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.36)' : 'rgba(4,120,87,0.28)',
        doubleInnerBorder: isDark ? 'rgba(4,120,87,0.35)' : 'rgba(212,175,55,0.26)',
        topBands: [
          { color: emerald, height: 14 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE68A' : emerald,
        accentBg: emerald,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'ketupat',
      };
    }

    case 'ramadhan': {
      const indigo = hp.isManualOverride ? hp.primary : '#1E1B4B';
      const gold = '#EAB308';
      return {
        ...spec,
        surfaceColor: isDark ? '#090D1C' : '#F6F5FB',
        frameBorderColor: isDark ? 'rgba(234,179,8,0.34)' : 'rgba(30,27,75,0.24)',
        topBands: [
          { color: indigo, height: 14 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE047' : indigo,
        accentBg: indigo,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'crescent',
      };
    }

    case 'idul-adha': {
      const bronze = hp.isManualOverride ? hp.primary : '#92400E';
      const gold = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#120E0A' : '#FBF8F3',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.32)' : 'rgba(146,64,14,0.26)',
        topBands: [
          { color: bronze, height: 12 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE68A' : bronze,
        accentBg: bronze,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'mihrab',
      };
    }

    case 'imlek': {
      const red = hp.isManualOverride ? hp.primary : '#C8102E';
      const gold = '#E5A93C';
      return {
        ...spec,
        surfaceColor: isDark ? '#190709' : '#FFF8F0',
        frameBorderColor: isDark ? 'rgba(229,169,60,0.4)' : 'rgba(200,16,46,0.28)',
        doubleInnerBorder: isDark ? 'rgba(200,16,46,0.35)' : 'rgba(229,169,60,0.3)',
        topBands: [
          { color: red, height: 14 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE68A' : red,
        accentBg: red,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'lantern',
      };
    }

    case 'nyepi': {
      const basalt = hp.isManualOverride ? hp.primary : '#44403C';
      const frangipani = '#CA8A04';
      return {
        ...spec,
        surfaceColor: isDark ? '#0D0D0C' : '#F7F7F5',
        frameBorderColor: isDark ? 'rgba(168,162,158,0.26)' : 'rgba(68,64,60,0.22)',
        topBands: [{ color: basalt, height: 10 }],
        accentColor: isDark ? '#E7E5E4' : basalt,
        accentBg: basalt,
        accentOnBgText: '#ffffff',
        secondaryAccent: frangipani,
        highlightMode: 'last-words-tint',
        crest: 'frangipani',
      };
    }

    case 'waisak': {
      const saffron = hp.isManualOverride ? hp.primary : '#B45309';
      const gold = '#EAB308';
      return {
        ...spec,
        surfaceColor: isDark ? '#141008' : '#FDFBF4',
        frameBorderColor: isDark ? 'rgba(234,179,8,0.36)' : 'rgba(180,83,9,0.24)',
        topBands: [
          { color: '#1D4ED8', height: 6 },
          { color: '#EAB308', height: 6 },
          { color: '#DC2626', height: 6 },
          { color: '#EA580C', height: 6 },
        ],
        accentColor: isDark ? '#FDE047' : saffron,
        accentBg: saffron,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'lotus',
      };
    }

    case 'hari-ibu': {
      const rose = hp.isManualOverride ? hp.primary : '#BE185D';
      const gold = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#170B11' : '#FFF8F9',
        frameBorderColor: isDark ? 'rgba(244,114,182,0.28)' : 'rgba(190,24,93,0.22)',
        topBands: [
          { color: rose, height: 12 },
          { color: gold, height: 3 },
        ],
        accentColor: isDark ? '#FBCFE8' : rose,
        accentBg: rose,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-tint',
        crest: 'botanical',
      };
    }

    case 'hari-ayah': {
      const navy = '#1E293B';
      const cognac = hp.isManualOverride ? hp.primary : '#9A3412';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B111C' : '#F9F7F3',
        frameBorderColor: isDark ? 'rgba(202,138,4,0.32)' : 'rgba(30,41,59,0.24)',
        topBands: [
          { color: navy, height: 12 },
          { color: cognac, height: 5 },
        ],
        accentColor: isDark ? '#FDBA74' : cognac,
        accentBg: cognac,
        accentOnBgText: '#ffffff',
        secondaryAccent: '#CA8A04',
        highlightMode: 'last-words-tint',
        crest: 'compass',
      };
    }

    case 'tahun-baru': {
      const galaGold = hp.isManualOverride ? hp.primary : '#EAB308';
      return {
        ...spec,
        surfaceColor: '#09090B',
        gradientColors: ['#09090B', '#18181B', '#1E1B4B'],
        isDarkSurface: true,
        frameBorderColor: 'rgba(234,179,8,0.4)',
        topBands: [{ color: galaGold, height: 10 }],
        titleColor: '#ffffff',
        mutedColor: '#D4D4D8',
        quoteBgColor: 'rgba(255,255,255,0.06)',
        quoteBorderColor: galaGold,
        accentColor: '#FDE047',
        accentBg: galaGold,
        accentOnBgText: '#09090B',
        secondaryAccent: '#FDE68A',
        highlightMode: 'last-words-tint',
        crest: 'fireworks',
      };
    }

    case 'ulang-tahun': {
      const party = hp.isManualOverride ? hp.primary : '#E11D48';
      return {
        ...spec,
        surfaceColor: isDark ? '#120F1D' : '#FFFDF7',
        frameBorderColor: isDark ? 'rgba(251,191,36,0.32)' : 'rgba(225,29,72,0.24)',
        topBands: [
          { color: '#F43F5E', height: 8 },
          { color: '#F59E0B', height: 8 },
          { color: '#10B981', height: 8 },
        ],
        accentColor: isDark ? '#FDA4AF' : party,
        accentBg: party,
        accentOnBgText: '#ffffff',
        secondaryAccent: '#F59E0B',
        highlightMode: 'last-words-box',
        crest: 'bunting',
      };
    }

    case 'anniversary': {
      const plum = hp.isManualOverride ? hp.primary : '#6D1D3A';
      const gold = '#D4AF37';
      return {
        ...spec,
        surfaceColor: isDark ? '#150B11' : '#FDF8FA',
        frameBorderColor: isDark ? 'rgba(212,175,55,0.36)' : 'rgba(109,29,58,0.25)',
        doubleInnerBorder: isDark ? 'rgba(244,114,182,0.2)' : 'rgba(212,175,55,0.28)',
        topBands: [
          { color: plum, height: 12 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE68A' : plum,
        accentBg: plum,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-tint',
        crest: 'rings',
      };
    }

    case 'syukuran': {
      const pandan = hp.isManualOverride ? hp.primary : '#15803D';
      const gold = '#D97706';
      return {
        ...spec,
        surfaceColor: isDark ? '#0D140B' : '#FDFBF5',
        frameBorderColor: isDark ? 'rgba(217,119,6,0.32)' : 'rgba(21,128,61,0.26)',
        topBands: [
          { color: pandan, height: 12 },
          { color: gold, height: 4 },
        ],
        accentColor: isDark ? '#FDE68A' : pandan,
        accentBg: pandan,
        accentOnBgText: '#ffffff',
        secondaryAccent: gold,
        highlightMode: 'last-words-box',
        crest: 'tumpeng',
      };
    }

    case 'koran-klasik': {
      const paper = isDark ? '#141311' : '#F4EFE6';
      const ink = isDark ? '#F5F2EB' : '#171717';
      const press = hp.isManualOverride ? hp.primary : '#991B1B';
      return {
        ...spec,
        surfaceColor: paper,
        frameBorderColor: isDark ? 'rgba(214,211,209,0.32)' : '#171717',
        doubleInnerBorder: isDark ? 'rgba(214,211,209,0.18)' : 'rgba(23,23,23,0.45)',
        topBands: [{ color: press, height: 8 }],
        titleColor: ink,
        mutedColor: isDark ? '#A8A29E' : '#44403C',
        quoteBgColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(23,23,23,0.04)',
        quoteBorderColor: ink,
        accentColor: isDark ? '#FCA5A5' : press,
        accentBg: ink,
        accentOnBgText: paper,
        secondaryAccent: press,
        highlightMode: 'none',
        crest: 'broadsheet',
      };
    }

    case 'terminal': {
      const termGreen = isDark ? '#34D399' : '#059669';
      return {
        ...spec,
        surfaceColor: isDark ? '#0B1118' : '#F1F5F9',
        frameBorderColor: isDark ? '#334155' : '#CBD5E1',
        topBands: [],
        titleColor: isDark ? '#F8FAFC' : '#0F172A',
        mutedColor: isDark ? '#94A3B8' : '#475569',
        quoteBgColor: isDark ? '#0F172A' : '#FFFFFF',
        quoteBorderColor: termGreen,
        accentColor: termGreen,
        accentBg: isDark ? '#059669' : '#0F172A',
        accentOnBgText: '#ffffff',
        secondaryAccent: isDark ? '#38BDF8' : '#0284C7',
        highlightMode: 'last-words-tint',
        crest: 'terminal',
      };
    }

    case 'hacker': {
      const matrixGreen = isDark ? '#4ADE80' : '#15803D';
      const bright = hp.isManualOverride ? hp.primary : '#16A34A';
      return {
        ...spec,
        surfaceColor: isDark ? '#030806' : '#F2FBF5',
        frameBorderColor: isDark ? 'rgba(74,222,128,0.34)' : 'rgba(21,128,61,0.28)',
        topBands: [{ color: bright, height: 8 }],
        titleColor: isDark ? '#ECFDF5' : '#052E16',
        mutedColor: isDark ? '#86EFAC' : '#166534',
        quoteBgColor: isDark ? 'rgba(5,46,22,0.55)' : 'rgba(22,163,74,0.08)',
        quoteBorderColor: matrixGreen,
        accentColor: matrixGreen,
        accentBg: bright,
        accentOnBgText: '#ffffff',
        secondaryAccent: matrixGreen,
        highlightMode: 'last-words-box',
        crest: 'hacker',
      };
    }

    case 'jepang-minimalis': {
      const hanko = hp.isManualOverride ? hp.primary : '#C82822';
      const sumi = isDark ? '#F5F2EB' : '#1C1917';
      return {
        ...spec,
        surfaceColor: isDark ? '#11100E' : '#F7F4ED',
        frameBorderColor: isDark ? 'rgba(214,211,205,0.24)' : '#D6D3CD',
        topBands: [],
        titleColor: sumi,
        mutedColor: isDark ? '#A8A29E' : '#57534E',
        quoteBgColor: isDark ? 'rgba(28,25,23,0.65)' : 'rgba(255,255,255,0.75)',
        quoteBorderColor: hanko,
        accentColor: isDark ? '#F87171' : hanko,
        accentBg: hanko,
        accentOnBgText: '#ffffff',
        secondaryAccent: hanko,
        highlightMode: 'last-words-tint',
        crest: 'enso-hanko',
      };
    }

    default:
      return spec;
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawCrestDecor(
  ctx: CanvasRenderingContext2D,
  spec: CoverThemeSpec,
  size: number,
  pad: number
) {
  ctx.save();
  switch (spec.crest) {
    case 'dots': {
      ctx.fillStyle = spec.accentColor;
      ctx.globalAlpha = 0.14;
      for (let row = 0; row < 5; row++) {
        for (let col = 0; col < 5; col++) {
          ctx.beginPath();
          ctx.arc(size - pad - col * 24, pad + 60 + row * 24, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    }

    case 'geometric-art': {
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = spec.accentBg;
      ctx.beginPath();
      ctx.arc(size - 140, 210, 120, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(size - 210, size - 160, 74, 0, Math.PI * 1.35);
      ctx.stroke();
      break;
    }

    case 'doodle': {
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(size - pad - 110, pad + 75);
      ctx.bezierCurveTo(size - pad - 80, pad + 40, size - pad - 45, pad + 88, size - pad - 15, pad + 58);
      ctx.stroke();
      break;
    }

    case 'euro-stars': {
      const cx = size - pad - 72;
      const cy = pad + 88;
      const ringR = 50;
      ctx.fillStyle = '#FFCC00';
      ctx.globalAlpha = 0.9;
      for (let i = 0; i < 12; i++) {
        const ang = (Math.PI * 2 * i) / 12 - Math.PI / 2;
        drawFivePointStar(ctx, cx + Math.cos(ang) * ringR, cy + Math.sin(ang) * ringR, 8, 3.3);
        ctx.fill();
      }
      break;
    }

    case 'merdeka-star': {
      ctx.fillStyle = spec.secondaryAccent;
      ctx.globalAlpha = 0.85;
      drawFivePointStar(ctx, size - pad - 54, pad + 84, 34, 14);
      ctx.fill();
      break;
    }

    case 'usa-flag': {
      ctx.fillStyle = '#0A3161';
      drawRoundedRect(ctx, size - pad - 120, pad + 46, 120, 82, 10);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 4; c++) {
          drawFivePointStar(ctx, size - pad - 102 + c * 28, pad + 64 + r * 24, 6, 2.5);
          ctx.fill();
        }
      }
      break;
    }

    case 'ketupat': {
      const cx = size - pad - 60;
      const cy = pad + 88;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.4;
      ctx.strokeRect(cx - 32, cy - 32, 64, 64);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = spec.accentBg;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(-30, -30, 60, 60);
      ctx.globalAlpha = 0.7;
      ctx.strokeRect(-30, -30, 60, 60);
      ctx.restore();
      break;
    }

    case 'crescent': {
      const cx = size - pad - 56;
      const cy = pad + 88;
      ctx.fillStyle = spec.secondaryAccent;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.surfaceColor;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(cx + 14, cy - 8, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = spec.secondaryAccent;
      drawFivePointStar(ctx, cx + 22, cy - 10, 10, 4);
      ctx.fill();
      break;
    }

    case 'mihrab': {
      const cx = size - pad - 58;
      const cy = pad + 92;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(cx - 34, cy + 36);
      ctx.lineTo(cx - 34, cy - 6);
      ctx.quadraticCurveTo(cx - 34, cy - 42, cx, cy - 52);
      ctx.quadraticCurveTo(cx + 34, cy - 42, cx + 34, cy - 6);
      ctx.lineTo(cx + 34, cy + 36);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'holly': {
      const cx = size - pad - 58;
      const cy = pad + 84;
      ctx.fillStyle = '#166534';
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      ctx.ellipse(cx - 18, cy, 24, 12, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx + 18, cy + 4, 24, 12, 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#DC2626';
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(cx, cy - 4, 8, 0, Math.PI * 2);
      ctx.arc(cx - 10, cy + 8, 7, 0, Math.PI * 2);
      ctx.arc(cx + 9, cy + 9, 7, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'heart': {
      const cx = size - pad - 54;
      const cy = pad + 84;
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.moveTo(cx, cy + 28);
      ctx.bezierCurveTo(cx - 46, cy - 2, cx - 34, cy - 36, cx, cy - 12);
      ctx.bezierCurveTo(cx + 34, cy - 36, cx + 46, cy - 2, cx, cy + 28);
      ctx.stroke();
      break;
    }

    case 'mourning-ribbon': {
      const cx = size - pad - 54;
      const cy = pad + 86;
      ctx.strokeStyle = spec.isDarkSurface ? '#E4E4E7' : '#18181B';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.moveTo(cx - 20, cy + 34);
      ctx.bezierCurveTo(cx - 24, cy - 34, cx + 24, cy - 34, cx + 20, cy + 34);
      ctx.stroke();
      break;
    }

    case 'lantern': {
      const cx = size - pad - 54;
      const cy = pad + 88;
      ctx.fillStyle = spec.accentBg;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 28, 34, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = spec.secondaryAccent;
      ctx.fillRect(cx - 14, cy - 38, 28, 8);
      ctx.fillRect(cx - 14, cy + 30, 28, 8);
      break;
    }

    case 'frangipani':
    case 'lotus':
    case 'botanical': {
      const cx = size - pad - 56;
      const cy = pad + 86;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = 0.65;
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((Math.PI * 2 * i) / 5);
        ctx.beginPath();
        ctx.ellipse(0, -18, 10, 18, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'fireworks': {
      const cx = size - pad - 62;
      const cy = pad + 92;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.72;
      for (let i = 0; i < 12; i++) {
        const ang = (Math.PI * 2 * i) / 12;
        const r1 = i % 2 === 0 ? 16 : 22;
        const r2 = i % 2 === 0 ? 48 : 34;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.lineTo(cx + Math.cos(ang) * r2, cy + Math.sin(ang) * r2);
        ctx.stroke();
      }
      break;
    }

    case 'bunting': {
      const colors = ['#F43F5E', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6'];
      ctx.globalAlpha = 0.85;
      for (let i = 0; i < 5; i++) {
        const x = size - pad - 210 + i * 42;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.moveTo(x, pad + 38);
        ctx.lineTo(x + 34, pad + 38);
        ctx.lineTo(x + 17, pad + 72);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'rings': {
      const cx = size - pad - 60;
      const cy = pad + 86;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(cx - 14, cy, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = spec.accentColor;
      ctx.beginPath();
      ctx.arc(cx + 14, cy, 22, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'tumpeng': {
      const cx = size - pad - 56;
      const cy = pad + 92;
      ctx.fillStyle = spec.secondaryAccent;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 36);
      ctx.lineTo(cx - 32, cy + 28);
      ctx.lineTo(cx + 32, cy + 28);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 32, 40, 10, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }

    case 'broadsheet': {
      ctx.strokeStyle = spec.frameBorderColor;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.45;
      ctx.beginPath();
      ctx.moveTo(pad, pad + 96);
      ctx.lineTo(size - pad, pad + 96);
      ctx.stroke();
      break;
    }

    case 'terminal': {
      // macOS/POSIX titlebar strip at top of card
      ctx.fillStyle = spec.isDarkSurface ? '#1E293B' : '#E2E8F0';
      ctx.fillRect(0, 0, size, 68);
      const dots = ['#EF4444', '#F59E0B', '#10B981'];
      dots.forEach((col, i) => {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(pad + i * 28, 34, 9, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = spec.mutedColor;
      ctx.font = '600 22px "IBM Plex Mono", monospace';
      ctx.fillText('~/notes/article.md', pad + 106, 42);
      break;
    }

    case 'hacker': {
      ctx.strokeStyle = spec.accentColor;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.14;
      for (let gx = pad; gx < size - pad; gx += 64) {
        ctx.beginPath();
        ctx.moveTo(gx, pad);
        ctx.lineTo(gx, size - pad);
        ctx.stroke();
      }
      for (let gy = pad; gy < size - pad; gy += 64) {
        ctx.beginPath();
        ctx.moveTo(pad, gy);
        ctx.lineTo(size - pad, gy);
        ctx.stroke();
      }
      break;
    }

    case 'enso-hanko': {
      // Enso circle in background
      ctx.strokeStyle = spec.titleColor;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.08;
      ctx.beginPath();
      ctx.arc(size - 210, 270, 140, 0.25, Math.PI * 1.9);
      ctx.stroke();

      // Vermilion Hanko seal stamp in top-right
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = spec.accentBg;
      drawRoundedRect(ctx, size - pad - 68, pad + 44, 68, 68, 8);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(size - pad - 60, pad + 52, 52, 52);
      break;
    }

    case 'shield':
    case 'arch':
    case 'vatican-keys':
    case 'cockade':
    case 'compass': {
      const cx = size - pad - 56;
      const cy = pad + 86;
      ctx.strokeStyle = spec.secondaryAccent;
      ctx.lineWidth = 3.5;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = spec.accentBg;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = spec.secondaryAccent;
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    default:
      break;
  }
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function truncateLineWithEllipsis(
  ctx: CanvasRenderingContext2D,
  line: string,
  maxWidth: number
): string {
  let trimmed = line.trim();
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1).trimEnd();
  }
  return `${trimmed}…`;
}

function fitTitleForSquareCanvas(
  ctx: CanvasRenderingContext2D,
  rawTitle: string,
  fontStack: string,
  maxWidth: number,
  maxLines = 4,
  uppercase = false
): { fontSize: number; lineHeight: number; lines: string[] } {
  const displayTitle = uppercase ? rawTitle.trim().toUpperCase() : rawTitle.trim();
  const startSize = uppercase ? 78 : 82;
  const minSize = 42;

  for (let size = startSize; size >= minSize; size -= 4) {
    ctx.font = `700 ${size}px ${fontStack}`;
    const wrapped = wrapTextLines(ctx, displayTitle, maxWidth);
    if (wrapped.length <= maxLines) {
      return {
        fontSize: size,
        lineHeight: Math.round(size * 1.18),
        lines: wrapped,
      };
    }
  }

  // Fallback at minSize: clamp to maxLines with ellipsis
  ctx.font = `700 ${minSize}px ${fontStack}`;
  const wrapped = wrapTextLines(ctx, displayTitle, maxWidth);
  const clamped = wrapped.slice(0, maxLines);
  if (wrapped.length > maxLines && clamped.length > 0) {
    clamped[maxLines - 1] = truncateLineWithEllipsis(ctx, clamped[maxLines - 1], maxWidth);
  }
  return {
    fontSize: minSize,
    lineHeight: Math.round(minSize * 1.18),
    lines: clamped,
  };
}

function formatCoverDate(dateIso: string | undefined, language: SiteLanguage): string {
  try {
    const d = dateIso ? new Date(dateIso) : new Date();
    return d.toLocaleDateString(normalizeSiteLanguage(language), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return (dateIso || new Date().toISOString()).slice(0, 10);
  }
}

function extractCleanHost(baseUrl?: string, fallbackSiteTitle?: string): string {
  if (baseUrl?.trim()) {
    try {
      const u = new URL(baseUrl.trim());
      return u.host.replace(/^www\./, '');
    } catch {
      // ignore
    }
  }
  return (fallbackSiteTitle || 'Mind Log').trim().slice(0, 28);
}

/**
 * Menghasilkan gambar cover artikel 1:1 bujur sangkar (1080×1080 px, WebP)
 * di sisi browser menggunakan Canvas 2D berdasarkan gaya Hero, palet warna,
 * dan font Hero yang sedang aktif.
 */
export async function generateHeroSquareCover(
  input: HeroCoverGenerationInput
): Promise<CompressedImageResult> {
  const TARGET_SIZE: HeroCoverResolution =
    input.size === 540 || input.size === 1080 ? input.size : 720;
  const SIZE = 1080;
  const PAD = 82;
  const CONTENT_W = SIZE - PAD * 2;
  const en = isEnglishLang(input.language);

  const fontVar = resolveHeroFontFamily(input.heroFont || 'auto', input.heroStyle);
  const fontInfo = CSS_VAR_TO_FONT_STACK[fontVar] || CSS_VAR_TO_FONT_STACK['var(--font-display)'];
  const uiSansFont = '"Plus Jakarta Sans", "DM Sans", system-ui, sans-serif';
  const uiMonoFont = '"JetBrains Mono", ui-monospace, monospace';

  if (typeof document !== 'undefined' && 'fonts' in document) {
    await Promise.allSettled([
      document.fonts.load(`700 72px "${fontInfo.primary}"`),
      document.fonts.load(`400 72px "${fontInfo.primary}"`),
      document.fonts.load(`600 28px "Plus Jakarta Sans"`),
      document.fonts.load(`500 24px "JetBrains Mono"`),
      document.fonts.ready,
    ]);
  }

  const canvas = document.createElement('canvas');
  canvas.width = TARGET_SIZE;
  canvas.height = TARGET_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      en
        ? 'Your browser does not support Canvas 2D to generate article covers.'
        : 'Browser tidak mendukung Canvas 2D untuk membuat cover artikel.'
    );
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const scale = TARGET_SIZE / SIZE;
  ctx.scale(scale, scale);

  const spec = resolveCoverThemeSpec(
    input.heroStyle,
    input.paletteId,
    input.bgMode,
    input.heroAccentOverride
  );

  // 1. Background Surface
  if (spec.gradientColors) {
    const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    grad.addColorStop(0, spec.gradientColors[0]);
    grad.addColorStop(0.55, spec.gradientColors[1]);
    grad.addColorStop(1, spec.gradientColors[2] || spec.gradientColors[1]);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = spec.surfaceColor;
  }
  ctx.fillRect(0, 0, SIZE, SIZE);

  // Subtle ambient glow for vivid/editorial themes
  if (input.heroStyle === 'photo-overlay-editorial' || input.heroStyle === 'gradient-backdrop-search') {
    const glow = ctx.createRadialGradient(SIZE * 0.8, SIZE * 0.2, 40, SIZE * 0.8, SIZE * 0.2, 520);
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, SIZE, SIZE);
  }

  // 2. Top Color Ribbon(s)
  let ribbonY = 0;
  for (const band of spec.topBands) {
    ctx.fillStyle = band.color;
    ctx.fillRect(0, ribbonY, SIZE, band.height);
    ribbonY += band.height;
  }

  // 3. Outer & Optional Inner Double-Rule Frame
  if (input.heroStyle !== 'terminal') {
    ctx.strokeStyle = spec.frameBorderColor;
    ctx.lineWidth = 3;
    drawRoundedRect(ctx, 28, Math.max(28, ribbonY + 20), SIZE - 56, SIZE - Math.max(56, ribbonY + 48), 28);
    ctx.stroke();

    if (spec.doubleInnerBorder) {
      ctx.strokeStyle = spec.doubleInnerBorder;
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, 42, Math.max(42, ribbonY + 34), SIZE - 84, SIZE - Math.max(84, ribbonY + 76), 20);
      ctx.stroke();
    }
  }

  // 4. Theme Crest / Signature Motif
  drawCrestDecor(ctx, spec, SIZE, PAD);

  // 5. Top Header Metadata Strip (Brand Badge + Tags)
  const headerY = input.heroStyle === 'terminal' ? 116 : Math.max(PAD + 20, ribbonY + 64);
  const rawBadge =
    input.badgeTextOverride?.trim() ||
    (input.isFrontpage
      ? `${(input.siteTitle || 'Mind Log').trim()} · Frontpage`
      : (input.siteTitle || 'Mind Log').trim());
  const siteLabel = rawBadge.slice(0, 32);

  ctx.font = `700 24px ${uiSansFont}`;
  const brandTextW = ctx.measureText(siteLabel).width;
  const badgeW = Math.min(420, brandTextW + 40);
  const badgeH = 48;

  if (spec.centered) {
    const bx = (SIZE - badgeW) / 2;
    ctx.fillStyle = spec.accentBg;
    drawRoundedRect(ctx, bx, headerY, badgeW, badgeH, 12);
    ctx.fill();
    ctx.fillStyle = spec.accentOnBgText;
    ctx.textAlign = 'center';
    ctx.fillText(siteLabel, SIZE / 2, headerY + 32, badgeW - 24);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = spec.accentBg;
    drawRoundedRect(ctx, PAD, headerY, badgeW, badgeH, 12);
    ctx.fill();
    ctx.fillStyle = spec.accentOnBgText;
    ctx.fillText(siteLabel, PAD + 20, headerY + 32, badgeW - 36);
  }

  // Tags pill(s)
  const cleanTags = (input.tags || [])
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 2)
    .map((t) => `#${t}`);

  if (cleanTags.length > 0 && !spec.centered) {
    const tagStr = cleanTags.join('  ');
    ctx.font = `600 22px ${uiMonoFont}`;
    const tagX = PAD + badgeW + 22;
    const maxTagW = CONTENT_W - badgeW - 140;
    if (maxTagW > 120) {
      ctx.fillStyle = spec.accentColor;
      ctx.fillText(tagStr, tagX, headerY + 32, maxTagW);
    }
  }

  // 6. Main Styled H1 Title (Auto-Size + Max 4 Lines)
  const cleanTitle = (input.title || '').trim() || (en ? 'Untitled Note' : 'Catatan Tanpa Judul');
  const titleMaxW = spec.centered ? CONTENT_W - 36 : CONTENT_W;
  const fitted = fitTitleForSquareCanvas(
    ctx,
    cleanTitle,
    fontInfo.stack,
    titleMaxW,
    4,
    Boolean(fontInfo.uppercase || input.heroStyle === 'bold-display-block')
  );

  const totalTitleH = fitted.lines.length * fitted.lineHeight;
  const cleanQuote = (input.summary || '').trim();
  const titleStageTop = headerY + 96;
  const footerTop = SIZE - PAD - 78;
  const availableCenterH = footerTop - titleStageTop - (cleanQuote ? 128 : 28);
  const titleStartY =
    titleStageTop + Math.max(12, Math.round((availableCenterH - totalTitleH) / 2)) + fitted.fontSize * 0.82;

  ctx.textBaseline = 'alphabetic';

  fitted.lines.forEach((line, idx) => {
    const lineY = titleStartY + idx * fitted.lineHeight;
    const isLastLine = idx === fitted.lines.length - 1;
    const lineWeight =
      spec.highlightMode === 'weight-contrast' ? (isLastLine ? '800' : '300') : '700';

    ctx.font = `${lineWeight} ${fitted.fontSize}px ${fontInfo.stack}`;

    if (spec.centered) {
      ctx.textAlign = 'center';
      ctx.fillStyle =
        isLastLine && spec.highlightMode === 'last-words-tint'
          ? spec.accentColor
          : spec.titleColor;
      ctx.fillText(line, SIZE / 2, lineY, titleMaxW);
      if (isLastLine && spec.highlightMode === 'doodle-underline') {
        const lw = Math.min(titleMaxW, ctx.measureText(line).width);
        ctx.strokeStyle = spec.secondaryAccent;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(SIZE / 2 - lw / 2, lineY + 14);
        ctx.quadraticCurveTo(SIZE / 2, lineY + 24, SIZE / 2 + lw / 2, lineY + 12);
        ctx.stroke();
      }
      ctx.textAlign = 'left';
      return;
    }

    if (isLastLine && spec.highlightMode === 'last-line-block') {
      const measuredW = Math.min(titleMaxW - 12, ctx.measureText(line).width);
      ctx.fillStyle = spec.accentBg;
      drawRoundedRect(
        ctx,
        PAD - 8,
        lineY - fitted.fontSize * 0.84,
        measuredW + 28,
        fitted.fontSize * 1.12,
        12
      );
      ctx.fill();
      ctx.fillStyle = spec.accentOnBgText;
      ctx.fillText(line, PAD + 6, lineY, titleMaxW);
      return;
    }

    if (isLastLine && spec.highlightMode === 'last-words-box') {
      const words = line.split(/\s+/).filter(Boolean);
      if (words.length >= 2) {
        const lastWord = words[words.length - 1];
        const prefix = `${words.slice(0, -1).join(' ')} `;
        const prefixW = ctx.measureText(prefix).width;
        const lastW = ctx.measureText(lastWord).width;

        ctx.fillStyle = spec.titleColor;
        ctx.fillText(prefix, PAD, lineY, titleMaxW);

        if (PAD + prefixW + lastW + 22 <= PAD + titleMaxW + 16) {
          ctx.fillStyle = spec.accentBg;
          drawRoundedRect(
            ctx,
            PAD + prefixW - 4,
            lineY - fitted.fontSize * 0.84,
            lastW + 24,
            fitted.fontSize * 1.1,
            12
          );
          ctx.fill();
          ctx.fillStyle = spec.accentOnBgText;
          ctx.fillText(lastWord, PAD + prefixW + 8, lineY);
        } else {
          ctx.fillStyle = spec.accentColor;
          ctx.fillText(lastWord, PAD + prefixW, lineY, Math.max(80, titleMaxW - prefixW));
        }
        return;
      }
    }

    if (isLastLine && (spec.highlightMode === 'last-words-tint' || spec.highlightMode === 'weight-contrast')) {
      ctx.fillStyle = spec.highlightMode === 'weight-contrast' ? '#ffffff' : spec.accentColor;
      ctx.fillText(line, PAD, lineY, titleMaxW);
      return;
    }

    ctx.fillStyle = spec.titleColor;
    ctx.fillText(line, PAD, lineY, titleMaxW);
  });

  // 7. Excerpt / Quote Strip below Title
  if (cleanQuote) {
    const quoteTop = titleStartY + (fitted.lines.length - 1) * fitted.lineHeight + 38;
    const maxQuoteBottom = footerTop - 24;
    if (quoteTop + 56 < maxQuoteBottom) {
      ctx.font = `400 26px ${uiSansFont}`;
      const qLines = wrapTextLines(ctx, cleanQuote, CONTENT_W - (spec.centered ? 60 : 44)).slice(0, 2);
      if (qLines.length === 2 && wrapTextLines(ctx, cleanQuote, CONTENT_W - 44).length > 2) {
        qLines[1] = truncateLineWithEllipsis(ctx, qLines[1], CONTENT_W - 44);
      }

      const boxH = qLines.length * 36 + 24;
      if (spec.centered) {
        ctx.textAlign = 'center';
        ctx.fillStyle = spec.mutedColor;
        qLines.forEach((ql, qi) => {
          ctx.fillText(ql, SIZE / 2, quoteTop + 34 + qi * 36, CONTENT_W - 40);
        });
        ctx.textAlign = 'left';
      } else {
        ctx.fillStyle = spec.quoteBgColor;
        drawRoundedRect(ctx, PAD, quoteTop, CONTENT_W, boxH, 14);
        ctx.fill();

        ctx.fillStyle = spec.quoteBorderColor;
        ctx.fillRect(PAD, quoteTop + 10, 5, boxH - 20);

        ctx.fillStyle = spec.mutedColor;
        qLines.forEach((ql, qi) => {
          ctx.fillText(ql, PAD + 22, quoteTop + 36 + qi * 36, CONTENT_W - 38);
        });
      }
    }
  }

  // 8. Bottom Metadata Footer (Author · Date · Reading Time · Host)
  ctx.strokeStyle = spec.frameBorderColor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, footerTop);
  ctx.lineTo(SIZE - PAD, footerTop);
  ctx.stroke();

  const metaY = footerTop + 46;
  const authorText = (input.author || 'Mind Log').trim().slice(0, 28);
  const dateText = formatCoverDate(input.dateIso, input.language);
  const readMin = Math.max(1, Number(input.readingTimeMin) || 1);
  const countVal = Math.max(0, Number(input.articleCount) || 0);
  const secondMeta = input.isFrontpage
    ? en
      ? `${countVal} ${countVal === 1 ? 'Article' : 'Articles'}`
      : `${countVal} Artikel`
    : en
    ? `${readMin} min read`
    : `${readMin} mnt baca`;
  const leftMeta = `${authorText}  ·  ${secondMeta}  ·  ${dateText}`;

  ctx.font = `600 22px ${uiSansFont}`;
  ctx.fillStyle = spec.mutedColor;
  ctx.fillText(leftMeta, PAD, metaY, CONTENT_W - 220);

  const rightMeta = cleanTags.length > 0 && spec.centered
    ? cleanTags.join(' ')
    : extractCleanHost(input.siteBaseUrl, input.siteTitle);
  ctx.font = `600 21px ${uiMonoFont}`;
  ctx.fillStyle = spec.accentColor;
  ctx.textAlign = 'right';
  ctx.fillText(rightMeta, SIZE - PAD, metaY, 260);
  ctx.textAlign = 'left';

  // 9. Compress to JPEG (<= 270 KB for universal WhatsApp/OG preview) or WebP
  const outputFormat = input.format === 'webp' ? 'image/webp' : 'image/jpeg';
  const outputExt = outputFormat === 'image/jpeg' ? 'jpg' : 'webp';
  const maxBytes = outputFormat === 'image/jpeg' ? 270 * 1024 : 450 * 1024;
  const toBlobAsync = (q: number) =>
    new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => {
          if (b) resolve(b);
          else
            reject(
              new Error(
                en
                  ? `Failed to convert Hero cover to ${outputExt.toUpperCase()} image.`
                  : `Gagal mengonversi cover Hero menjadi gambar ${outputExt.toUpperCase()}.`
              )
            );
        },
        outputFormat,
        q
      );
    });

  let quality = 0.88;
  let blob = await toBlobAsync(quality);
  while (blob.size > maxBytes && quality > 0.45) {
    quality = Math.max(0.45, quality - 0.1);
    blob = await toBlobAsync(quality);
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () =>
      reject(
        new Error(
          en
            ? `Failed to read ${outputExt.toUpperCase()} cover data.`
            : `Gagal membaca data cover ${outputExt.toUpperCase()}.`
        )
      );
    reader.readAsDataURL(blob);
  });

  const base64 = dataUrl.split(',')[1] || '';
  const slugPart = (input.title || 'cover')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const filePrefix = input.isFrontpage ? 'frontpage-hero' : `hero-cover-${slugPart || 'article'}`;

  return {
    blob,
    base64,
    dataUrl,
    filename: `${filePrefix}-${TARGET_SIZE}-${Date.now().toString(36)}.${outputExt}`,
    mimeType: outputFormat,
    width: TARGET_SIZE,
    height: TARGET_SIZE,
    sizeBytes: blob.size,
    originalSizeBytes: blob.size,
  };
}
