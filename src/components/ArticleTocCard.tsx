import { ArrowDown, ArrowUp, ChevronDown, ChevronUp } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  generateHarmonizedHeroPalette,
  resolveHeroFontFamily,
} from '../lib/heroThemes';
import { isEnglishLang } from '../lib/i18n';
import type { ArticleTocItem } from '../lib/markdown';
import type {
  HeroFontId,
  HeroStyleId,
  SiteLanguage,
  ThemePaletteId,
} from '../types/note';

export type ArticleTocRenderVariant = 'sidebar' | 'horizontal';

interface ArticleTocCardProps {
  items: ArticleTocItem[];
  heroStyle: HeroStyleId;
  heroFont?: HeroFontId;
  heroAccentOverride?: string;
  paletteId: ThemePaletteId;
  isDark: boolean;
  language: SiteLanguage;
  layoutVariant?: ArticleTocRenderVariant;
  onScrollTop?: () => void;
  onScrollBottom?: () => void;
}

interface MiniHeroTocSkin {
  variant: 'filled-header' | 'broadsheet' | 'terminal' | 'washi';
  cardBg: string;
  cardBorder: string;
  headerBg: string;
  headerText: string;
  headerBorderBottom: string;
  badgeBg: string;
  badgeText: string;
  dividerColor: string;
  numberColor: string;
  titleColor: string;
  mutedColor: string;
  hoverBg: string;
  headerFont: string;
  itemFont: string;
  cardClass: string;
  formatNumber: (index: number) => string;
}

