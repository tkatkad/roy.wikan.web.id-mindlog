export type StorageMode = 'github' | 'd1';

export type NoteStatus = 'draft' | 'published';

export type CoverDisplayMode = 'poster' | 'card-og-only';

export type VisibilityRuleMode = 'inherit' | 'show' | 'hide';

export interface ArticleFeatureVisibility {
  comments?: VisibilityRuleMode;
  toc?: VisibilityRuleMode;
  related?: VisibilityRuleMode;
  affiliate?: VisibilityRuleMode;
}

export type SiteLanguage = 'id-ID' | 'en-US';

export type ThemeBackgroundMode = 'light' | 'dark';

export type LogoStyleMode =
  | 'auto'
  | 'modern-tech'
  | 'terminal-badge'
  | 'saas-gradient'
  | 'editorial-minimalist'
  | 'monogram-emblem'
  | 'editorial-split-rule'
  | 'boxed-stamp'
  | 'pill-soft-emblem';

export type LogoFontId =
  | 'auto'
  | 'bricolage'
  | 'outfit'
  | 'fraunces'
  | 'playfair'
  | 'urbanist'
  | 'condensed'
  | 'jakarta'
  | 'mono';

export type LogoSloganLayoutId =
  | 'stacked-below'
  | 'inline-divider'
  | 'inline-slash'
  | 'kicker-above'
  | 'accent-tag-inline'
  | 'hidden';

export type LogoSloganFontId =
  | 'auto'
  | 'sans'
  | 'jakarta'
  | 'fraunces-italic'
  | 'playfair-italic'
  | 'urbanist'
  | 'condensed'
  | 'mono';

export type LogoWordmarkMode = 'solid' | 'dual-tone' | 'editorial-mix';

export type ReadingFontPresetId = 'pelajar' | 'mahasiswa' | 'dewasa' | 'manula';

export type BannerRotatorOrder = 'sequential' | 'random';
export type BannerRotatorDismissMode = 'auto-disappear' | 'click-only';
export type BannerRotatorButtonAction = 'dismiss' | 'next-slot' | 'open-url';
export type BannerRotatorReappearRule = 'every-visit' | 'once-per-session' | 'once-per-day';
export type BannerRotatorAfterDisappear = 'stay-hidden' | 'rotate-next';

export interface BannerRotatorSlot {
  id: number;
  enabled: boolean;
  label: string;
  bgColor: string;
  accentColor: string;
  message: string;
  linkLabel: string;
  linkUrl: string;
  linkNewTab: boolean;
  secondaryBtnLabel: string;
  secondaryBtnAction: BannerRotatorButtonAction;
  secondaryBtnUrl: string;
  primaryBtnLabel: string;
  primaryBtnAction: BannerRotatorButtonAction;
  primaryBtnUrl: string;
  dismissMode: BannerRotatorDismissMode;
  autoHideSeconds: number;
  reappearRule: BannerRotatorReappearRule;
}

export interface BannerRotatorConfig {
  enabled: boolean;
  rotationOrder: BannerRotatorOrder;
  afterDisappear: BannerRotatorAfterDisappear;
  slots: BannerRotatorSlot[];
}

export type ShopeeRotatorOrder = 'sequential' | 'random' | 'per-slug';
export type ShopeeRotatorPlacement = 'bottom' | 'mid' | 'both';
export type ShopeeRotatorDisplayMode = 'auto' | 'card' | 'link';

export interface ShopeeProductItem {
  id: string;
  catalogIndex?: number;
  enabled: boolean;
  productUrl: string;
  title: string;
  description: string;
  imageUrl: string;
  targetTags: string[];
  ctaLabel: string;
  badge?: string;
  isFallbackGlobal?: boolean;
}

export interface ShopeeRotatorConfig {
  enabled: boolean;
  affiliateId: string;
  redirHost: string;
  subIdPrefix: string;
  rotationOrder: ShopeeRotatorOrder;
  placement: ShopeeRotatorPlacement;
  displayMode: ShopeeRotatorDisplayMode;
  showTransparencyLabel: boolean;
  defaultTransparencyLabel: string;
  defaultCtaLabel: string;
  autoMarkEmptyTagAsFallbackGlobal: boolean;
  fallbackToAllWhenNoTagMatch: boolean;
  stripTrackingQueryParams: boolean;
  minPublicWords: number;
  excludedSlugs: string[];
  excludedTags: string[];
  items: ShopeeProductItem[];
  catalogTotal?: number;
  hotPoolLimit?: number;
  hotPoolUpdatedAt?: string;
  hotPoolPopularCount?: number;
  hotPoolRecentCount?: number;
}

