import type { LogoStyleMode, ThemeBackgroundMode, ThemePaletteId } from '../types/note';

export interface PaletteDefinition {
  id: ThemePaletteId;
  name: string;
  nameEn: string;
  persona: string;
  category: 'standard' | 'iron-maiden' | 'guns-n-roses';
  description: string;
  descriptionEn: string;
  lightCanvas: string;
  darkCanvas: string;
  colors: string[];
}

export const THEME_PALETTES: PaletteDefinition[] = [
  {
    id: 'professional',
    name: 'Profesional (Cobalt & Slate)',
    nameEn: 'Professional (Cobalt & Slate)',
    persona: 'Profesional',
    category: 'standard',
    description: 'Bersih, terstruktur, dan kontras tajam untuk dokumentasi engineering dan catatan kerja.',
    descriptionEn: 'Clean, structured, and crisp contrast for engineering docs and work notes.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#090D16',
    colors: ['#090D16', '#2563EB', '#60A5FA', '#0F172A', '#38BDF8', '#64748B', '#E2E8F0'],
  },
  {
    id: 'geeky',
    name: 'Geeky (Terminal Emerald)',
    nameEn: 'Geeky (Terminal Emerald)',
    persona: 'Geeky',
    category: 'standard',
    description: 'Nuansa terminal Unix & editor kode dengan aksen hijau fosfor yang tenang di mata.',
    descriptionEn: 'Unix terminal & code editor feel with gentle phosphor-green accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#070D0A',
    colors: ['#070D0A', '#059669', '#34D399', '#064E3B', '#10B981', '#0891B2', '#D1FAE5'],
  },
  {
    id: 'macho',
    name: 'Macho (Carbon & Rust)',
    nameEn: 'Macho (Carbon & Rust)',
    persona: 'Macho',
    category: 'standard',
    description: 'Karakter industrial tegas memadukan arang karbon dengan aksen tembaga dan baja.',
    descriptionEn: 'Bold industrial character blending carbon charcoal with copper and steel accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0C0A09',
    colors: ['#0C0A09', '#C2410C', '#F59E0B', '#292524', '#EA580C', '#78716C', '#D6D3D1'],
  },
  {
    id: 'feminist',
    name: 'Editorial Plum (Rosewood)',
    nameEn: 'Editorial Plum (Rosewood)',
    persona: 'Feminist',
    category: 'standard',
    description: 'Anggun, berani, dan modern dengan perpaduan batu hangat dan aksen plum-rosewood.',
    descriptionEn: 'Graceful, bold, and modern pairing of warm stone and plum-rosewood accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#110910',
    colors: ['#110910', '#BE185D', '#F472B6', '#500724', '#E11D48', '#831843', '#FBCFE8'],
  },
  {
    id: 'modern',
    name: 'Modern (Obsidian Indigo)',
    nameEn: 'Modern (Obsidian Indigo)',
    persona: 'Modern',
    category: 'standard',
    description: 'Estetika studio desain kontemporer dengan monokrom netral dan aksen indigo elektrik.',
    descriptionEn: 'Contemporary design-studio aesthetic with neutral monochrome and electric indigo accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#080914',
    colors: ['#080914', '#4F46E5', '#818CF8', '#1E1B4B', '#8B5CF6', '#6366F1', '#E0E7FF'],
  },
  {
    id: 'youthful',
    name: 'Youthful (Sunlit Teal)',
    nameEn: 'Youthful (Sunlit Teal)',
    persona: 'Youthful',
    category: 'standard',
    description: 'Segar, ramah, dan energik dengan aksen teal cerah yang cocok untuk kreator dan mahasiswa.',
    descriptionEn: 'Fresh, friendly, and energetic with bright teal accents suited for creators and learners.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#061012',
    colors: ['#061012', '#0D9488', '#2DD4BF', '#0F766E', '#38BDF8', '#14B8A6', '#CCFBF1'],
  },
  // Koleksi Sampul Album Iron Maiden
  {
    id: 'somewhere-in-time',
    name: 'Somewhere in Time',
    nameEn: 'Somewhere in Time',
    persona: 'Iron Maiden (1986)',
    category: 'iron-maiden',
    description: 'Cyber-noir biru baja berpadu aksen merah neon dan oranye-emas futuristik.',
    descriptionEn: 'Steel-blue cyber-noir paired with futuristic neon red and orange-gold accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#141923',
    colors: ['#141923', '#3B5875', '#7D8C9B', '#C82828', '#E66423', '#F0C832', '#5C3A28'],
  },
  {
    id: 'seventh-son',
    name: 'Seventh Son of a Seventh Son',
    nameEn: 'Seventh Son of a Seventh Son',
    persona: 'Iron Maiden (1988)',
    category: 'iron-maiden',
    description: 'Biru gletser dan biru es dengan sentuhan merah kontras yang dingin serta mistis.',
    descriptionEn: 'Glacier and ice blues with cold, mystical contrasting crimson accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0C1A3E',
    colors: ['#0C1A3E', '#1D4B8F', '#4682B4', '#8FB8DE', '#E6F2FA', '#D92B2B', '#F27979'],
  },
  {
    id: 'powerslave',
    name: 'Powerslave',
    nameEn: 'Powerslave',
    persona: 'Iron Maiden (1984)',
    category: 'iron-maiden',
    description: 'Biru malam kerajaan Mesir kuno dipadu emas piramida, perunggu, dan langit sian.',
    descriptionEn: 'Ancient Egyptian night blue paired with pyramid gold, bronze, and cyan sky.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0D1B3E',
    colors: ['#0D1B3E', '#1E408A', '#6E4726', '#B87D3B', '#E8B84B', '#F7E26B', '#45A2D6'],
  },
  {
    id: 'live-after-death',
    name: 'Live After Death',
    nameEn: 'Live After Death',
    persona: 'Iron Maiden (1985)',
    category: 'iron-maiden',
    description: 'Biru malam pekat dan ungu panggung dengan kilau hijau petir serta kuning kontras.',
    descriptionEn: 'Deep midnight blue and stage violet with lightning green and contrasting yellow sparks.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0B132B',
    colors: ['#0B132B', '#1C2E59', '#3B2854', '#8CE043', '#F2F0A1', '#E5B822', '#5C3D28'],
  },
  {
    id: 'the-trooper',
    name: 'The Trooper',
    nameEn: 'The Trooper',
    persona: 'Iron Maiden (1983)',
    category: 'iron-maiden',
    description: 'Merah kavaleri klasik, biru seragam tua, kabut baja, dan aksen kuningan hangat.',
    descriptionEn: 'Classic cavalry scarlet, vintage uniform navy, steel mist, and warm brass accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#121A2D',
    colors: ['#C92127', '#1B2D59', '#5C7699', '#D9E1E8', '#EAB338', '#3D291D', '#D6BA96'],
  },
  {
    id: 'final-frontier',
    name: 'The Final Frontier',
    nameEn: 'The Final Frontier',
    persona: 'Iron Maiden (2010)',
    category: 'iron-maiden',
    description: 'Ruang angkasa gelap dengan aksen teal kosmik dan merah peringatan reaktor.',
    descriptionEn: 'Deep space darkness with cosmic teal and reactor-alert crimson accents.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0B0E17',
    colors: ['#0B0E17', '#1D3557', '#2B6777', '#70C1B3', '#8A1C1C', '#D92B2B', '#D8E2DC'],
  },
  {
    id: 'dance-of-death',
    name: 'Dance of Death',
    nameEn: 'Dance of Death',
    persona: 'Iron Maiden (2003)',
    category: 'iron-maiden',
    description: 'Hitam pekat teaterikal dengan merah anggur, mawar pucat, dan perunggu klasik.',
    descriptionEn: 'Theatrical pitch black with wine crimson, pale rose, and antique bronze.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0E0D12',
    colors: ['#0E0D12', '#7A1922', '#C84B63', '#D9B6A3', '#5A5C66', '#D4D6DC', '#9E7B4F'],
  },
  // Koleksi Sampul Album Guns N' Roses
  {
    id: 'appetite-for-destruction',
    name: 'Appetite for Destruction',
    nameEn: 'Appetite for Destruction',
    persona: "Guns N' Roses (1987)",
    category: 'guns-n-roses',
    description: 'Merah crimson ikonik berpadu emas amber, ungu royal, dan biru elektrik di atas hitam pekat.',
    descriptionEn: 'Iconic crimson paired with amber gold, royal purple, and electric blue over deep black.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#0D0D0E',
    colors: ['#0D0D0E', '#C81930', '#EBA63B', '#55276E', '#2076B1', '#E56A41', '#DED0B6'],
  },
  {
    id: 'use-your-illusion-i',
    name: 'Use Your Illusion I',
    nameEn: 'Use Your Illusion I',
    persona: "Guns N' Roses (1991)",
    category: 'guns-n-roses',
    description: 'Kuning emas dan merah crimson hangat berpadu gading klasik di atas hitam legam.',
    descriptionEn: 'Warm golden yellow and crimson paired with classic ivory on obsidian black.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#090807',
    colors: ['#090807', '#E5BA0B', '#C3221D', '#D88A14', '#8D1917', '#8C8982', '#F3EFE4'],
  },
  {
    id: 'use-your-illusion-ii',
    name: 'Use Your Illusion II',
    nameEn: 'Use Your Illusion II',
    persona: "Guns N' Roses (1991)",
    category: 'guns-n-roses',
    description: 'Biru cyan elektrik dan kobalt pekat dengan periwinkle dingin di atas hitam tengah malam.',
    descriptionEn: 'Electric cyan and deep cobalt with cool periwinkle over midnight black.',
    lightCanvas: '#FFFFFF',
    darkCanvas: '#060B11',
    colors: ['#060B11', '#0088CE', '#1F2B8C', '#5D64B0', '#257CA6', '#8C96A3', '#EFF4F7'],
  },
];