function toRoman(num: number): string {
  const map: Array<[number, string]> = [
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, num);
  let out = '';
  for (const [val, sym] of map) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function padTwo(idx: number): string {
  const n = idx + 1;
  return n < 10 ? `0${n}` : `${n}`;
}

function resolveMiniHeroTocSkin(
  heroStyle: HeroStyleId,
  heroFont: HeroFontId | undefined,
  paletteId: ThemePaletteId,
  isDark: boolean,
  heroAccentOverride?: string
): MiniHeroTocSkin {
  const hp = generateHarmonizedHeroPalette(
    paletteId,
    isDark ? 'dark' : 'light',
    heroAccentOverride
  );
  const resolvedFont = resolveHeroFontFamily(heroFont, heroStyle);
  const customFontActive = Boolean(heroFont && heroFont !== 'auto');

  const pickFonts = (defaultHeaderFont: string, defaultItemFont: string) => ({
    headerFont: customFontActive ? resolvedFont : defaultHeaderFont,
    itemFont: customFontActive ? resolvedFont : defaultItemFont,
  });

  const baseCardBg = isDark ? 'rgba(15, 23, 42, 0.86)' : '#FFFFFF';
  const baseBorder = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(15, 23, 42, 0.14)';
  const baseDivider = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(148, 163, 184, 0.25)';
  const baseTitle = isDark ? '#F8FAFC' : '#0F172A';
  const baseMuted = isDark ? '#94A3B8' : '#64748B';
  const baseHover = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.025)';

  // 1. USA University (Persis gaya mini Campus Dispatch)
  if (heroStyle === 'usa-university') {
    const fonts = pickFonts('var(--font-collegiate)', 'var(--font-ivy)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(11, 18, 34, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(15, 23, 42, 0.15)',
      headerBg: hp.primary,
      headerText: hp.onPrimaryText,
      headerBorderBottom: hp.secondary,
      badgeBg: hp.secondary,
      badgeText: hp.onSecondaryText,
      dividerColor: baseDivider,
      numberColor: hp.secondaryText,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => padTwo(i),
    };
  }

  // 2. USA Church
  if (heroStyle === 'usa-church') {
    const fonts = pickFonts('var(--font-chapel)', 'var(--font-sacred)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 23, 42, 0.84)' : '#FDFCF8',
      cardBorder: baseBorder,
      headerBg: hp.primary,
      headerText: hp.onPrimaryText,
      headerBorderBottom: hp.secondary,
      badgeBg: hp.secondary,
      badgeText: hp.onSecondaryText,
      dividerColor: baseDivider,
      numberColor: hp.secondaryText,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 3. USA Patriot Flag
  if (heroStyle === 'usa-patriot-flag') {
    const unionNavy = '#0A3161';
    const flagRed = hp.isManualOverride ? hp.primary : '#B31942';
    const fonts = pickFonts('var(--font-patriot)', 'var(--font-heritage)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 23, 42, 0.88)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(10, 49, 97, 0.2)',
      headerBg: unionNavy,
      headerText: '#FFFFFF',
      headerBorderBottom: flagRed,
      badgeBg: flagRed,
      badgeText: '#FFFFFF',
      dividerColor: baseDivider,
      numberColor: isDark ? '#FB7185' : flagRed,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `★ ${padTwo(i)}`,
    };
  }

  // 4. Kemerdekaan Indonesia
  if (heroStyle === 'kemerdekaan-indonesia') {
    const merah = hp.isManualOverride ? hp.primary : '#C8102E';
    const emas = '#D4AF37';
    const fonts = pickFonts('var(--font-merdeka)', 'var(--font-proklamasi)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(20, 14, 16, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.3)' : 'rgba(200, 16, 46, 0.22)',
      headerBg: merah,
      headerText: '#FFFFFF',
      headerBorderBottom: emas,
      badgeBg: emas,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(212, 175, 55, 0.16)' : 'rgba(200, 16, 46, 0.12)',
      numberColor: isDark ? emas : merah,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => padTwo(i),
    };
  }

  // 5. Vatican City
  if (heroStyle === 'vatican-city') {
    const vaticanBurgundy = hp.isManualOverride ? hp.primary : '#5C0E22';
    const papalGold = '#D4AF37';
    const fonts = pickFonts('var(--font-vatican)', 'var(--font-apostolic)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(24, 18, 28, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.28)' : 'rgba(212, 175, 55, 0.45)',
      headerBg: vaticanBurgundy,
      headerText: '#FFFFFF',
      headerBorderBottom: papalGold,
      badgeBg: '#F4C430',
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(212, 175, 55, 0.16)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? '#FDE68A' : '#92400E',
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${toRoman(i + 1)}.`,
    };
  }

  // 6. France Revolution
  if (heroStyle === 'france-revolution') {
    const bleu = hp.isManualOverride ? hp.primary : '#002654';
    const rouge = '#CE1126';
    const fonts = pickFonts('var(--font-revolution)', 'var(--font-gazette)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 23, 42, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(0, 38, 84, 0.2)',
      headerBg: bleu,
      headerText: '#FFFFFF',
      headerBorderBottom: rouge,
      badgeBg: rouge,
      badgeText: '#FFFFFF',
      dividerColor: baseDivider,
      numberColor: isDark ? '#F87171' : rouge,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `N°${i + 1}`,
    };
  }

  // 7. Christmas
  if (heroStyle === 'christmas') {
    const pineGreen = hp.isManualOverride ? hp.primary : '#14532D';
    const hollyRed = '#B91C1C';
    const gold = '#D4AF37';
    const fonts = pickFonts('var(--font-christmas)', 'var(--font-yuletide)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(10, 24, 16, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.28)' : 'rgba(20, 83, 45, 0.22)',
      headerBg: pineGreen,
      headerText: '#FFFFFF',
      headerBorderBottom: gold,
      badgeBg: hollyRed,
      badgeText: '#FFFFFF',
      dividerColor: isDark ? 'rgba(212, 175, 55, 0.16)' : 'rgba(20, 83, 45, 0.14)',
      numberColor: isDark ? gold : hollyRed,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `✦ ${padTwo(i)}`,
    };
  }

  // 8. Valentine's Day
  if (heroStyle === 'valentines-day') {
    const rose = hp.isManualOverride ? hp.primary : '#9F1239';
    const blush = '#FBCFE8';
    const fonts = pickFonts('var(--font-valentine)', 'var(--font-sacred)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(28, 12, 20, 0.9)' : '#FFFDFD',
      cardBorder: isDark ? 'rgba(244, 114, 182, 0.28)' : 'rgba(159, 18, 57, 0.2)',
      headerBg: rose,
      headerText: '#FFFFFF',
      headerBorderBottom: '#F43F5E',
      badgeBg: blush,
      badgeText: '#881337',
      dividerColor: isDark ? 'rgba(244, 114, 182, 0.16)' : 'rgba(159, 18, 57, 0.12)',
      numberColor: isDark ? '#F472B6' : rose,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `♥ ${padTwo(i)}`,
    };
  }

  // 9. Euro Flag
  if (heroStyle === 'euro-flag') {
    const reflexBlue = hp.isManualOverride ? hp.primary : '#003399';
    const euroGold = '#FFCC00';
    const fonts = pickFonts('var(--font-euro)', 'var(--font-europa)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(10, 20, 48, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(255, 204, 0, 0.28)' : 'rgba(0, 51, 153, 0.22)',
      headerBg: reflexBlue,
      headerText: '#FFFFFF',
      headerBorderBottom: euroGold,
      badgeBg: euroGold,
      badgeText: '#0F172A',
      dividerColor: baseDivider,
      numberColor: isDark ? euroGold : reflexBlue,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `★ ${padTwo(i)}`,
    };
  }

  // 10. Berduka Cita
  if (heroStyle === 'berduka-cita') {
    const slateInk = hp.isManualOverride ? hp.primary : '#18181B';
    const fonts = pickFonts('var(--font-memoriam)', 'var(--font-elegy)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? '#111113' : '#FAFAFA',
      cardBorder: isDark ? 'rgba(161, 161, 170, 0.24)' : 'rgba(39, 39, 42, 0.2)',
      headerBg: slateInk,
      headerText: '#F4F4F5',
      headerBorderBottom: '#94A3B8',
      badgeBg: '#3F3F46',
      badgeText: '#F4F4F5',
      dividerColor: isDark ? 'rgba(161, 161, 170, 0.14)' : 'rgba(39, 39, 42, 0.12)',
      numberColor: isDark ? '#D4D4D8' : '#3F3F46',
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 11. Idul Fitri
  if (heroStyle === 'idul-fitri') {
    const eidEmerald = hp.isManualOverride ? hp.primary : '#047857';
    const eidGold = '#D4AF37';
    const fonts = pickFonts('var(--font-messiri)', 'var(--font-amiri)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(9, 26, 20, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.28)' : 'rgba(4, 120, 87, 0.2)',
      headerBg: eidEmerald,
      headerText: '#FFFFFF',
      headerBorderBottom: eidGold,
      badgeBg: eidGold,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(4, 120, 87, 0.35)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? eidGold : eidEmerald,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `✦ ${padTwo(i)}`,
    };
  }

  // 12. Ramadhan
  if (heroStyle === 'ramadhan') {
    const nightIndigo = hp.isManualOverride ? hp.primary : '#1E1B4B';
    const lanternGold = '#EAB308';
    const fonts = pickFonts('var(--font-philosopher)', 'var(--font-amiri)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 20, 44, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(234, 179, 8, 0.3)' : 'rgba(30, 27, 75, 0.2)',
      headerBg: nightIndigo,
      headerText: '#FFFFFF',
      headerBorderBottom: lanternGold,
      badgeBg: lanternGold,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(49, 46, 129, 0.5)' : baseDivider,
      numberColor: isDark ? lanternGold : nightIndigo,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `☽ ${padTwo(i)}`,
    };
  }

  // 13. Idul Adha
  if (heroStyle === 'idul-adha') {
    const desertBronze = hp.isManualOverride ? hp.primary : '#92400E';
    const charcoal = '#1C1917';
    const gold = '#D4AF37';
    const fonts = pickFonts('var(--font-messiri)', 'var(--font-proklamasi)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(24, 18, 13, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.28)' : 'rgba(146, 64, 14, 0.22)',
      headerBg: charcoal,
      headerText: '#FFFFFF',
      headerBorderBottom: gold,
      badgeBg: gold,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(146, 64, 14, 0.3)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? gold : desertBronze,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 14. Imlek
  if (heroStyle === 'imlek') {
    const vermilion = hp.isManualOverride ? hp.primary : '#C8102E';
    const imperialGold = '#E5A93C';
    const fonts = pickFonts('var(--font-philosopher)', 'var(--font-europa)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(30, 10, 13, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(229, 169, 60, 0.3)' : 'rgba(200, 16, 46, 0.2)',
      headerBg: vermilion,
      headerText: '#FFFFFF',
      headerBorderBottom: imperialGold,
      badgeBg: imperialGold,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(153, 27, 27, 0.35)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? imperialGold : vermilion,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `❖ ${padTwo(i)}`,
    };
  }

  // 15. Nyepi
  if (heroStyle === 'nyepi') {
    const basalt = hp.isManualOverride ? hp.primary : '#44403C';
    const gold = '#CA8A04';
    const fonts = pickFonts('var(--font-prata)', 'var(--font-elegy)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? '#141412' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(168, 162, 158, 0.24)' : 'rgba(68, 64, 60, 0.2)',
      headerBg: basalt,
      headerText: '#FFFFFF',
      headerBorderBottom: gold,
      badgeBg: gold,
      badgeText: '#FFFFFF',
      dividerColor: isDark ? 'rgba(168, 162, 158, 0.16)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? '#FACC15' : '#A16207',
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 16. Waisak
  if (heroStyle === 'waisak') {
    const dharmaBlue = hp.isManualOverride ? hp.primary : '#1E3A8A';
    const saffron = '#D97706';
    const fonts = pickFonts('var(--font-philosopher)', 'var(--font-yuletide)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(18, 22, 38, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(217, 119, 6, 0.3)' : 'rgba(30, 58, 138, 0.2)',
      headerBg: dharmaBlue,
      headerText: '#FFFFFF',
      headerBorderBottom: saffron,
      badgeBg: '#F59E0B',
      badgeText: '#0F172A',
      dividerColor: baseDivider,
      numberColor: isDark ? '#FBBF24' : saffron,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `☸ ${padTwo(i)}`,
    };
  }

  // 17. Hari Ibu
  if (heroStyle === 'hari-ibu') {
    const warmRose = hp.isManualOverride ? hp.primary : '#9D174D';
    const gold = '#D97706';
    const fonts = pickFonts('var(--font-sacred)', 'var(--font-sacred)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(28, 16, 24, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(244, 114, 182, 0.25)' : 'rgba(157, 23, 77, 0.2)',
      headerBg: warmRose,
      headerText: '#FFFFFF',
      headerBorderBottom: gold,
      badgeBg: '#FDE68A',
      badgeText: '#78350F',
      dividerColor: isDark ? 'rgba(244, 114, 182, 0.15)' : 'rgba(157, 23, 77, 0.12)',
      numberColor: isDark ? '#F9A8D4' : warmRose,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `❀ ${padTwo(i)}`,
    };
  }

  // 18. Hari Ayah
  if (heroStyle === 'hari-ayah') {
    const navy = hp.isManualOverride ? hp.primary : '#1E3A5F';
    const cognac = '#B45309';
    const fonts = pickFonts('var(--font-vollkorn)', 'var(--font-proklamasi)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 23, 42, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(180, 83, 9, 0.3)' : 'rgba(30, 58, 95, 0.2)',
      headerBg: navy,
      headerText: '#FFFFFF',
      headerBorderBottom: cognac,
      badgeBg: cognac,
      badgeText: '#FFFFFF',
      dividerColor: baseDivider,
      numberColor: isDark ? '#FBBF24' : cognac,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 19. Tahun Baru
  if (heroStyle === 'tahun-baru') {
    const midnight = hp.isManualOverride ? hp.primary : '#0F172A';
    const galaGold = '#D4AF37';
    const fonts = pickFonts('var(--font-abril)', 'var(--font-outfit)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? '#0B0F19' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.34)' : 'rgba(15, 23, 42, 0.18)',
      headerBg: midnight,
      headerText: '#FFFFFF',
      headerBorderBottom: galaGold,
      badgeBg: galaGold,
      badgeText: '#0F172A',
      dividerColor: isDark ? 'rgba(212, 175, 55, 0.18)' : baseDivider,
      numberColor: isDark ? galaGold : '#B45309',
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `✦ ${padTwo(i)}`,
    };
  }

  // 20. Ulang Tahun
  if (heroStyle === 'ulang-tahun') {
    const partyBlue = hp.isManualOverride ? hp.primary : '#2563EB';
    const partyGold = '#FACC15';
    const fonts = pickFonts('var(--font-fredoka)', 'var(--font-display)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(15, 23, 42, 0.9)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(250, 204, 21, 0.3)' : 'rgba(37, 99, 235, 0.2)',
      headerBg: partyBlue,
      headerText: '#FFFFFF',
      headerBorderBottom: partyGold,
      badgeBg: partyGold,
      badgeText: '#0F172A',
      dividerColor: baseDivider,
      numberColor: isDark ? partyGold : '#D97706',
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `★ ${padTwo(i)}`,
    };
  }

  // 21. Anniversary
  if (heroStyle === 'anniversary') {
    const plumWine = hp.isManualOverride ? hp.primary : '#581C87';
    const pearlGold = '#D4AF37';
    const fonts = pickFonts('var(--font-sacred)', 'var(--font-sacred)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(24, 14, 34, 0.9)' : '#FFFDF9',
      cardBorder: isDark ? 'rgba(212, 175, 55, 0.28)' : 'rgba(88, 28, 135, 0.2)',
      headerBg: plumWine,
      headerText: '#FFFFFF',
      headerBorderBottom: pearlGold,
      badgeBg: '#FDE68A',
      badgeText: '#3B0764',
      dividerColor: isDark ? 'rgba(212, 175, 55, 0.16)' : baseDivider,
      numberColor: isDark ? pearlGold : plumWine,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 22. Syukuran
  if (heroStyle === 'syukuran') {
    const pandan = hp.isManualOverride ? hp.primary : '#15803D';
    const saffron = '#EAB308';
    const fonts = pickFonts('var(--font-vollkorn)', 'var(--font-proklamasi)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(12, 24, 16, 0.92)' : '#FFFFFF',
      cardBorder: isDark ? 'rgba(234, 179, 8, 0.28)' : 'rgba(21, 128, 61, 0.22)',
      headerBg: pandan,
      headerText: '#FFFFFF',
      headerBorderBottom: saffron,
      badgeBg: '#FACC15',
      badgeText: '#0F172A',
      dividerColor: baseDivider,
      numberColor: isDark ? saffron : pandan,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `${padTwo(i)}.`,
    };
  }

  // 23. Koran Klasik (Broadsheet vintage print column)
  if (heroStyle === 'koran-klasik') {
    const pressCrimson = hp.isManualOverride ? hp.primary : '#991B1B';
    const fonts = pickFonts('var(--font-gazette)', 'var(--font-broadsheet)');
    return {
      variant: 'broadsheet',
      cardBg: isDark ? '#141311' : '#F4EFE6',
      cardBorder: isDark ? 'rgba(214, 211, 209, 0.28)' : '#171717',
      headerBg: 'transparent',
      headerText: isDark ? '#FCA5A5' : pressCrimson,
      headerBorderBottom: isDark ? 'rgba(214, 211, 209, 0.28)' : '#171717',
      badgeBg: isDark ? '#F5F2EB' : '#171717',
      badgeText: isDark ? '#141311' : '#F4EFE6',
      dividerColor: isDark ? 'rgba(214, 211, 209, 0.16)' : 'rgba(23, 23, 23, 0.22)',
      numberColor: isDark ? '#FCA5A5' : pressCrimson,
      titleColor: isDark ? '#F5F2EB' : '#171717',
      mutedColor: isDark ? '#A8A29E' : '#57534E',
      hoverBg: isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(23, 23, 23, 0.04)',
      cardClass: 'rounded-xl border-2 shadow-xs',
      ...fonts,
      formatNumber: (i) => `§${i + 1}`,
    };
  }

  // 24. Terminal (POSIX Window Chrome)
  if (heroStyle === 'terminal') {
    const promptGreen = isDark ? '#34D399' : '#059669';
    const fonts = pickFonts('var(--font-ibm-mono)', 'var(--font-ibm-mono)');
    return {
      variant: 'terminal',
      cardBg: isDark ? '#0B1118' : '#FFFFFF',
      cardBorder: isDark ? '#334155' : '#CBD5E1',
      headerBg: isDark ? '#1E293B' : '#E2E8F0',
      headerText: isDark ? '#E2E8F0' : '#1E293B',
      headerBorderBottom: isDark ? '#334155' : '#CBD5E1',
      badgeBg: isDark ? '#059669' : '#0F172A',
      badgeText: '#FFFFFF',
      dividerColor: isDark ? '#1E293B' : '#E2E8F0',
      numberColor: promptGreen,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => `$ ${padTwo(i)}`,
    };
  }

  // 25. Hacker (Matrix Green Grid)
  if (heroStyle === 'hacker') {
    const matrixBright = hp.isManualOverride ? hp.primary : '#16A34A';
    const matrixGreen = isDark ? '#4ADE80' : '#15803D';
    const fonts = pickFonts('var(--font-tech-mono)', 'var(--font-tech-mono)');
    return {
      variant: 'filled-header',
      cardBg: isDark ? 'rgba(5, 22, 12, 0.94)' : '#F7FDF9',
      cardBorder: isDark ? 'rgba(74, 222, 128, 0.35)' : 'rgba(21, 128, 61, 0.25)',
      headerBg: matrixBright,
      headerText: '#FFFFFF',
      headerBorderBottom: matrixGreen,
      badgeBg: isDark ? '#052E16' : '#14532D',
      badgeText: '#86EFAC',
      dividerColor: isDark ? 'rgba(74, 222, 128, 0.16)' : 'rgba(21, 128, 61, 0.14)',
      numberColor: matrixGreen,
      titleColor: baseTitle,
      mutedColor: baseMuted,
      hoverBg: baseHover,
      cardClass: 'rounded-lg border shadow-xs',
      ...fonts,
      formatNumber: (i) => `[${padTwo(i)}]`,
    };
  }

  // 26. Jepang Minimalis (Washi + Hanko Seal)
  if (heroStyle === 'jepang-minimalis') {
    const hankoRed = hp.isManualOverride ? hp.primary : '#C82822';
    const fonts = pickFonts('var(--font-zen)', 'var(--font-mincho)');
    return {
      variant: 'washi',
      cardBg: isDark ? '#11100E' : '#F7F4ED',
      cardBorder: isDark ? 'rgba(214, 211, 205, 0.2)' : '#D6D3CD',
      headerBg: 'transparent',
      headerText: isDark ? '#F5F2EB' : '#1C1917',
      headerBorderBottom: isDark ? 'rgba(214, 211, 205, 0.16)' : '#D6D3CD',
      badgeBg: hankoRed,
      badgeText: '#FFFFFF',
      dividerColor: isDark ? 'rgba(214, 211, 205, 0.12)' : 'rgba(120, 113, 108, 0.18)',
      numberColor: isDark ? '#F87171' : hankoRed,
      titleColor: isDark ? '#F5F2EB' : '#1C1917',
      mutedColor: isDark ? '#A8A29E' : '#78716C',
      hoverBg: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(28, 25, 23, 0.03)',
      cardClass: 'rounded-md border shadow-xs',
      ...fonts,
      formatNumber: (i) => (i < 9 ? `一〇${i + 1}` : `${padTwo(i)}`),
    };
  }

  // 27–36. Editorial & Modern Hero Styles (menyesuaikan palet aktif + gaya kartu masing-masing)
  const isDarkStatement =
    heroStyle === 'minimalist-dark-statement' || heroStyle === 'editorial-serif-boxed';
  const fonts = pickFonts(
    resolvedFont,
    heroStyle === 'editorial-serif-boxed' ? 'var(--font-fraunces)' : resolvedFont
  );

  if (heroStyle === 'minimalist-dark-statement') {
    return {
      variant: 'filled-header',
      cardBg: '#0B1220',
      cardBorder: 'rgba(148, 163, 184, 0.24)',
      headerBg: '#111827',
      headerText: '#F8FAFC',
      headerBorderBottom: hp.darkSurfaceSecondary,
      badgeBg: hp.darkSurfaceAccent,
      badgeText: '#0B1120',
      dividerColor: 'rgba(148, 163, 184, 0.16)',
      numberColor: hp.darkSurfaceSecondary,
      titleColor: '#F8FAFC',
      mutedColor: '#94A3B8',
      hoverBg: 'rgba(255, 255, 255, 0.04)',
      cardClass: 'rounded-xl border shadow-xs',
      ...fonts,
      formatNumber: (i) => padTwo(i),
    };
  }

  return {
    variant: 'filled-header',
    cardBg: baseCardBg,
    cardBorder:
      heroStyle === 'typographic-poster-frame'
        ? isDark
          ? 'rgba(148, 163, 184, 0.38)'
          : 'rgba(15, 23, 42, 0.25)'
        : baseBorder,
    headerBg: isDarkStatement ? '#0F172A' : hp.primary,
    headerText: isDarkStatement ? '#F8FAFC' : hp.onPrimaryText,
    headerBorderBottom: hp.secondary,
    badgeBg: hp.secondary,
    badgeText: hp.onSecondaryText,
    dividerColor: baseDivider,
    numberColor: hp.secondaryText,
    titleColor: baseTitle,
    mutedColor: baseMuted,
    hoverBg: baseHover,
    cardClass:
      heroStyle === 'typographic-poster-frame'
        ? 'rounded-xl border'
        : 'rounded-xl border shadow-xs',
    ...fonts,
    formatNumber: (i) =>
      heroStyle === 'editorial-serif-boxed' || heroStyle === 'bold-display-block'
        ? padTwo(i)
        : `${padTwo(i)}.`,
  };
}

export function ArticleTocCard({
  items,
  heroStyle,
  heroFont = 'auto',
  heroAccentOverride,
  paletteId,
  isDark,
  language,
  layoutVariant = 'horizontal',
  onScrollTop,
  onScrollBottom,
}: ArticleTocCardProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(items[0]?.id ?? null);
  const listRef = useRef<HTMLOListElement | null>(null);
  const en = isEnglishLang(language);

  const skin = useMemo(
    () =>
      resolveMiniHeroTocSkin(
        heroStyle,
        heroFont,
        paletteId,
        isDark,
        heroAccentOverride
      ),
    [heroStyle, heroFont, paletteId, isDark, heroAccentOverride]
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !items || items.length === 0) {
      return;
    }

    const resolveActiveHeading = () => {
      const elements = items
        .map((item) => ({
          id: item.id,
          el: document.getElementById(item.id),
        }))
        .filter((entry): entry is { id: string; el: HTMLElement } => entry.el !== null);

      if (elements.length === 0) return;

      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48;
      if (nearBottom) {
        setActiveId(elements[elements.length - 1].id);
        return;
      }

      const thresholdPx = 140;
      let currentId = elements[0].id;
      for (const entry of elements) {
        const top = entry.el.getBoundingClientRect().top;
        if (top <= thresholdPx) {
          currentId = entry.id;
        } else {
          break;
        }
      }
      setActiveId(currentId);
    };

    let rafId = 0;
    const scheduleUpdate = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        resolveActiveHeading();
      });
    };

    resolveActiveHeading();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
    };
  }, [items]);

  const isSidebar = layoutVariant === 'sidebar';

  useEffect(() => {
    if (!isSidebar || collapsed || !activeId) return;
    const listEl = listRef.current;
    if (!listEl || listEl.scrollHeight <= listEl.clientHeight + 4) return;
    const activeLink = listEl.querySelector<HTMLElement>(
      `[data-toc-id="${CSS.escape(activeId)}"]`
    );
    if (!activeLink) return;

    const itemTop = activeLink.offsetTop;
    const itemBottom = itemTop + activeLink.offsetHeight;
    const viewTop = listEl.scrollTop;
    const viewBottom = viewTop + listEl.clientHeight;
    const padding = 24;

    if (itemTop < viewTop + padding) {
      listEl.scrollTo({ top: Math.max(0, itemTop - padding), behavior: 'smooth' });
    } else if (itemBottom > viewBottom - padding) {
      listEl.scrollTo({
        top: Math.max(0, itemBottom - listEl.clientHeight + padding),
        behavior: 'smooth',
      });
    }
  }, [activeId, collapsed, isSidebar]);

  if (!items || items.length === 0) {
    return null;
  }

  const titleLabel = en ? 'Page Contents' : 'Isi Artikel';
  const countBadge = `${padTwo(items.length - 1)} ${en ? 'ITEMS' : 'BAGIAN'}`;

  const handleAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    targetId: string
  ) => {
    e.preventDefault();
    setActiveId(targetId);
    const targetEl = document.getElementById(targetId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    try {
      const nextUrl = `${window.location.pathname}${window.location.search}#${encodeURIComponent(targetId)}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Abaikan jika history API dibatasi
    }
  };

  const handleQuickTop = () => {
    if (onScrollTop) {
      onScrollTop();
      return;
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleQuickBottom = () => {
    if (onScrollBottom) {
      onScrollBottom();
      return;
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' });
    }
  };

  return (
    <nav
      aria-labelledby="mindlog-toc-heading"
      data-mindlog-toc-style={heroStyle}
      data-mindlog-toc-layout={layoutVariant}
      className={`overflow-hidden transition-colors flex flex-col ${
        isSidebar
          ? 'mb-6 lg:mb-0 lg:max-h-[calc(100vh-7.5rem)]'
          : 'my-6'
      } ${skin.cardClass}`}
      style={{
        backgroundColor: skin.cardBg,
        borderColor: skin.cardBorder,
      }}
    >
      {/* Header mini meniru header kartu samping pada Hero yang dipilih */}
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        aria-controls="mindlog-toc-list"
        className="w-full shrink-0 px-4 py-2.5 flex items-center justify-between gap-3 text-left border-b-2 transition-opacity hover:opacity-95 cursor-pointer"
        style={{
          backgroundColor: skin.headerBg,
          color: skin.headerText,
          borderBottomColor: skin.headerBorderBottom,
        }}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {skin.variant === 'terminal' && (
            <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
              <span className="w-2 h-2 rounded-full bg-red-500" />
              <span className="w-2 h-2 rounded-full bg-amber-400" />
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
            </span>
          )}
          <h2
            id="mindlog-toc-heading"
            className="m-0 text-[11px] font-bold uppercase tracking-[0.16em] truncate"
            style={{ fontFamily: skin.headerFont }}
          >
            {titleLabel}
          </h2>
        </span>

        <span className="inline-flex items-center gap-1.5 shrink-0">
          <span
            className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-sm uppercase tracking-wider"
            style={{
              backgroundColor: skin.badgeBg,
              color: skin.badgeText,
            }}
          >
            {skin.variant === 'washi' ? `目 ${countBadge}` : countBadge}
          </span>
          {collapsed ? (
            <ChevronDown className="w-3.5 h-3.5 opacity-85" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5 opacity-85" />
          )}
        </span>
      </button>

      <ol
        id="mindlog-toc-list"
        ref={listRef}
        className={
          collapsed
            ? 'hidden'
            : isSidebar
            ? 'px-3.5 py-2.5 m-0 list-none lg:flex-1 lg:min-h-0 lg:overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-x-4 gap-y-0.5 lg:gap-x-0 lg:gap-y-0'
            : 'px-4 py-3 m-0 list-none grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-1'
        }
      >
        {items.map((item, idx) => {
          const isActive = activeId === item.id;
          const indentClass = isSidebar
            ? item.level === 0
              ? ''
              : item.level === 1
              ? 'lg:pl-3'
              : item.level === 2
              ? 'lg:pl-5'
              : item.level === 3
              ? 'lg:pl-7'
              : 'lg:pl-8'
            : item.level >= 1
            ? 'pl-2.5'
            : '';

          return (
            <li
              key={item.id}
              data-toc-id={item.id}
              className={`border-b ${
                isSidebar ? 'lg:last:border-b-0' : ''
              }`}
              style={{ borderColor: skin.dividerColor }}
            >
              <a
                href={`#${item.id}`}
                onClick={(e) => handleAnchorClick(e, item.id)}
                aria-current={isActive ? 'location' : undefined}
                className={`group flex items-center gap-3 min-h-[44px] py-2.5 sm:py-2 px-2.5 -mx-1 rounded-md transition-colors no-underline ${indentClass}`}
                style={{
                  backgroundColor: isActive ? skin.hoverBg : 'transparent',
                  boxShadow: isActive ? `inset 2px 0 0 ${skin.numberColor}` : 'none',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = skin.hoverBg;
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = isActive ? skin.hoverBg : 'transparent';
                }}
              >
                <span
                  className="text-[11px] font-bold shrink-0 tabular-nums"
                  style={{
                    fontFamily: skin.headerFont,
                    color: skin.numberColor,
                  }}
                >
                  {skin.formatNumber(idx)}
                </span>

                <span
                  className={`min-w-0 flex-1 block leading-snug group-hover:underline underline-offset-2 ${
                    item.isQuote
                      ? 'text-[12.5px] italic font-medium'
                      : item.level === 0
                      ? 'text-[13px] font-bold'
                      : 'text-[12.5px] font-semibold opacity-90'
                  }`}
                  style={{
                    fontFamily: skin.itemFont,
                    color: skin.titleColor,
                  }}
                >
                  {item.isQuote ? `“${item.text}”` : item.text}
                </span>
              </a>
            </li>
          );
        })}
      </ol>

      {isSidebar && (
        <div
          className="hidden lg:flex shrink-0 items-center justify-between gap-2 px-3 py-2 border-t text-[11px] font-semibold"
          style={{
            borderTopColor: skin.dividerColor,
            backgroundColor: skin.cardBg,
          }}
        >
          <button
            type="button"
            onClick={handleQuickTop}
            title={en ? 'Scroll to top of article' : 'Ke bagian atas tulisan'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer"
            style={{
              color: skin.titleColor,
              fontFamily: skin.headerFont,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = skin.hoverBg;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <ArrowUp className="w-3.5 h-3.5" style={{ color: skin.numberColor }} />
            <span>{en ? 'Top' : 'Ke Atas'}</span>
          </button>

          <button
            type="button"
            onClick={handleQuickBottom}
            title={en ? 'Scroll to bottom of article' : 'Ke bagian bawah tulisan'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer"
            style={{
              color: skin.titleColor,
              fontFamily: skin.headerFont,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = skin.hoverBg;
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
            }}
          >
            <span>{en ? 'Bottom' : 'Ke Bawah'}</span>
            <ArrowDown className="w-3.5 h-3.5" style={{ color: skin.numberColor }} />
          </button>
        </div>
      )}
    </nav>
  );
}