export type HeroStyleId =
  | 'default'
  | 'rotate-hourly'
  | 'editorial-serif-boxed'
  | 'photo-overlay-editorial'
  | 'split-typography-art'
  | 'minimalist-dark-statement'
  | 'typographic-poster-frame'
  | 'inline-media-doodle'
  | 'centered-stack'
  | 'gradient-backdrop-search'
  | 'bold-display-block'
  | 'usa-university'
  | 'usa-church'
  | 'usa-patriot-flag'
  | 'kemerdekaan-indonesia'
  | 'vatican-city'
  | 'france-revolution'
  | 'christmas'
  | 'valentines-day'
  | 'euro-flag'
  | 'berduka-cita'
  | 'idul-fitri'
  | 'ramadhan'
  | 'idul-adha'
  | 'imlek'
  | 'nyepi'
  | 'waisak'
  | 'hari-ibu'
  | 'hari-ayah'
  | 'tahun-baru'
  | 'ulang-tahun'
  | 'anniversary'
  | 'syukuran'
  | 'koran-klasik'
  | 'terminal'
  | 'hacker'
  | 'jepang-minimalis';

export type StaticHeroStyleId = Exclude<HeroStyleId, 'rotate-hourly'>;

export type HeroFontId =
  | 'auto'
  | 'fraunces'
  | 'playfair'
  | 'bricolage'
  | 'outfit'
  | 'urbanist'
  | 'condensed'
  | 'collegiate'
  | 'ivy'
  | 'chapel'
  | 'sacred'
  | 'patriot'
  | 'heritage'
  | 'merdeka'
  | 'proklamasi'
  | 'vatican'
  | 'apostolic'
  | 'revolution'
  | 'gazette'
  | 'christmas'
  | 'yuletide'
  | 'valentine'
  | 'romance'
  | 'euro'
  | 'europa'
  | 'memoriam'
  | 'elegy'
  | 'messiri'
  | 'amiri'
  | 'philosopher'
  | 'prata'
  | 'vollkorn'
  | 'broadsheet'
  | 'blackletter'
  | 'fredoka'
  | 'anniversary'
  | 'abril'
  | 'mincho'
  | 'zen'
  | 'ibm-mono'
  | 'tech-mono'
  | 'jakarta'
  | 'mono';

export type HeroTitleMode = 'manual' | 'auto-article-quote';
export type HeroTitleRotationInterval = '30s' | '5m' | '1h' | '24h' | 'per-visit';

export type ThemePaletteId =
  | 'professional'
  | 'geeky'
  | 'macho'
  | 'feminist'
  | 'modern'
  | 'youthful'
  | 'somewhere-in-time'
  | 'seventh-son'
  | 'powerslave'
  | 'live-after-death'
  | 'the-trooper'
  | 'final-frontier'
  | 'dance-of-death'
  | 'appetite-for-destruction'
  | 'use-your-illusion-i'
  | 'use-your-illusion-ii'
  | 'wordpress'
  | 'superman-1'
  | 'superman-2'
  | 'superman-3';

export interface CustomSnippetsConfig {
  enabled: boolean;
  publicOnly: boolean;
  headHtml: string;
  bodyHtml: string;
}

export type AdSenseSlotFormat = 'display-responsive' | 'in-article' | 'multiplex';

export interface AdSenseManualSlotConfig {
  enabled: boolean;
  slotId: string;
  format: AdSenseSlotFormat;
  customHtml?: string;
}

export interface AdSenseManualSlotsConfig {
  enabled: boolean;
  approvedByAdsense: boolean;
  topArticle: AdSenseManualSlotConfig;
  midArticle: AdSenseManualSlotConfig;
  bottomArticle: AdSenseManualSlotConfig;
}

export type HeroArticleAdMode = 'off' | 'adsense' | 'custom' | 'rotated-both';
export type HeroArticleAdRotationOrder = 'sequential' | 'random';

export interface HeroPromoSlot {
  id: number; // 1..10
  enabled: boolean;
  name: string;
  label: string;
  html: string;
}