export type ResolvedLogoVariant =
  | 'auto-modern-tech'
  | 'auto-terminal'
  | 'auto-industrial'
  | 'auto-editorial'
  | 'modern-tech'
  | 'terminal-badge'
  | 'saas-gradient'
  | 'editorial-minimalist'
  | 'monogram-emblem'
  | 'editorial-split-rule'
  | 'boxed-stamp'
  | 'pill-soft-emblem';

export interface LogoStyleOption {
  id: LogoStyleMode;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
}

export const LOGO_STYLE_OPTIONS: LogoStyleOption[] = [
  {
    id: 'auto',
    label: 'Auto Mengikuti Tema Palet (Default)',
    labelEn: 'Auto per Active Palette (Default)',
    description:
      'Otomatis menyesuaikan tipografi, ikon CSS, border, dan aksen dengan karakter palet aktif.',
    descriptionEn:
      'Automatically adapts typography, CSS emblem, border, and accent to match the active theme palette.',
  },
  {
    id: 'modern-tech',
    label: 'Modern Tech Mark',
    labelEn: 'Modern Tech Mark',
    description: 'Wordmark sans-serif bold rapat dengan ikon geometris kotak/lingkaran bersih.',
    descriptionEn: 'Tight geometric wordmark paired with a crisp dual-tone square emblem and dot.',
  },
  {
    id: 'monogram-emblem',
    label: 'Emblem Monogram Inisial',
    labelEn: 'Initial Monogram Emblem',
    description: 'Lencana inisial 2 huruf otomatis dari nama blog berpadu wordmark bersih kontemporer.',
    descriptionEn: 'Dynamic 2-letter monogram emblem derived from your blog name beside a sharp wordmark.',
  },
  {
    id: 'editorial-split-rule',
    label: 'Editorial Broadsheet',
    labelEn: 'Editorial Broadsheet',
    description: 'Gaya majalah sastra dengan garis aksen atas-bawah dan tipografi berkarakter.',
    descriptionEn: 'Magazine masthead style featuring crisp hairline accent rules and expressive letterforms.',
  },
  {
    id: 'boxed-stamp',
    label: 'Stamp Frame Arsitektural',
    labelEn: 'Architectural Stamp Frame',
    description: 'Bingkai kotak tegas 1.5px ala studio desain modern dengan jarak huruf rapat dan rapi.',
    descriptionEn: 'Sharp 1.5px bordered design-studio stamp frame with crisp corner offset and bold tracking.',
  },
  {
    id: 'pill-soft-emblem',
    label: 'Soft Tinted Mark',
    labelEn: 'Soft Tinted Mark',
    description: 'Wadah warna aksen lembut dengan ikon cincin ganda dan keterbacaan ringan.',
    descriptionEn: 'Subtle palette-tinted brand surface with a dual-ring geometric mark.',
  },
  {
    id: 'terminal-badge',
    label: 'Terminal / Dev Badge',
    labelEn: 'Terminal / Dev Badge',
    description: 'Gaya monospace developer dengan awalan >_ dan badge bingkai tipis.',
    descriptionEn: 'Monospace developer badge prefixed with >_ and a subtle cursor block.',
  },
  {
    id: 'saas-gradient',
    label: 'Clean SaaS Gradient',
    labelEn: 'Clean SaaS Gradient',
    description: 'Wordmark modern beraksen gradien dua warna dari palet aktif.',
    descriptionEn: 'Modern wordmark accented with a dual-tone gradient drawn from your active palette.',
  },
  {
    id: 'editorial-minimalist',
    label: 'Editorial Minimalist',
    labelEn: 'Editorial Minimalist',
    description: 'Tipografi editorial halus dengan aksen titik warna dan garis bawah tipis.',
    descriptionEn: 'Refined minimalist editorial lockup with an accent dot and tapered underline rule.',
  },
];

export function isValidPaletteId(val: unknown): val is ThemePaletteId {
  return typeof val === 'string' && THEME_PALETTES.some((p) => p.id === val);
}

export function isValidBackgroundMode(val: unknown): val is ThemeBackgroundMode {
  return val === 'light' || val === 'dark';
}

export function isValidLogoStyle(val: unknown): val is LogoStyleMode {
  return typeof val === 'string' && LOGO_STYLE_OPTIONS.some((o) => o.id === val);
}

export function resolveLogoVariant(
  palette: ThemePaletteId,
  logoStyle: LogoStyleMode
): ResolvedLogoVariant {
  if (logoStyle !== 'auto') {
    return logoStyle;
  }

  switch (palette) {
    case 'geeky':
      return 'auto-terminal';
    case 'feminist':
    case 'youthful':
      return 'auto-editorial';
    case 'macho':
    case 'somewhere-in-time':
    case 'seventh-son':
    case 'powerslave':
    case 'live-after-death':
    case 'the-trooper':
    case 'final-frontier':
    case 'dance-of-death':
    case 'appetite-for-destruction':
    case 'use-your-illusion-i':
    case 'use-your-illusion-ii':
      return 'auto-industrial';
    case 'professional':
    case 'modern':
    default:
      return 'auto-modern-tech';
  }
}

export function applyPaletteToDocument(paletteId: ThemePaletteId): void {
  if (typeof document === 'undefined') return;
  const resolved = isValidPaletteId(paletteId) ? paletteId : 'professional';
  document.documentElement.setAttribute('data-palette', resolved);
  try {
    window.localStorage.setItem('devlog_palette', resolved);
  } catch {
    // ignore
  }
}

export function applyThemeBackgroundMode(mode: ThemeBackgroundMode, persist = true): void {
  if (typeof document === 'undefined') return;
  const resolved: ThemeBackgroundMode = mode === 'dark' ? 'dark' : 'light';
  if (resolved === 'dark') {
    document.documentElement.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
  }
  if (persist) {
    try {
      window.localStorage.setItem('devlog_theme', resolved);
    } catch {
      // ignore
    }
  }
}