export interface HeroArticleAdConfig {
  enabled: boolean;
  mode: HeroArticleAdMode;
  rotationOrder?: HeroArticleAdRotationOrder;
  slotId: string;
  format: AdSenseSlotFormat;
  customHtml: string;
  customLabel?: string;
  customSlots?: HeroPromoSlot[];
}

export interface AdSenseConfig {
  publisherId: string; // Format: ca-pub-XXXXXXXXXXXXXXXX atau pub-XXXXXXXXXXXXXXXX
  enableVerificationScript: boolean;
  enableCookieNotice: boolean;
  contactEmail: string;
  contactPhone: string;
  location: string;
  legalEntityName: string;
  aboutBio: string;
  contactNote: string;
  customPrivacyExtra: string;
  lastUpdated: string;
  manualAds?: AdSenseManualSlotsConfig;
  heroArticleAd?: HeroArticleAdConfig;
}

export type ArticleTocLayoutMode = 'sidebar-right' | 'sidebar-left' | 'horizontal';

export type CommentModerationMode = 'strict-pending' | 'auto-clean' | 'frozen';
export type CommentStatus = 'pending' | 'approved' | 'spam';

export interface CommentsConfig {
  enabled: boolean;
  moderationMode: CommentModerationMode;
  minChars: number;
  minWords: number;
  maxChars: number;
  maxCommentsPerHour: number;
  strictSeoValueFilter: boolean;
  blockAllLinksAndContacts: boolean;
  includeInJsonLd: boolean;
  requireTurnstile: boolean;
  turnstileSiteKey: string;
  customBlockedWords: string;
  lockedSlugs: string[];
}

export interface PublicCommentsSettings {
  enabled: boolean;
  moderationMode: CommentModerationMode;
  minChars: number;
  minWords: number;
  maxChars: number;
  requireTurnstile: boolean;
  turnstileSiteKey: string;
  turnstileServerConfigured: boolean;
  isArticleLocked: boolean;
}

export interface ArticleComment {
  id: string;
  articleSlug: string;
  parentId: string | null;
  authorName: string;
  authorRole: 'guest' | 'admin';
  content: string;
  isPinned: boolean;
  createdAt: string;
}

export interface AdminArticleComment extends ArticleComment {
  status: CommentStatus;
  flagReason: string | null;
  articleTitle?: string;
}

export interface CommentsListResponse {
  comments: ArticleComment[];
  totalCount: number;
  hasMore: boolean;
  nextCursor: { createdAt: string; id: string } | null;
  settings?: PublicCommentsSettings;
}

export interface PreloadedArticleComments {
  slug: string;
  comments: ArticleComment[];
  totalCount: number;
  settings: PublicCommentsSettings | null;
}

export interface DevLogConfig {
  storageMode: StorageMode;
  site: {
    title: string;
    logoText: string;
    heroTitle: string;
    heroTitleMode?: HeroTitleMode;
    heroTitleRotationInterval?: HeroTitleRotationInterval;
    description: string;
    author: string;
    baseUrl: string;
    language: SiteLanguage;
    palette: ThemePaletteId;
    paletteMode: ThemeBackgroundMode;
    logoStyle: LogoStyleMode;
    logoFont: LogoFontId;
    logoSlogan: string;
    logoSloganLayout: LogoSloganLayoutId;
    logoSloganFont: LogoSloganFontId;
    logoWordmarkMode: LogoWordmarkMode;
    readingFontPreset?: ReadingFontPresetId;
    faviconUrl?: string;
    showHeroKicker: boolean;
    heroKicker: string;
    heroStyle: HeroStyleId;
    heroFont: HeroFontId;
    heroHighlight: string;
    heroAccentOverride: string;
    heroBgImageUrl: string;
    notesPerPage: number;
    articleTocLayout?: ArticleTocLayoutMode;
    showArticleToc?: boolean;
    showInlineRelated?: boolean;
    tagVisibilityRules?: Record<string, ArticleFeatureVisibility>;
    footerCopyright: string;
    footerWhatsapp: string;
    frontpageOgImage?: string;
    frontpageOgSignature?: string;
    frontpageSeoTitle?: string;
    frontpageOgTitle?: string;
    frontpageSeoDescription?: string;
    frontpageSocialHook?: string;
    tagDescriptions?: Record<string, string>;
    tagArchiveForceShow?: string[];
    bannerRotator: BannerRotatorConfig;
    shopeeRotator?: ShopeeRotatorConfig;
    customSnippets?: CustomSnippetsConfig;
  };
  github: {
    owner: string;
    repo: string;
    branch: string;
    notesPath: string;
    imagesPath: string;
  };
  d1: {
    workerUrl: string;
  };
  admin: {
    passwordHash: string;
  };
  adsense: AdSenseConfig;
  comments?: CommentsConfig;
}

export interface Note {
  id: string;
  slug: string;
  title: string;
  summary: string;
  contentMd: string;
  tags: string[];
  status: NoteStatus;
  hasLockedBlocks: boolean;
  lockedCount: number;
  coverImage?: string;
  coverDisplayMode?: CoverDisplayMode;
  coverSource?: 'generated' | 'manual' | 'inline';
  visibility?: ArticleFeatureVisibility;
  author: string;
  readingTimeMin: number;
  createdAt: string;
  updatedAt: string;
  sha?: string;
}

export interface LockedBlock {
  id: string;
  hint: string;
  payload: string;
  rawBlock: string;
}

export interface WidgetBlock {
  id: string;
  title: string;
  height: number;
  schemaType: string;
  payload: string;
  rawBlock: string;
}

export interface ShopeeBlock {
  id?: string;
  hook?: string;
  title?: string;
  desc?: string;
  cta?: string;
  badge?: string;
  mode?: ShopeeRotatorDisplayMode;
  rawBlock: string;
}

export interface ContentSegment {
  type: 'markdown' | 'locked' | 'widget' | 'shopee';
  content: string;
  lockedBlock?: LockedBlock;
  widgetBlock?: WidgetBlock;
  shopeeBlock?: ShopeeBlock;
}

export interface CrawlerBreakdown {
  botName: string;
  count: number;
  lastSeen: string;
  sampleUserAgent?: string;
}

export interface TopNoteStat {
  slug: string;
  title: string;
  views: number;
  botViews: number;
  humanViews: number;
}

export interface PeriodViewBreakdown {
  totalViews: number;
  humanViews: number;
  botViews: number;
}

export interface PeriodStatsSummary {
  total: PeriodViewBreakdown;
  today: PeriodViewBreakdown;
  last7Days: PeriodViewBreakdown;
  last15Days: PeriodViewBreakdown;
  thisMonth: PeriodViewBreakdown;
}

export interface StatsArchiveSummary {
  retentionDays: number;
  cutoffIso: string;
  liveRowCount: number;
  pendingArchiveRowCount: number;
  archivedRowCount: number;
  archivedTotalViews: number;
  archivedHumanViews: number;
  archivedBotViews: number;
  oldestArchivedDay: string | null;
  newestArchivedDay: string | null;
  lastArchivedAt: string | null;
}

export interface StatsArchiveMonthlySummary {
  month: string;
  totalViews: number;
  humanViews: number;
  botViews: number;
  uniqueArticles: number;
  uniqueBots: number;
  rowsCount: number;
}

export interface StatsArchiveEntry {
  dayDate: string;
  slug: string;
  title: string;
  viewerType: 'human' | 'bot';
  botName: string;
  sampleUserAgent: string;
  hitCount: number;
  lastSeenAt: string;
}

export interface StatsArchiveResponse {
  source: 'd1-live' | 'local-session';
  summary: StatsArchiveSummary;
  monthly: StatsArchiveMonthlySummary[];
  entries: StatsArchiveEntry[];
  totalMatchingEntries: number;
}

export interface StatsArchiveRunResult {
  ok: boolean;
  archivedRawRows: number;
  batchesRun: number;
  remainingPendingRows: number;
  summary: StatsArchiveSummary;
}

export interface VaultStats {
  source: 'd1-live' | 'local-session';
  totalViews: number;
  humanViews: number;
  botViews: number;
  periods?: PeriodStatsSummary;
  detailSummary?: PeriodViewBreakdown;
  archiveSummary?: StatsArchiveSummary;
  crawlers: CrawlerBreakdown[];
  topNotes: TopNoteStat[];
  recentLogs: Array<{
    slug: string;
    viewerType: 'human' | 'bot';
    botName: string | null;
    viewedAt: string;
  }>;
}

export interface AdminSession {
  authenticated: boolean;
  method: 'passphrase' | 'github-pat' | 'd1-secret' | 'local-setup';
  githubToken?: string;
  d1Token?: string;
  githubUser?: string;
}

export interface CompressedImageResult {
  blob: Blob;
  base64: string;
  dataUrl: string;
  filename: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  originalSizeBytes: number;
}
