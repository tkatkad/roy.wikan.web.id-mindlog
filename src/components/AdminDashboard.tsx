import {
  AlertTriangle,
  BarChart3,
  Bot,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Edit3,
  FileCheck2,
  Globe,
  Languages,
  LayoutList,
  LayoutTemplate,
  Lock,
  Megaphone,
  Moon,
  Palette,
  RefreshCw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildWaMeUrl,
  clearRuntimeConfigOverride,
  exportConfigJsContent,
  exportD1BootstrapConfigJsContent,
  formatFooterCopyright,
  saveRuntimeConfigOverride,
  syncWorkspaceConfigJs,
} from '../lib/config';
import { hashAdminPassphrase } from '../lib/crypto';
import { isEnglishLang, resolveLocalizedBoilerplate } from '../lib/i18n';
import { buildParentMenuPaletteColors } from '../lib/heroThemes';
import {
  computeFrontpageCoverSignature,
  syncFrontpageFeaturedCoverAndMeta,
} from '../lib/frontpageCoverManager';
import {
  THEME_PALETTES,
  applyPaletteToDocument,
  applyThemeBackgroundMode,
} from '../lib/palettes';
import {
  calculateReadingTime,
  inspectBodyHeadingsH1,
  sanitizeBodyHeadingsH1,
  type BodyH1InspectionResult,
} from '../lib/markdown';
import { resolveAbsoluteImageUrl } from '../lib/seo';
import { buildFrontpageSocialCopy } from '../lib/socialSeoCopy';
import {
  EXPECTED_WORKER_VERSION,
  checkWorkerSyncStatus,
  detectCurrentAllowedOrigins,
  dismissWorkerAlert,
  getWorkerScriptSource,
  isWorkerAlertDismissed,
  normalizeWorkerUrl,
  type WorkerSyncReason,
} from '../lib/workerSync';
import type { StorageAdapter } from '../lib/storage/adapter';
import type {
  AdminSession,
  ArticleTocLayoutMode,
  CommentsConfig,
  DevLogConfig,
  Note,
  NoteStatus,
  SiteLanguage,
  ThemeBackgroundMode,
  ThemePaletteId,
  VaultStats,
} from '../types/note';
import { AdSenseComplianceTab } from './AdSenseComplianceTab';
import { AdminFloatingMenu } from './AdminFloatingMenu';
import { BannerRotatorCustomizer } from './BannerRotatorCustomizer';
import { CommentsAdminTab } from './CommentsAdminTab';
import { CustomSnippetsTab } from './CustomSnippetsTab';
import { HeroCustomizer } from './HeroCustomizer';
import type { LegalPageId } from './LegalPagesView';
import { LogoCustomizer } from './LogoCustomizer';
import { NoteEditor } from './NoteEditor';
import { NoteImportPanel } from './NoteImportPanel';

export type AdminTab = 'notes' | 'editor' | 'stats' | 'comments' | 'settings';

interface AdminDashboardProps {
  config: DevLogConfig;
  session: AdminSession;
  notes: Note[];
  storage: StorageAdapter;
  isDark: boolean;
  initialEditNote?: Note | null;
  activeTab?: AdminTab;
  onTabChange?: (tab: AdminTab) => void;
  composeRequestNonce?: number;
  onRegisterSaveConfig?: (handler: (() => Promise<void>) | null) => void;
  onRegisterSaveNote?: (handler: (() => void) | null) => void;
  onSavingConfigChange?: (saving: boolean, justSaved: boolean) => void;
  onEditorStateChange?: (state: { saving: boolean; status: NoteStatus }) => void;
  onNotesChanged: () => Promise<Note[] | void>;
  onConfigChanged: (next: DevLogConfig) => void;
  onThemeModeChanged: (mode: ThemeBackgroundMode) => void;
  onOpenNotePublic: (slug: string) => void;
  onOpenLegalPage: (page: LegalPageId) => void;
}
type AdminNotesPerPageOption = 5 | 10 | 20 | 50 | 'all';

const ADMIN_NOTES_PER_PAGE_KEY = 'devlog_admin_notes_per_page';

function parseAdminNotesPerPage(raw: string | null): AdminNotesPerPageOption {
  if (raw === 'all') return 'all';
  const num = Number(raw);
  if (num === 5 || num === 10 || num === 20 || num === 50) return num;
  return 10;
}

function getAdminPageNumbers(current: number, total: number): Array<number | 'ellipsis'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
}

export function AdminDashboard({
  config,
  session,
  notes,
  storage,
  isDark,
  initialEditNote,
  activeTab: controlledTab,
  onTabChange,
  composeRequestNonce,
  onRegisterSaveConfig,
  onRegisterSaveNote,
  onSavingConfigChange,
  onEditorStateChange,
  onNotesChanged,
  onConfigChanged,
  onThemeModeChanged,
  onOpenNotePublic,
  onOpenLegalPage,
}: AdminDashboardProps) {
  const [internalTab, setInternalTab] = useState<AdminTab>(initialEditNote ? 'editor' : 'notes');
  const tab = controlledTab ?? internalTab;
  const setTab = useCallback(
    (next: AdminTab) => {
      if (onTabChange) {
        onTabChange(next);
      } else {
        setInternalTab(next);
      }
    },
    [onTabChange]
  );
  const [editingNote, setEditingNote] = useState<Note | null>(initialEditNote || null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [h1AuditPanelOpen, setH1AuditPanelOpen] = useState(false);
  const [h1AuditFilter, setH1AuditFilter] = useState<'all' | 'published'>('all');
  const [h1BulkFixing, setH1BulkFixing] = useState(false);
  const [h1SingleFixingSlug, setH1SingleFixingSlug] = useState<string | null>(null);
  const [h1BulkProgress, setH1BulkProgress] = useState<{
    current: number;
    total: number;
    currentTitle: string;
  } | null>(null);
  const [h1AuditLastSummary, setH1AuditLastSummary] = useState<{
    fixedCount: number;
    removedLeading: number;
    demotedCount: number;
    failed: Array<{ title: string; error: string }>;
  } | null>(null);
  const [adminNotesQuery, setAdminNotesQuery] = useState<string>('');
  const [adminNotesSort, setAdminNotesSort] = useState<'newest' | 'oldest'>('newest');
  const [adminNotesStatusFilter, setAdminNotesStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [adminNotesPage, setAdminNotesPage] = useState<number>(1);
  const [adminNotesPerPage, setAdminNotesPerPage] = useState<AdminNotesPerPageOption>(() => {
    if (typeof window === 'undefined') return 10;
    try {
      return parseAdminNotesPerPage(window.localStorage.getItem(ADMIN_NOTES_PER_PAGE_KEY));
    } catch {
      return 10;
    }
  });
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Settings form state
  const [cfgDraft, setCfgDraft] = useState<DevLogConfig>(config);
  const [newAdminPass, setNewAdminPass] = useState('');
  const [copiedConfig, setCopiedConfig] = useState(false);
  const [configExportFormat, setConfigExportFormat] = useState<'d1-bootstrap' | 'full'>(() =>
    config.storageMode === 'd1' ? 'd1-bootstrap' : 'full'
  );
  const [syncingD1Explicit, setSyncingD1Explicit] = useState(false);
  const [syncingWorkspaceConfig, setSyncingWorkspaceConfig] = useState(false);
  const [workspaceConfigJustSynced, setWorkspaceConfigJustSynced] = useState(false);
  const [syncingSeo, setSyncingSeo] = useState(false);
  const [activeAdvancedSection, setActiveAdvancedSection] = useState<
    | 'article-layout'
    | 'palette'
    | 'language-storage'
    | 'brand-pagination'
    | 'logo-studio'
    | 'hero-home'
    | 'adsense-legal'
    | 'custom-snippets'
    | 'banner-rotator'
    | 'backend-security'
    | 'export-config'
  >('article-layout');
  const [mobileAdvMenuOpen, setMobileAdvMenuOpen] = useState(false);
  const [activeNewbieSection, setActiveNewbieSection] = useState<
    'colors' | 'identity' | 'logo' | 'hero' | 'security'
  >('colors');
  const [settingsExperienceMode, setSettingsExperienceMode] = useState<'newbie' | 'advanced'>(() => {
    if (typeof window === 'undefined') return 'newbie';
    try {
      return window.localStorage.getItem('devlog_settings_experience_mode') === 'advanced'
        ? 'advanced'
        : 'newbie';
    } catch {
      return 'newbie';
    }
  });
  const [configSyncState, setConfigSyncState] = useState<
    'idle' | 'pending' | 'syncing' | 'synced' | 'local-only' | 'error'
  >('idle');
  const [configSyncDetail, setConfigSyncDetail] = useState<string>('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configJustSaved, setConfigJustSaved] = useState(false);
  const savedBadgeTimerRef = useRef<number | null>(null);
  const dashboardTopRef = useRef<HTMLElement | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const queuedConfigRef = useRef<DevLogConfig | null>(null);
  const latestStorageRef = useRef(storage);
  const latestNotesRef = useRef<Note[]>(notes);
  const latestConfigRef = useRef<DevLogConfig>(cfgDraft);
  const [refreshingFrontpageCover, setRefreshingFrontpageCover] = useState(false);
  const initialFrontpageBootstrapDoneRef = useRef(false);
  const [workerAlertVisible, setWorkerAlertVisible] = useState(false);
  const [workerAlertReason, setWorkerAlertReason] = useState<
    WorkerSyncReason | 'no-url' | 'verified' | null
  >(null);
  const [workerRemoteVersion, setWorkerRemoteVersion] = useState<string | null>(null);
  const [workerCheckError, setWorkerCheckError] = useState<string | null>(null);
  const [checkingWorkerStatus, setCheckingWorkerStatus] = useState(false);
  const [copiedWorkerScript, setCopiedWorkerScript] = useState(false);
  const [copiedAllowedOrigin, setCopiedAllowedOrigin] = useState(false);
  const workerAlertVisibleRef = useRef(false);
  workerAlertVisibleRef.current = workerAlertVisible;

  const verifyWorkerStatus = useCallback(
    async (opts?: {
      forceShow?: boolean;
      keepOpenIfVerified?: boolean;
      targetMode?: DevLogConfig['storageMode'];
      targetUrl?: string;
    }) => {
      const mode = opts?.targetMode ?? latestConfigRef.current.storageMode;
      const workerUrl = (opts?.targetUrl ?? latestConfigRef.current.d1.workerUrl).trim();

      if (mode !== 'd1') {
        setWorkerAlertVisible(false);
        return;
      }

      if (!workerUrl) {
        setWorkerRemoteVersion(null);
        setWorkerCheckError(null);
        setWorkerAlertReason('no-url');
        if (opts?.forceShow || !isWorkerAlertDismissed('no-url', EXPECTED_WORKER_VERSION)) {
          setWorkerAlertVisible(true);
        }
        return;
      }

      setCheckingWorkerStatus(true);
      try {
        const res = await checkWorkerSyncStatus(
          workerUrl,
          isEnglishLang(latestConfigRef.current.site.language)
        );
        setWorkerRemoteVersion(res.remoteVersion);
        setWorkerCheckError(res.errorDetail || null);

        if (!res.upToDate) {
          setWorkerAlertReason(res.reason);
          if (opts?.forceShow || !isWorkerAlertDismissed(workerUrl, EXPECTED_WORKER_VERSION)) {
            setWorkerAlertVisible(true);
          }
          return;
        }

        // Jika alert sedang terbuka dan user menekan Cek Ulang, pertahankan alert
        // sampai user sendiri menekan ikon X.
        if (opts?.keepOpenIfVerified || workerAlertVisibleRef.current) {
          setWorkerAlertReason('verified');
          setWorkerAlertVisible(true);
        } else if (opts?.forceShow) {
          const isEnLang = isEnglishLang(latestConfigRef.current.site.language);
          setStatusMessage(
            isEnLang
              ? `Cloudflare Worker is up to date (v${res.remoteVersion}).`
              : `Cloudflare Worker Anda sudah memakai versi terbaru (v${res.remoteVersion}).`
          );
        }
      } finally {
        setCheckingWorkerStatus(false);
      }
    },
    []
  );

  useEffect(() => {
    if (cfgDraft.storageMode !== 'd1') {
      setWorkerAlertVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void verifyWorkerStatus({
        targetMode: cfgDraft.storageMode,
        targetUrl: cfgDraft.d1.workerUrl,
      });
    }, 550);
    return () => window.clearTimeout(timer);
  }, [cfgDraft.storageMode, cfgDraft.d1.workerUrl, verifyWorkerStatus]);

  const detectedAllowedOrigins = useMemo(
    () => detectCurrentAllowedOrigins(cfgDraft.site.baseUrl),
    [cfgDraft.site.baseUrl]
  );

  const handleCopyAllowedOrigin = async () => {
    if (!detectedAllowedOrigins.csvValue) return;
    try {
      await navigator.clipboard.writeText(detectedAllowedOrigins.csvValue);
      setCopiedAllowedOrigin(true);
      window.setTimeout(() => setCopiedAllowedOrigin(false), 2400);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCopyWorkerScript = async () => {
    try {
      await navigator.clipboard.writeText(getWorkerScriptSource());
      setCopiedWorkerScript(true);
      window.setTimeout(() => setCopiedWorkerScript(false), 2600);
    } catch {
      setErrorMessage(
        en
          ? 'Failed to copy worker.js automatically. Please use Download worker.js.'
          : 'Gagal menyalin worker.js secara otomatis. Silakan gunakan tombol Unduh worker.js.'
      );
    }
  };

  const handleDownloadWorkerScript = () => {
    const blob = new Blob([getWorkerScriptSource()], {
      type: 'application/javascript; charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'worker.js';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDismissWorkerAlert = () => {
    const targetUrl = cfgDraft.d1.workerUrl.trim() || 'no-url';
    dismissWorkerAlert(targetUrl, EXPECTED_WORKER_VERSION);
    setWorkerAlertVisible(false);
  };

  useEffect(() => {
    latestStorageRef.current = storage;
  }, [storage]);

  useEffect(() => {
    latestNotesRef.current = notes;
  }, [notes]);

  useEffect(() => {
    latestConfigRef.current = cfgDraft;
  }, [cfgDraft]);

  useEffect(() => {
    onSavingConfigChange?.(savingConfig, configJustSaved);
  }, [savingConfig, configJustSaved, onSavingConfigChange]);

  useEffect(() => {
    return () => {
      if (savedBadgeTimerRef.current) {
        window.clearTimeout(savedBadgeTimerRef.current);
      }
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
        if (queuedConfigRef.current) {
          const pending = queuedConfigRef.current;
          queuedConfigRef.current = null;
          void syncWorkspaceConfigJs(pending);
          void latestStorageRef.current.saveRemoteConfig(pending);
        }
      }
    };
  }, []);

  const handleSetExperienceMode = (nextMode: 'newbie' | 'advanced') => {
    setSettingsExperienceMode(nextMode);
    try {
      window.localStorage.setItem('devlog_settings_experience_mode', nextMode);
    } catch {
      // ignore
    }
  };

  const handleChangeAdminNotesPerPage = (nextValue: string) => {
    const parsed = parseAdminNotesPerPage(nextValue);
    setAdminNotesPerPage(parsed);
    setAdminNotesPage(1);
    try {
      window.localStorage.setItem(ADMIN_NOTES_PER_PAGE_KEY, String(parsed));
    } catch {
      // ignore
    }
  };

  const en = isEnglishLang(config.site.language);

  const parentMenuPalette = useMemo(
    () =>
      buildParentMenuPaletteColors(
        cfgDraft.site.palette || config.site.palette,
        isDark ? 'dark' : 'light',
        cfgDraft.site.heroAccentOverride ?? config.site.heroAccentOverride
      ),
    [
      cfgDraft.site.palette,
      config.site.palette,
      isDark,
      cfgDraft.site.heroAccentOverride,
      config.site.heroAccentOverride,
    ]
  );

  const filteredAdminNotes = useMemo(() => {
    const q = adminNotesQuery.trim().toLowerCase();
    const tagQ = q.replace(/^#+/, '');
    const list = notes.filter((n) => {
      if (adminNotesStatusFilter !== 'all' && n.status !== adminNotesStatusFilter) return false;
      if (!q) return true;
      if (q.startsWith('#')) {
        return tagQ ? n.tags.some((t) => t.toLowerCase().includes(tagQ)) : true;
      }
      return (
        n.title.toLowerCase().includes(q) ||
        n.slug.toLowerCase().includes(q) ||
        n.summary.toLowerCase().includes(q) ||
        n.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) =>
      adminNotesSort === 'newest'
        ? b.updatedAt.localeCompare(a.updatedAt)
        : a.updatedAt.localeCompare(b.updatedAt)
    );
  }, [notes, adminNotesQuery, adminNotesStatusFilter, adminNotesSort]);

  const isFilteringAdminNotes =
    adminNotesQuery.trim().length > 0 || adminNotesStatusFilter !== 'all';

  const effectiveAdminPageSize =
    adminNotesPerPage === 'all' ? Math.max(1, filteredAdminNotes.length) : adminNotesPerPage;
  const adminTotalPages = Math.max(1, Math.ceil(filteredAdminNotes.length / effectiveAdminPageSize));
  const safeAdminNotesPage = Math.min(Math.max(1, adminNotesPage), adminTotalPages);
  const adminStartIdx = (safeAdminNotesPage - 1) * effectiveAdminPageSize;
  const paginatedAdminNotes = filteredAdminNotes.slice(
    adminStartIdx,
    adminStartIdx + effectiveAdminPageSize
  );

  const bodyH1Audit = useMemo(() => {
    const items: Array<{ note: Note; report: BodyH1InspectionResult }> = [];
    let publishedAffectedCount = 0;
    let draftAffectedCount = 0;
    let totalDuplicateH1Count = 0;

    for (const n of notes) {
      const report = inspectBodyHeadingsH1(n.contentMd, n.title);
      if (report.hasIssues) {
        items.push({ note: n, report });
        totalDuplicateH1Count += report.totalH1Count;
        if (n.status === 'published') {
          publishedAffectedCount += 1;
        } else {
          draftAffectedCount += 1;
        }
      }
    }

    items.sort((a, b) => {
      if (a.note.status !== b.note.status) {
        return a.note.status === 'published' ? -1 : 1;
      }
      return b.note.updatedAt.localeCompare(a.note.updatedAt);
    });

    return {
      items,
      publishedAffectedCount,
      draftAffectedCount,
      totalAffectedCount: items.length,
      totalDuplicateH1Count,
    };
  }, [notes]);

  const displayedH1AuditItems = useMemo(
    () =>
      h1AuditFilter === 'published'
        ? bodyH1Audit.items.filter((item) => item.note.status === 'published')
        : bodyH1Audit.items,
    [bodyH1Audit.items, h1AuditFilter]
  );

  type AdvancedSectionId =
    | 'article-layout'
    | 'palette'
    | 'language-storage'
    | 'brand-pagination'
    | 'logo-studio'
    | 'hero-home'
    | 'adsense-legal'
    | 'custom-snippets'
    | 'banner-rotator'
    | 'backend-security'
    | 'export-config';

  const advancedShortcuts: Array<{
    id: AdvancedSectionId;
    label: string;
    icon: typeof Palette;
    activeClass: string;
    idleClass: string;
    iconClass: string;
  }> = [
    {
      id: 'article-layout',
      label: en ? '1. Article Layout' : '1. Layout Artikel',
      icon: LayoutList,
      activeClass:
        'border-amber-400 dark:border-amber-500 bg-amber-100/95 dark:bg-amber-950/75 text-amber-950 dark:text-amber-50 ring-2 ring-amber-400/40 shadow-sm font-bold',
      idleClass:
        'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/30 text-amber-950/85 dark:text-amber-100/85 hover:bg-amber-100/80 dark:hover:bg-amber-900/45 font-medium',
      iconClass: 'text-amber-600 dark:text-amber-400',
    },
    {
      id: 'palette',
      label: en ? '2. Theme Colors' : '2. Warna Tema',
      icon: Palette,
      activeClass:
        'border-rose-400 dark:border-rose-500 bg-rose-100/95 dark:bg-rose-950/75 text-rose-950 dark:text-rose-50 ring-2 ring-rose-400/40 shadow-sm font-bold',
      idleClass:
        'border-rose-200/80 dark:border-rose-800/60 bg-rose-50/75 dark:bg-rose-950/30 text-rose-950/85 dark:text-rose-100/85 hover:bg-rose-100/80 dark:hover:bg-rose-900/45 font-medium',
      iconClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      id: 'language-storage',
      label: en ? '3. Language & Cloud Storage' : '3. Bahasa & Cloud Storage',
      icon: Languages,
      activeClass:
        'border-sky-400 dark:border-sky-500 bg-sky-100/95 dark:bg-sky-950/75 text-sky-950 dark:text-sky-50 ring-2 ring-sky-400/40 shadow-sm font-bold',
      idleClass:
        'border-sky-200/80 dark:border-sky-800/60 bg-sky-50/75 dark:bg-sky-950/30 text-sky-950/85 dark:text-sky-100/85 hover:bg-sky-100/80 dark:hover:bg-sky-900/45 font-medium',
      iconClass: 'text-sky-600 dark:text-sky-400',
    },
    {
      id: 'brand-pagination',
      label: en
        ? '4. Brand Text, Logo, Header, Footer & Pagination'
        : '4. Teks Brand, Logo, Header, Footer & Paginasi',
      icon: Sparkles,
      activeClass:
        'border-teal-400 dark:border-teal-500 bg-teal-100/95 dark:bg-teal-950/75 text-teal-950 dark:text-teal-50 ring-2 ring-teal-400/40 shadow-sm font-bold',
      idleClass:
        'border-teal-200/80 dark:border-teal-800/60 bg-teal-50/75 dark:bg-teal-950/30 text-teal-950/85 dark:text-teal-100/85 hover:bg-teal-100/80 dark:hover:bg-teal-900/45 font-medium',
      iconClass: 'text-teal-600 dark:text-teal-400',
    },
    {
      id: 'logo-studio',
      label: en ? '5. Logo Style, Slogan & Fonts' : '5. Gaya Logo, Slogan, & Font',
      icon: Type,
      activeClass:
        'border-violet-400 dark:border-violet-500 bg-violet-100/95 dark:bg-violet-950/75 text-violet-950 dark:text-violet-50 ring-2 ring-violet-400/40 shadow-sm font-bold',
      idleClass:
        'border-violet-200/80 dark:border-violet-800/60 bg-violet-50/75 dark:bg-violet-950/30 text-violet-950/85 dark:text-violet-100/85 hover:bg-violet-100/80 dark:hover:bg-violet-900/45 font-medium',
      iconClass: 'text-violet-600 dark:text-violet-400',
    },
    {
      id: 'hero-home',
      label: en ? '6. Frontpage Hero' : '6. Hero Beranda',
      icon: LayoutTemplate,
      activeClass:
        'border-amber-400 dark:border-amber-500 bg-amber-100/95 dark:bg-amber-950/75 text-amber-950 dark:text-amber-50 ring-2 ring-amber-400/40 shadow-sm font-bold',
      idleClass:
        'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/30 text-amber-950/85 dark:text-amber-100/85 hover:bg-amber-100/80 dark:hover:bg-amber-900/45 font-medium',
      iconClass: 'text-amber-600 dark:text-amber-400',
    },
    {
      id: 'adsense-legal',
      label: '7. AdSense & Legal',
      icon: FileCheck2,
      activeClass:
        'border-cyan-400 dark:border-cyan-500 bg-cyan-100/95 dark:bg-cyan-950/75 text-cyan-950 dark:text-cyan-50 ring-2 ring-cyan-400/40 shadow-sm font-bold',
      idleClass:
        'border-cyan-200/80 dark:border-cyan-800/60 bg-cyan-50/75 dark:bg-cyan-950/30 text-cyan-950/85 dark:text-cyan-100/85 hover:bg-cyan-100/80 dark:hover:bg-cyan-900/45 font-medium',
      iconClass: 'text-cyan-600 dark:text-cyan-400',
    },
    {
      id: 'custom-snippets',
      label: '8. Custom Script',
      icon: Code2,
      activeClass:
        'border-fuchsia-400 dark:border-fuchsia-500 bg-fuchsia-100/95 dark:bg-fuchsia-950/75 text-fuchsia-950 dark:text-fuchsia-50 ring-2 ring-fuchsia-400/40 shadow-sm font-bold',
      idleClass:
        'border-fuchsia-200/80 dark:border-fuchsia-800/60 bg-fuchsia-50/75 dark:bg-fuchsia-950/30 text-fuchsia-950/85 dark:text-fuchsia-100/85 hover:bg-fuchsia-100/80 dark:hover:bg-fuchsia-900/45 font-medium',
      iconClass: 'text-fuchsia-600 dark:text-fuchsia-400',
    },
    {
      id: 'banner-rotator',
      label: '9. Banner Rotator',
      icon: Megaphone,
      activeClass:
        'border-indigo-400 dark:border-indigo-500 bg-indigo-100/95 dark:bg-indigo-950/75 text-indigo-950 dark:text-indigo-50 ring-2 ring-indigo-400/40 shadow-sm font-bold',
      idleClass:
        'border-indigo-200/80 dark:border-indigo-800/60 bg-indigo-50/75 dark:bg-indigo-950/30 text-indigo-950/85 dark:text-indigo-100/85 hover:bg-indigo-100/80 dark:hover:bg-indigo-900/45 font-medium',
      iconClass: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      id: 'backend-security',
      label: en
        ? '10. Repo / Worker & Editor Room Password'
        : '10. Repo / Worker & Password Editor Room',
      icon: Lock,
      activeClass:
        'border-emerald-400 dark:border-emerald-500 bg-emerald-100/95 dark:bg-emerald-950/75 text-emerald-950 dark:text-emerald-50 ring-2 ring-emerald-400/40 shadow-sm font-bold',
      idleClass:
        'border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/30 text-emerald-950/85 dark:text-emerald-100/85 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/45 font-medium',
      iconClass: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      id: 'export-config',
      label: '11. Sync D1 & Bootstrap config.js',
      icon: Copy,
      activeClass:
        'border-slate-500 dark:border-slate-400 bg-slate-200/95 dark:bg-slate-800 text-slate-950 dark:text-white ring-2 ring-slate-400/50 shadow-sm font-bold',
      idleClass:
        'border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/60 text-slate-900 dark:text-slate-100 hover:bg-slate-200/75 dark:hover:bg-slate-800 font-medium',
      iconClass: 'text-slate-600 dark:text-slate-300',
    },
  ];

  useEffect(() => {
    setCfgDraft((prev) => ({
      ...prev,
      storageMode: config.storageMode,
      site: config.site,
      github: config.github,
      d1: config.d1,
      admin: config.admin,
      adsense: config.adsense,
    }));
  }, [config]);

  const exportedDraftCode = useMemo(() => exportConfigJsContent(cfgDraft), [cfgDraft]);
  const displayedConfigJsCode = useMemo(
    () =>
      cfgDraft.storageMode === 'd1' && configExportFormat === 'd1-bootstrap'
        ? exportD1BootstrapConfigJsContent(cfgDraft)
        : exportedDraftCode,
    [cfgDraft, configExportFormat, exportedDraftCode]
  );
  const initialWorkspaceSyncDoneRef = useRef(false);

  useEffect(() => {
    if (!import.meta.env.DEV || typeof window === 'undefined') return;
    if (!initialWorkspaceSyncDoneRef.current) {
      initialWorkspaceSyncDoneRef.current = true;
      void syncWorkspaceConfigJs(cfgDraft);
      return;
    }
    const timer = window.setTimeout(() => {
      void syncWorkspaceConfigJs(cfgDraft);
    }, 1000);
    return () => {
      window.clearTimeout(timer);
    };
  }, [exportedDraftCode]);

  const frontpageSocialPreview = useMemo(
    () =>
      buildFrontpageSocialCopy(
        cfgDraft.site,
        notes.filter((n) => n.status === 'published')
      ),
    [cfgDraft.site, notes]
  );

  const frontpageOgPreviewUrl = useMemo(() => {
    const raw =
      cfgDraft.site.frontpageOgImage ||
      (cfgDraft.site.heroBgImageUrl || '');
    if (!raw.trim()) return '';
    if (raw.startsWith('data:')) return raw;
    const base =
      cfgDraft.site.baseUrl || (typeof window !== 'undefined' ? window.location.origin : '');
    return resolveAbsoluteImageUrl(raw, base, cfgDraft.d1?.workerUrl) || raw;
  }, [cfgDraft.site.frontpageOgImage, cfgDraft.site.heroBgImageUrl, cfgDraft.site.baseUrl, cfgDraft.d1?.workerUrl]);

  useEffect(() => {
    if (initialEditNote) {
      setEditingNote(initialEditNote);
      setTab('editor');
    }
  }, [initialEditNote, setTab]);

  useEffect(() => {
    if (composeRequestNonce && composeRequestNonce > 0) {
      setEditingNote(null);
      setTab('editor');
    }
  }, [composeRequestNonce, setTab]);

  const loadStats = async () => {
    setLoadingStats(true);
    try {
      const data = await storage.getStats(notes);
      setStats(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to load statistics.'
          : 'Gagal memuat statistik.'
      );
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    if (tab === 'stats') {
      loadStats();
    }
  }, [tab]);

  const flushRemoteConfigSync = useCallback(
    async (
      targetCfg: DevLogConfig,
      options?: { forceWorkspaceWrite?: boolean }
    ): Promise<{
      synced: boolean;
      target: 'd1' | 'github' | 'local-only';
      workspaceWritten?: boolean;
      reason?: string;
      error?: string;
    }> => {
      if (syncInFlightRef.current) {
        queuedConfigRef.current = targetCfg;
        return { synced: false, target: 'local-only', reason: 'queued' };
      }

      syncInFlightRef.current = true;
      setConfigSyncState('syncing');
      setConfigSyncDetail(
        en
          ? 'Saved to localStorage, syncing config...'
          : 'Tersimpan di localStorage, menyinkronkan config...'
      );

      let result: {
        synced: boolean;
        target: 'd1' | 'github' | 'local-only';
        updatedAt?: string | null;
        workerNeedsRedeploy?: boolean;
        reason?: 'no-d1-token' | 'no-github-token' | 'no-remote-backend';
        error?: string;
      } = { synced: false, target: 'local-only' };
      let workspaceResult: { written: boolean; error?: string } = { written: false };

      let effectiveCfg = targetCfg;
      try {
        const coverSync = await syncFrontpageFeaturedCoverAndMeta({
          config: targetCfg,
          notes: latestNotesRef.current,
          storage: latestStorageRef.current,
        });
        if (coverSync?.sitePatch) {
          const savedWithCover = saveRuntimeConfigOverride({
            site: {
              ...targetCfg.site,
              ...coverSync.sitePatch,
            },
            adsense: targetCfg.adsense,
          });
          effectiveCfg = savedWithCover;
          setCfgDraft((prev) => ({
            ...prev,
            site: savedWithCover.site,
            adsense: savedWithCover.adsense,
          }));
          onConfigChanged(savedWithCover);
        }
      } catch (coverErr) {
        console.warn('Auto-generate cover frontpage 1080×1080 dilewati:', coverErr);
      }

      try {
        [result, workspaceResult] = await Promise.all([
          latestStorageRef.current.saveRemoteConfig(effectiveCfg),
          syncWorkspaceConfigJs(effectiveCfg, { force: options?.forceWorkspaceWrite }),
        ]);
      } finally {
        syncInFlightRef.current = false;
      }

      if (queuedConfigRef.current) {
        const nextQueued = queuedConfigRef.current;
        queuedConfigRef.current = null;
        return flushRemoteConfigSync(nextQueued);
      }

      if (result.synced && result.target === 'd1') {
        if (result.workerNeedsRedeploy) {
          setConfigSyncState('error');
          setConfigSyncDetail(
            en
              ? 'Saved locally, but Cloudflare Worker is outdated and stripped Hero Promo settings (heroArticleAd). Redeploy worker.js to Cloudflare Workers.'
              : 'Tersimpan lokal, namun Cloudflare Worker masih versi lama dan belum menyimpan Hero Promo (heroArticleAd). Deploy ulang file worker.js ke Cloudflare Workers.'
          );
        } else {
          setConfigSyncState('synced');
          setConfigSyncDetail(
            workspaceResult.written
              ? en
                ? 'Instantly saved to localStorage, Cloudflare D1 & public/config.js.'
                : 'Tersimpan instan di localStorage, Cloudflare D1 & file public/config.js.'
              : en
              ? 'Instantly saved to localStorage & Cloudflare D1.'
              : 'Tersimpan instan di localStorage & Cloudflare D1.'
          );
        }
      } else if (result.synced && result.target === 'github') {
        setConfigSyncState('synced');
        setConfigSyncDetail(
          workspaceResult.written
            ? en
              ? 'Instantly saved to localStorage, GitHub repo & workspace public/config.js.'
              : 'Tersimpan instan di localStorage, Repo GitHub & file public/config.js.'
            : en
            ? 'Instantly saved to localStorage & GitHub repo (public/config.js).'
            : 'Tersimpan instan di localStorage & Repo GitHub (public/config.js).'
        );
      } else if (result.error) {
        setConfigSyncState('error');
        setConfigSyncDetail(
          workspaceResult.written
            ? en
              ? `${result.error} (public/config.js updated locally.)`
              : `${result.error} (File public/config.js tetap diperbarui.)`
            : result.error
        );
      } else if (workspaceResult.written) {
        setConfigSyncState('synced');
        if (result.reason === 'no-d1-token') {
          setConfigSyncDetail(
            en
              ? 'Auto-saved to public/config.js & localStorage. Log in with Worker ADMIN_SECRET to also sync live to Cloudflare D1.'
              : 'Otomatis tersimpan ke file public/config.js & localStorage. Login Secret Worker jika ingin ikut sinkron live ke D1.'
          );
        } else if (result.reason === 'no-github-token') {
          setConfigSyncDetail(
            en
              ? 'Auto-saved to public/config.js & localStorage. Log in with GitHub PAT to also commit remotely.'
              : 'Otomatis tersimpan ke file public/config.js & localStorage. Login GitHub PAT jika ingin ikut commit ke repo.'
          );
        } else {
          setConfigSyncDetail(
            en
              ? 'Instantly saved to public/config.js & localStorage.'
              : 'Otomatis tersimpan ke file public/config.js & localStorage.'
          );
        }
      } else if (workspaceResult.error) {
        setConfigSyncState('error');
        setConfigSyncDetail(workspaceResult.error);
      } else {
        setConfigSyncState('local-only');
        if (result.reason === 'no-d1-token') {
          setConfigSyncDetail(
            en
              ? 'Saved in localStorage. Log in with your Worker ADMIN_SECRET to also sync directly to Cloudflare D1.'
              : 'Tersimpan di localStorage. Login dengan Secret Worker agar otomatis ikut tersimpan ke Cloudflare D1.'
          );
        } else if (result.reason === 'no-github-token') {
          setConfigSyncDetail(
            en
              ? 'Saved in localStorage. Log in with your GitHub PAT to also commit public/config.js automatically.'
              : 'Tersimpan di localStorage. Login dengan GitHub PAT agar otomatis ikut ter-commit ke repo GitHub.'
          );
        } else {
          setConfigSyncDetail(
            en
              ? 'Saved instantly in localStorage.'
              : 'Tersimpan instan di localStorage browser.'
          );
        }
      }

      return {
        ...result,
        error: result.error || workspaceResult.error,
        workspaceWritten: workspaceResult.written,
      };
    },
    [en, onConfigChanged]
  );

  const handleUpdateCommentsDraft = useCallback(
    async (nextComments: CommentsConfig, syncImmediately = false) => {
      const updated = saveRuntimeConfigOverride({
        comments: nextComments,
      });
      setCfgDraft((prev) => ({
        ...prev,
        comments: updated.comments,
      }));
      onConfigChanged(updated);

      if (syncImmediately) {
        await flushRemoteConfigSync(updated, { forceWorkspaceWrite: true });
      }
    },
    [flushRemoteConfigSync, onConfigChanged]
  );

  const syncFrontpageNow = useCallback(
    async (updatedNotes: Note[], forceImageRegen = false) => {
      if (forceImageRegen) setRefreshingFrontpageCover(true);
      try {
        const baseCfg = latestConfigRef.current;
        const coverSync = await syncFrontpageFeaturedCoverAndMeta({
          config: baseCfg,
          notes: updatedNotes,
          storage: latestStorageRef.current,
          forceImageRegen,
        });
        if (!coverSync?.sitePatch) return;
        const saved = saveRuntimeConfigOverride({
          site: {
            ...baseCfg.site,
            ...coverSync.sitePatch,
          },
          adsense: baseCfg.adsense,
        });
        setCfgDraft((prev) => ({
          ...prev,
          site: saved.site,
          adsense: saved.adsense,
        }));
        onConfigChanged(saved);
        await flushRemoteConfigSync(saved);
        if (forceImageRegen) {
          setStatusMessage(
            en
              ? '1080×1080 Frontpage featured image & social hook refreshed (previous cover deleted).'
              : 'Featured image Frontpage 1080×1080 & hook medsos diperbarui (cover lama otomatis dihapus).'
          );
        }
      } catch (err) {
        if (forceImageRegen) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to refresh 1080×1080 frontpage featured image.'
              : 'Gagal memperbarui featured image frontpage 1080×1080.'
          );
        } else {
          console.warn('Gagal auto-refresh cover frontpage 1080×1080:', err);
        }
      } finally {
        if (forceImageRegen) setRefreshingFrontpageCover(false);
      }
    },
    [en, flushRemoteConfigSync, onConfigChanged]
  );

  useEffect(() => {
    if (initialFrontpageBootstrapDoneRef.current) return;
    if (!storage.canPersistMediaPermanently()) return;
    if (notes.length === 0) return;
    const publishedOnly = notes.filter((n) => n.status === 'published');
    const liveSignature = computeFrontpageCoverSignature(cfgDraft.site, publishedOnly);
    if (cfgDraft.site.frontpageOgImage && cfgDraft.site.frontpageOgSignature === liveSignature) {
      initialFrontpageBootstrapDoneRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      if (initialFrontpageBootstrapDoneRef.current) return;
      initialFrontpageBootstrapDoneRef.current = true;
      void syncFrontpageNow(latestNotesRef.current, false);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [
    cfgDraft.site,
    notes,
    storage,
    syncFrontpageNow,
  ]);

  const scheduleRemoteConfigSync = useCallback(
    (nextCfg: DevLogConfig, immediate = false) => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      if (immediate) {
        queuedConfigRef.current = null;
        void flushRemoteConfigSync(nextCfg);
        return;
      }

      queuedConfigRef.current = nextCfg;
      setConfigSyncState('pending');
      setConfigSyncDetail(
        en
          ? 'Saved to localStorage · Preparing backend sync...'
          : 'Tersimpan di localStorage · Menyiapkan sinkronisasi Cloudflare/GitHub...'
      );
      syncTimerRef.current = window.setTimeout(() => {
        syncTimerRef.current = null;
        const pending = queuedConfigRef.current || nextCfg;
        queuedConfigRef.current = null;
        void flushRemoteConfigSync(pending);
      }, 700);
    },
    [en, flushRemoteConfigSync]
  );

  const handleLiveSiteAppearance = (
    patch: Partial<DevLogConfig['site']>,
    options?: { immediateRemote?: boolean }
  ) => {
    const updatedSite = {
      ...cfgDraft.site,
      ...patch,
    };

    let nextAdsense = cfgDraft.adsense;
    if (patch.footerWhatsapp !== undefined) {
      const prevWa = cfgDraft.site.footerWhatsapp.trim();
      const nextWa = updatedSite.footerWhatsapp.trim();
      if (!cfgDraft.adsense.contactPhone.trim() || cfgDraft.adsense.contactPhone.trim() === prevWa) {
        nextAdsense = { ...cfgDraft.adsense, contactPhone: nextWa };
      }
    }

    const saved = saveRuntimeConfigOverride({
      site: updatedSite,
      adsense: nextAdsense,
    });
    setCfgDraft((prev) => ({
      ...prev,
      site: saved.site,
      adsense: saved.adsense,
    }));
    onConfigChanged(saved);
    scheduleRemoteConfigSync(saved, Boolean(options?.immediateRemote));
  };

  const handleChangeLanguage = (nextLang: SiteLanguage) => {
    const swapped = resolveLocalizedBoilerplate(cfgDraft, nextLang);
    const updatedSite: DevLogConfig['site'] = {
      ...cfgDraft.site,
      language: nextLang,
      heroTitle: swapped.heroTitle,
      description: swapped.description,
    };
    const updatedAdsense: DevLogConfig['adsense'] = {
      ...cfgDraft.adsense,
      aboutBio: swapped.aboutBio,
      contactNote: swapped.contactNote,
      location: swapped.location,
    };

    const saved = saveRuntimeConfigOverride({
      site: updatedSite,
      adsense: updatedAdsense,
    });
    setCfgDraft((prev) => ({
      ...prev,
      site: saved.site,
      adsense: saved.adsense,
    }));
    onConfigChanged(saved);
    scheduleRemoteConfigSync(saved, true);

    setStatusMessage(
      settingsExperienceMode === 'newbie'
        ? nextLang === 'en-US'
          ? 'Blog language changed to English.'
          : 'Bahasa blog diubah ke Bahasa Indonesia.'
        : nextLang === 'en-US'
        ? 'Site language switched to English (en-US). HTML lang, hreflang="en", og:locale, JSON-LD inLanguage, navigation, and AdSense legal pages are updated live.'
        : 'Bahasa website diatur ke Bahasa Indonesia (id-ID). Tag HTML lang, hreflang="id", og:locale, JSON-LD inLanguage, navigasi, dan halaman syarat AdSense langsung diperbarui.'
    );
  };

  const handleSelectPalette = (paletteId: ThemePaletteId, nextBgMode?: ThemeBackgroundMode) => {
    const resolvedBgMode: ThemeBackgroundMode =
      nextBgMode ?? (isDark ? 'dark' : 'light');

    applyPaletteToDocument(paletteId);
    applyThemeBackgroundMode(resolvedBgMode, true);
    onThemeModeChanged(resolvedBgMode);

    handleLiveSiteAppearance(
      {
        palette: paletteId,
        paletteMode: resolvedBgMode,
      },
      { immediateRemote: true }
    );

    const paletteDef = THEME_PALETTES.find((p) => p.id === paletteId);
    const paletteName = (en ? paletteDef?.nameEn : paletteDef?.name) ?? paletteId;
    const bgLabel = resolvedBgMode === 'light'
      ? en
        ? 'Light Background'
        : 'Dasar Putih (Terang)'
      : en
      ? 'Dark Background'
      : 'Dasar Gelap (Dark)';
    setStatusMessage(
      en
        ? `Palette "${paletteName}" (${bgLabel}) applied live.`
        : `Palet "${paletteName}" dengan ${bgLabel} langsung diterapkan.`
    );
  };

  const handleDeleteNote = async (note: Note) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await storage.deleteNote(note.slug);
      const refreshedNotes = (await onNotesChanged()) || notes.filter((n) => n.slug !== note.slug);
      void syncFrontpageNow(refreshedNotes, false);
      if (config.storageMode === 'github' && session.githubToken) {
        void storage.syncSeoFilesToGitHub(refreshedNotes).catch(() => {});
      }
      setStatusMessage(
        en ? `Note "${note.title}" deleted.` : `Catatan "${note.title}" berhasil dihapus.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to delete note.'
          : 'Gagal menghapus catatan.'
      );
    }
  };

  const handleFixSingleBodyH1 = async (targetNote: Note) => {
    if (h1BulkFixing || h1SingleFixingSlug) return;
    const sanitized = sanitizeBodyHeadingsH1(targetNote.contentMd, targetNote.title);
    if (!sanitized.changed) return;

    setH1SingleFixingSlug(targetNote.slug);
    setErrorMessage(null);
    setStatusMessage(null);
    setH1AuditLastSummary(null);

    try {
      const updatedNote: Note = {
        ...targetNote,
        contentMd: sanitized.contentMd,
        readingTimeMin: calculateReadingTime(sanitized.contentMd),
        updatedAt: new Date().toISOString(),
      };
      const saved = await storage.saveNote(updatedNote);
      const fallbackNotes = notes.map((item) =>
        item.slug === targetNote.slug ? saved : item
      );
      const refreshedNotes = (await onNotesChanged()) || fallbackNotes;
      void syncFrontpageNow(refreshedNotes, false);
      if (config.storageMode === 'github' && session.githubToken) {
        void storage.syncSeoFilesToGitHub(refreshedNotes).catch(() => {});
      }
      setH1AuditLastSummary({
        fixedCount: 1,
        removedLeading: sanitized.removedLeadingH1 ? 1 : 0,
        demotedCount: sanitized.demotedCount,
        failed: [],
      });
      setStatusMessage(
        en
          ? `Fixed H1 headings in "${targetNote.title}" (${sanitized.removedLeadingH1 ? 'removed 1 duplicate leading H1, ' : ''}converted ${sanitized.demotedCount} heading(s) to H2).`
          : `Heading H1 di artikel "${targetNote.title}" berhasil dirapikan (${sanitized.removedLeadingH1 ? '1 H1 duplikat awal dihapus, ' : ''}${sanitized.demotedCount} heading diturunkan ke H2).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : en
          ? `Failed to fix H1 headings in "${targetNote.title}".`
          : `Gagal memperbaiki H1 di artikel "${targetNote.title}".`
      );
    } finally {
      setH1SingleFixingSlug(null);
    }
  };

  const handleBulkFixBodyH1 = async (
    itemsToFix: Array<{ note: Note; report: BodyH1InspectionResult }>
  ) => {
    if (h1BulkFixing || h1SingleFixingSlug || itemsToFix.length === 0) return;
    setH1BulkFixing(true);
    setH1BulkProgress({
      current: 0,
      total: itemsToFix.length,
      currentTitle: itemsToFix[0]?.note.title || '',
    });
    setErrorMessage(null);
    setStatusMessage(null);
    setH1AuditLastSummary(null);

    let fixedCount = 0;
    let removedLeading = 0;
    let demotedCount = 0;
    const failed: Array<{ title: string; error: string }> = [];
    const updatedBySlug = new Map<string, Note>();

    try {
      for (let i = 0; i < itemsToFix.length; i += 1) {
        const currentNote = itemsToFix[i].note;
        setH1BulkProgress({
          current: i + 1,
          total: itemsToFix.length,
          currentTitle: currentNote.title,
        });

        const sanitized = sanitizeBodyHeadingsH1(currentNote.contentMd, currentNote.title);
        if (!sanitized.changed) continue;

        try {
          const updatedNote: Note = {
            ...currentNote,
            contentMd: sanitized.contentMd,
            readingTimeMin: calculateReadingTime(sanitized.contentMd),
            updatedAt: new Date().toISOString(),
          };
          const saved = await storage.saveNote(updatedNote);
          updatedBySlug.set(currentNote.slug, saved);
          fixedCount += 1;
          if (sanitized.removedLeadingH1) removedLeading += 1;
          demotedCount += sanitized.demotedCount;
        } catch (err) {
          failed.push({
            title: currentNote.title,
            error:
              err instanceof Error
                ? err.message
                : en
                ? 'Failed to save repaired article'
                : 'Gagal menyimpan perbaikan artikel',
          });
        }
      }

      if (fixedCount > 0) {
        const fallbackList = notes.map((n) => updatedBySlug.get(n.slug) ?? n);
        const refreshedNotes = (await onNotesChanged()) || fallbackList;
        void syncFrontpageNow(refreshedNotes, false);
        if (config.storageMode === 'github' && session.githubToken) {
          void storage.syncSeoFilesToGitHub(refreshedNotes).catch(() => {});
        }
        setStatusMessage(
          en
            ? `Auto-fixed H1 headings in ${fixedCount} article(s): ${removedLeading} duplicate leading H1 removed, ${demotedCount} body H1(s) converted to H2.`
            : `Berhasil merapikan H1 di ${fixedCount} artikel: ${removedLeading} H1 duplikat awal dihapus & ${demotedCount} H1 isi diturunkan menjadi H2.`
        );
      }

      if (failed.length > 0) {
        setErrorMessage(
          en
            ? `${failed.length} article(s) could not be saved: ${failed.map((f) => f.title).join(', ')}.`
            : `${failed.length} artikel gagal disimpan: ${failed.map((f) => f.title).join(', ')}.`
        );
      }

      setH1AuditLastSummary({
        fixedCount,
        removedLeading,
        demotedCount,
        failed,
      });
    } finally {
      setH1BulkFixing(false);
      setH1BulkProgress(null);
    }
  };

  const handleSaveSettings = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setConfigJustSaved(false);
    setSavingConfig(true);

    try {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
        queuedConfigRef.current = null;
      }

      let nextAdminHash = cfgDraft.admin.passwordHash;
      if (newAdminPass.trim()) {
        if (newAdminPass.trim().length < 12) {
          setErrorMessage(
            en
              ? 'New Editor Room password must be at least 12 characters.'
              : 'Password Editor Room baru minimal 12 karakter.'
          );
          dashboardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        nextAdminHash = await hashAdminPassphrase(newAdminPass.trim());
        window.localStorage.setItem('devlog_local_admin_hash', nextAdminHash);
      }

      const prevWa = config.site.footerWhatsapp.trim();
      const nextWa = cfgDraft.site.footerWhatsapp.trim();
      const shouldSyncPhone =
        !cfgDraft.adsense.contactPhone.trim() || cfgDraft.adsense.contactPhone.trim() === prevWa;

      const updated = saveRuntimeConfigOverride({
        ...cfgDraft,
        adsense: shouldSyncPhone
          ? { ...cfgDraft.adsense, contactPhone: nextWa }
          : cfgDraft.adsense,
        admin: { passwordHash: nextAdminHash },
      });
      setCfgDraft(updated);
      applyPaletteToDocument(updated.site.palette);
      applyThemeBackgroundMode(updated.site.paletteMode, true);
      onThemeModeChanged(updated.site.paletteMode);
      onConfigChanged(updated);
      setNewAdminPass('');

      const syncRes = await flushRemoteConfigSync(updated, { forceWorkspaceWrite: true });
      if (syncRes.error) {
        setStatusMessage(
          en
            ? 'Settings saved in localStorage, but backend sync failed.'
            : 'Pengaturan tersimpan di localStorage, namun sinkronisasi ke backend gagal.'
        );
        setErrorMessage(syncRes.error);
        dashboardTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }

      setConfigJustSaved(true);
      if (savedBadgeTimerRef.current) {
        window.clearTimeout(savedBadgeTimerRef.current);
      }
      savedBadgeTimerRef.current = window.setTimeout(() => {
        setConfigJustSaved(false);
      }, 2500);

      if (syncRes.synced && syncRes.target === 'd1') {
        setStatusMessage(
          syncRes.workspaceWritten
            ? en
              ? 'Settings saved to localStorage, Cloudflare D1 & public/config.js!'
              : 'Pengaturan tersimpan ke localStorage, Cloudflare D1 & file public/config.js!'
            : en
            ? 'Settings saved in localStorage & synced to Cloudflare D1!'
            : 'Pengaturan tersimpan di localStorage & Cloudflare D1!'
        );
        return;
      }
      if (syncRes.synced && syncRes.target === 'github') {
        setStatusMessage(
          syncRes.workspaceWritten
            ? en
              ? 'Settings saved to localStorage, GitHub & workspace public/config.js!'
              : 'Pengaturan tersimpan ke localStorage, Repo GitHub & file public/config.js!'
            : en
            ? 'Settings saved in localStorage & committed to GitHub (public/config.js)!'
            : 'Pengaturan tersimpan di localStorage & di-commit ke GitHub (public/config.js)!'
        );
        return;
      }
      if (syncRes.workspaceWritten) {
        setStatusMessage(
          en
            ? 'Settings saved to localStorage and written directly to public/config.js!'
            : 'Pengaturan tersimpan di localStorage dan otomatis ditulis ke file public/config.js!'
        );
        return;
      }

      setStatusMessage(
        settingsExperienceMode === 'newbie'
          ? en
            ? 'Your blog settings have been saved!'
            : 'Pengaturan blog kamu berhasil disimpan di browser ini!'
          : en
          ? 'Settings saved in localStorage. Log in with Worker Secret / GitHub PAT for automatic remote sync, or copy config.js below.'
          : 'Pengaturan tersimpan di localStorage browser ini. Login dengan Secret Worker / GitHub PAT untuk sinkronisasi otomatis, atau salin config.js di bawah.'
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const saveSettingsLatestRef = useRef<() => Promise<void>>(async () => {});
  saveSettingsLatestRef.current = () => handleSaveSettings();

  useEffect(() => {
    if (!onRegisterSaveConfig) return;
    onRegisterSaveConfig(() => saveSettingsLatestRef.current());
    return () => {
      onRegisterSaveConfig(null);
    };
  }, [onRegisterSaveConfig]);

  const handleSyncSeoToGitHub = async () => {
    setSyncingSeo(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await storage.syncSeoFilesToGitHub(notes);
      setStatusMessage(
        en
          ? 'public/sitemap.xml and public/robots.txt committed to GitHub.'
          : 'File public/sitemap.xml dan public/robots.txt berhasil di-commit ke GitHub.'
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to sync SEO files to GitHub.'
          : 'Gagal sinkronisasi SEO ke GitHub.'
      );
    } finally {
      setSyncingSeo(false);
    }
  };

  const handleCopyConfigJs = async () => {
    await navigator.clipboard.writeText(displayedConfigJsCode);
    setCopiedConfig(true);
    setTimeout(() => setCopiedConfig(false), 2000);
  };

  const handleDownloadConfigJs = () => {
    const blob = new Blob([displayedConfigJsCode], {
      type: 'application/javascript;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'config.js';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExplicitSyncToD1 = async () => {
    setSyncingD1Explicit(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const saved = saveRuntimeConfigOverride(cfgDraft);
      setCfgDraft(saved);
      onConfigChanged(saved);
      const res = await flushRemoteConfigSync(saved, { forceWorkspaceWrite: false });
      if (res.synced && res.target === 'd1') {
        setStatusMessage(
          en
            ? 'All site, Hero, Logo, Banner Rotator & AdSense settings are now saved inside Cloudflare D1 (site_config table). No GitHub config.js commit needed!'
            : 'Seluruh pengaturan situs, Hero, Logo, Banner Rotator & AdSense berhasil disimpan ke database Cloudflare D1 (tabel site_config). Tidak perlu commit public/config.js ke GitHub!'
        );
      } else if (res.error) {
        setErrorMessage(res.error);
      } else {
        setErrorMessage(
          en
            ? 'Sign in with your Worker ADMIN_SECRET on your deployed site (or enter Worker URL in Section 7A) to push settings directly to Cloudflare D1.'
            : 'Login dengan Worker ADMIN_SECRET pada situs produksi Anda (dan pastikan URL Worker terisi di Bagian 7A) untuk mengirim seluruh config langsung ke database Cloudflare D1.'
        );
      }
    } finally {
      setSyncingD1Explicit(false);
    }
  };

  const handleManualWriteWorkspaceConfigJs = async () => {
    setSyncingWorkspaceConfig(true);
    setErrorMessage(null);
    try {
      const saved = saveRuntimeConfigOverride(cfgDraft);
      setCfgDraft(saved);
      onConfigChanged(saved);
      const res = await syncWorkspaceConfigJs(saved, { force: true });
      if (res.written) {
        setWorkspaceConfigJustSynced(true);
        window.setTimeout(() => setWorkspaceConfigJustSynced(false), 2500);
        setStatusMessage(
          en
            ? 'public/config.js updated directly on disk.'
            : 'File public/config.js berhasil diperbarui langsung di disk.'
        );
      } else {
        setErrorMessage(
          res.error ||
            (en
              ? 'Direct disk write is only available in local dev mode.'
              : 'Penulisan file langsung hanya tersedia di mode dev lokal.')
        );
      }
    } finally {
      setSyncingWorkspaceConfig(false);
    }
  };

  return (
    <main ref={dashboardTopRef} className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 scroll-mt-20">
      {/* Workspace Header */}
      <div className="pb-6 mb-6 border-b border-slate-200 dark:border-slate-800">
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Editor Room · {storage.getActiveBackendLabel()}
          {session.githubUser ? ` · @${session.githubUser}` : ''}
        </p>
        <h1 className="text-2xl font-display font-bold text-slate-900 dark:text-white mt-0.5">
          {en
            ? `Editorial Workspace & Settings — ${config.site.title}`
            : `Ruang Editorial & Pengaturan ${config.site.title}`}
        </h1>
      </div>

      {/* Parent Navigation Menus — Compact Responsive & Sticky Floating Auto-Hide */}
      <AdminFloatingMenu
        tab={tab}
        onSelectTab={(nextTab) => {
          if (nextTab === 'notes') setImportModalOpen(false);
          if (nextTab === 'editor' && tab !== 'editor') {
            setEditingNote(null);
          }
          setTab(nextTab);
        }}
        notesCount={notes.length}
        isEditingNote={tab === 'editor' && Boolean(editingNote)}
        en={en}
        paletteColors={parentMenuPalette}
      />

      {cfgDraft.storageMode === 'd1' && workerAlertVisible && (
        <div
          role="alert"
          aria-live="polite"
          className={`mb-6 rounded-xl border p-4 sm:p-5 shadow-sm transition-colors ${
            workerAlertReason === 'verified'
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/95 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-100'
              : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/95 dark:bg-amber-950/35 text-amber-950 dark:text-amber-100'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                workerAlertReason === 'verified'
                  ? 'bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300'
                  : 'bg-amber-100 dark:bg-amber-900/60 text-amber-700 dark:text-amber-300'
              }`}
            >
              {workerAlertReason === 'verified' ? (
                <Check className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-display font-bold leading-snug">
                    {workerAlertReason === 'verified'
                      ? en
                        ? `Cloudflare Worker Verified (${EXPECTED_WORKER_VERSION})`
                        : `Cloudflare Worker Terverifikasi (${EXPECTED_WORKER_VERSION})`
                      : workerAlertReason === 'no-url'
                      ? en
                        ? 'Cloudflare Worker Setup: Copy & Paste worker.js'
                        : 'Setup Cloudflare Worker: Salin & Paste Ulang worker.js'
                      : en
                      ? 'Action Required: Update Your Cloudflare Worker (worker.js)'
                      : 'Perlu Update Cloudflare Worker: Salin & Paste Ulang worker.js'}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">
                    {workerAlertReason === 'verified' ? (
                      en ? (
                        <>
                          Your live Worker now matches the required code (
                          <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code>). Press
                          the <strong>X</strong> icon on the top right to dismiss this alert.
                        </>
                      ) : (
                        <>
                          Worker aktif Anda sudah memakai kode versi terbaru (
                          <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code>). Silakan
                          tekan ikon <strong>X</strong> di kanan atas untuk menutup pengingat ini.
                        </>
                      )
                    ) : workerAlertReason === 'no-url' ? (
                      en ? (
                        'You selected Cloudflare Workers (Mode B). Copy worker.js below, paste & deploy it in your Cloudflare Worker dashboard, then enter your Worker URL under Appearance & Config → Backend & Security.'
                      ) : (
                        'Anda menggunakan jalur instalasi Cloudflare Workers (Mode B). Salin kode worker.js di bawah, paste & deploy ke Cloudflare Worker Anda, lalu masukkan URL Worker di menu Tampilan & Config → Koneksi Worker.'
                      )
                    ) : workerAlertReason === 'unreachable' ? (
                      en ? (
                        <>
                          Could not verify{' '}
                          <code className="font-mono font-semibold">
                            {normalizeWorkerUrl(cfgDraft.d1.workerUrl) || cfgDraft.d1.workerUrl.trim()}
                          </code>{' '}
                          ({workerCheckError || 'unreachable'}). Make sure the latest{' '}
                          <code className="font-mono font-semibold">worker.js</code> (
                          <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code>) is pasted
                          &amp; deployed in Cloudflare Workers Dashboard, the URL starts with{' '}
                          <code className="font-mono font-semibold">https://</code>, and{' '}
                          <code className="font-mono font-semibold">ALLOWED_ORIGIN</code> allows:{' '}
                          <code className="font-mono font-semibold break-all">
                            {detectedAllowedOrigins.csvValue || 'https://your-domain.com'}
                          </code>{' '}
                          (or <code className="font-mono font-semibold">*</code>).
                        </>
                      ) : (
                        <>
                          Gagal menghubungi{' '}
                          <code className="font-mono font-semibold">
                            {normalizeWorkerUrl(cfgDraft.d1.workerUrl) || cfgDraft.d1.workerUrl.trim()}
                          </code>{' '}
                          ({workerCheckError || 'tidak terjangkau'}). Pastikan kode{' '}
                          <code className="font-mono font-semibold">worker.js</code> terbaru (
                          <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code>) sudah
                          di-paste &amp; di-Deploy di Cloudflare Dashboard, URL diawali{' '}
                          <code className="font-mono font-semibold">https://</code>, dan variabel{' '}
                          <code className="font-mono font-semibold">ALLOWED_ORIGIN</code> mengizinkan domain aktif:{' '}
                          <code className="font-mono font-semibold break-all">
                            {detectedAllowedOrigins.csvValue || 'https://domain-anda.com'}
                          </code>
                          {detectedAllowedOrigins.origins.length > 1
                            ? ' (domain aktif saat ini & Base URL situs)'
                            : ''}{' '}
                          (atau <code className="font-mono font-semibold">*</code> sementara).
                        </>
                      )
                    ) : en ? (
                      <>
                        Your deployed Cloudflare Worker is still running{' '}
                        <code className="font-mono font-semibold">
                          {workerRemoteVersion || 'an older script'}
                        </code>
                        , while this app requires{' '}
                        <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code> (for live{' '}
                        <code className="font-mono">/api/seo-meta</code>, WhatsApp/Social OG previews,{' '}
                        <code className="font-mono">site_config</code>, and cover sync). Copy{' '}
                        <code className="font-mono font-semibold">worker.js</code> below, paste &amp; deploy
                        in Cloudflare Dashboard, then click <strong>X</strong> to close this notice.
                      </>
                    ) : (
                      <>
                        Cloudflare Worker Anda saat ini masih memakai versi{' '}
                        <code className="font-mono font-semibold">
                          {workerRemoteVersion || 'lama (belum terversi)'}
                        </code>
                        , sedangkan aplikasi membutuhkan versi{' '}
                        <code className="font-mono font-semibold">{EXPECTED_WORKER_VERSION}</code> (untuk{' '}
                        <code className="font-mono">/api/seo-meta</code> WhatsApp/Medsos,{' '}
                        <code className="font-mono">site_config</code>, dan sinkronisasi cover). Klik{' '}
                        <strong>Salin Kode worker.js</strong>, paste &amp; Deploy ulang di Cloudflare Workers
                        Dashboard, lalu tekan ikon <strong>X</strong> untuk menutup alert ini.
                      </>
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleDismissWorkerAlert}
                  aria-label={en ? 'Dismiss Worker update alert' : 'Tutup alert update Worker'}
                  title={en ? 'Close alert (only closes on X)' : 'Tutup alert'}
                  className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={handleCopyWorkerScript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-amber-500 dark:text-slate-950 hover:opacity-90 transition-opacity"
                >
                  {copiedWorkerScript ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {copiedWorkerScript
                      ? en
                        ? 'Copied worker.js!'
                        : 'Kode worker.js Tersalin!'
                      : en
                      ? 'Copy worker.js Code'
                      : 'Salin Kode worker.js'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadWorkerScript}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-current/25 bg-white/75 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{en ? 'Download worker.js' : 'Unduh worker.js'}</span>
                </button>

                {cfgDraft.d1.workerUrl.trim() && (
                  <button
                    type="button"
                    disabled={checkingWorkerStatus}
                    onClick={() =>
                      void verifyWorkerStatus({
                        forceShow: true,
                        keepOpenIfVerified: true,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-current/25 bg-white/75 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 disabled:opacity-60 transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${checkingWorkerStatus ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {checkingWorkerStatus
                        ? en
                          ? 'Checking Worker...'
                          : 'Memeriksa Worker...'
                        : en
                        ? 'Re-check Worker Status'
                        : 'Cek Ulang Status Worker'}
                    </span>
                  </button>
                )}

                {workerAlertReason === 'unreachable' && detectedAllowedOrigins.csvValue && (
                  <button
                    type="button"
                    onClick={handleCopyAllowedOrigin}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-current/25 bg-white/75 dark:bg-slate-900/60 hover:bg-white dark:hover:bg-slate-900 transition-colors"
                  >
                    {copiedAllowedOrigin ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedAllowedOrigin
                        ? en
                          ? 'Copied ALLOWED_ORIGIN!'
                          : 'ALLOWED_ORIGIN Tersalin!'
                        : en
                        ? 'Copy ALLOWED_ORIGIN'
                        : 'Salin ALLOWED_ORIGIN'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="mb-6 px-4 py-3 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 px-4 py-3 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-xs font-medium text-red-800 dark:text-red-300"
        >
          {errorMessage}
        </div>
      )}

      {/* TAB 1: NOTES TABLE OR INLINE IMPORTER */}
      {tab === 'notes' && importModalOpen ? (
        <NoteImportPanel
          onBack={() => setImportModalOpen(false)}
          existingNotes={notes}
          siteConfig={config.site}
          defaultAuthor={config.site.author}
          language={config.site.language}
          isDark={isDark}
          storage={storage}
          en={en}
          onBatchComplete={async (importedNotes) => {
            const refreshedNotes = (await onNotesChanged()) || notes;
            void syncFrontpageNow(refreshedNotes, false);
            if (config.storageMode === 'github' && session.githubToken) {
              void storage.syncSeoFilesToGitHub(refreshedNotes).catch(() => {});
            }
            setStatusMessage(
              en
                ? `Imported ${importedNotes.length} article(s) successfully.`
                : `${importedNotes.length} artikel berhasil diimpor ke database.`
            );
            setAdminNotesPage(1);
          }}
        />
      ) : tab === 'notes' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden">
          {notes.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                {en ? 'No notes saved yet.' : 'Belum ada catatan tersimpan.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingNote(null);
                    setTab('editor');
                  }}
                  className="px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn"
                >
                  {en ? 'Create First Note' : 'Buat Catatan Pertama'}
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{en ? 'IMPORT' : 'IMPORT'}</span>
                </button>
              </div>
            </div>
          ) : (
              <>
                {/* Search, Filter & Sort Toolbar (adapted from Frontpage search bar) */}
                <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 space-y-2.5">
                  <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={adminNotesQuery}
                        onChange={(e) => {
                          setAdminNotesQuery(e.target.value);
                          setAdminNotesPage(1);
                        }}
                        placeholder={
                          en
                            ? 'Search note titles, slugs, summaries, or #tag...'
                            : 'Cari judul catatan, slug, ringkasan, atau #tag...'
                        }
                        aria-label={
                          en
                            ? 'Search notes in table'
                            : 'Cari artikel di tabel daftar catatan'
                        }
                        className="w-full pl-10 pr-4 py-2 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)] min-h-[40px]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        value={adminNotesStatusFilter}
                        onChange={(e) => {
                          setAdminNotesStatusFilter(
                            e.target.value as 'all' | 'published' | 'draft'
                          );
                          setAdminNotesPage(1);
                        }}
                        aria-label={en ? 'Filter note status' : 'Filter status catatan'}
                        className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)] min-h-[40px]"
                      >
                        <option value="all">{en ? 'All Statuses' : 'Semua Status'}</option>
                        <option value="published">{en ? 'Published' : 'Terbit'}</option>
                        <option value="draft">Draft</option>
                      </select>

                      <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-1 min-h-[40px]">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400 mx-1.5 hidden sm:block" />
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNotesSort('newest');
                            setAdminNotesPage(1);
                          }}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            adminNotesSort === 'newest'
                              ? 'ml-accent-bg'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {en ? 'Newest' : 'Terbaru'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNotesSort('oldest');
                            setAdminNotesPage(1);
                          }}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            adminNotesSort === 'oldest'
                              ? 'ml-accent-bg'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {en ? 'Oldest' : 'Terlama'}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setImportModalOpen(false);
                          setH1AuditPanelOpen((prev) => !prev);
                        }}
                        title={
                          en
                            ? 'Internal data check for duplicate H1 headings (#, ===, <h1>) in existing articles'
                            : 'Internal data check untuk mendeteksi & memperbaiki H1 ganda (#, ===, <h1>) pada artikel terbit'
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold tracking-wide rounded-lg border transition-colors min-h-[40px] ${
                          h1AuditPanelOpen
                            ? 'border-red-600 bg-red-600 hover:bg-red-700 text-white shadow-sm'
                            : bodyH1Audit.totalAffectedCount > 0
                            ? 'border-red-300 dark:border-red-700 bg-red-100 dark:bg-red-950/60 text-red-900 dark:text-red-200 hover:bg-red-200/80 dark:hover:bg-red-900/70'
                            : 'border-red-200 dark:border-red-800/80 bg-red-50 dark:bg-red-950/35 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{en ? 'H1 Check' : 'Cek H1'}</span>
                        {bodyH1Audit.totalAffectedCount > 0 ? (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded tabular-nums ${
                              h1AuditPanelOpen
                                ? 'bg-white/20 text-white'
                                : 'bg-red-600 text-white'
                            }`}
                          >
                            {bodyH1Audit.totalAffectedCount}
                          </span>
                        ) : (
                          <span
                            className={`px-1.5 py-0.5 text-[10px] font-bold rounded tabular-nums ${
                              h1AuditPanelOpen
                                ? 'bg-white/20 text-white'
                                : 'bg-red-600/15 text-red-800 dark:bg-red-500/20 dark:text-red-200'
                            }`}
                          >
                            OK
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setH1AuditPanelOpen(false);
                          setImportModalOpen(true);
                        }}
                        title={
                          en
                            ? 'Import 1 or 100+ articles (JSON / Markdown)'
                            : 'Impor 1 hingga 100+ artikel sekaligus atau bertahap (JSON / Markdown)'
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold tracking-wide rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px]"
                      >
                        <Upload className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                        <span>IMPORT</span>
                      </button>
                    </div>
                  </div>

                  {isFilteringAdminNotes && (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span>
                        {en
                          ? `Showing ${filteredAdminNotes.length} matching notes out of ${notes.length} total.`
                          : `Menampilkan ${filteredAdminNotes.length} catatan cocok dari ${notes.length} total catatan.`}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setAdminNotesQuery('');
                          setAdminNotesStatusFilter('all');
                          setAdminNotesPage(1);
                        }}
                        className="font-medium underline underline-offset-4 hover:text-slate-900 dark:hover:text-white"
                      >
                        {en ? 'Reset search' : 'Reset pencarian'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Compact Internal Data Check Notice Bar when duplicate H1s are detected */}
                {bodyH1Audit.totalAffectedCount > 0 && !h1AuditPanelOpen && (
                  <div className="px-3 sm:px-4 py-3 border-b border-amber-200 dark:border-amber-800/80 bg-amber-50/90 dark:bg-amber-950/35 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-amber-950 dark:text-amber-100 min-w-0">
                        <p className="font-semibold">
                          {en
                            ? `Internal SEO Check: ${bodyH1Audit.totalAffectedCount} existing article(s) contain duplicate body H1 headings (${bodyH1Audit.publishedAffectedCount} published, ${bodyH1Audit.draftAffectedCount} draft).`
                            : `Internal Data Check: ${bodyH1Audit.totalAffectedCount} artikel memiliki H1 ganda di dalam isi (${bodyH1Audit.publishedAffectedCount} sudah terbit, ${bodyH1Audit.draftAffectedCount} draft).`}
                        </p>
                        <p className="text-[11px] opacity-90 mt-0.5">
                          {en
                            ? 'Scans #, ===, and <h1> in article bodies (keeps # inside code blocks intact) and converts extra H1s to H2.'
                            : 'Mendeteksi # tunggal, garis bawah ===, dan tag <h1> di isi artikel (# di blok kode tetap aman), lalu menurunkan H1 tambahan menjadi H2.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setH1AuditPanelOpen(true)}
                        className="px-3 py-2 text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-950 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 min-h-[40px]"
                      >
                        {en
                          ? `Inspect (${bodyH1Audit.totalAffectedCount})`
                          : `Tinjau Detail (${bodyH1Audit.totalAffectedCount})`}
                      </button>
                      <button
                        type="button"
                        disabled={h1BulkFixing || Boolean(h1SingleFixingSlug)}
                        onClick={() => {
                          setH1AuditPanelOpen(true);
                          void handleBulkFixBodyH1(bodyH1Audit.items);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60 min-h-[40px]"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        <span>
                          {en
                            ? `Auto-Fix All (${bodyH1Audit.totalAffectedCount})`
                            : `Perbaiki Semua (${bodyH1Audit.totalAffectedCount})`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline Smartphone-Friendly H1 Internal Data Check Panel */}
                {h1AuditPanelOpen && (
                  <div className="p-3 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <ShieldCheck className="w-4 h-4 text-[var(--ml-accent-text)] shrink-0" />
                          <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                            {en
                              ? 'Internal Data Check — Article Body H1 Audit'
                              : 'Internal Data Check — Audit Heading H1 Artikel'}
                          </h3>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed max-w-3xl">
                          {en
                            ? 'Checks all stored articles for extra H1 tags (# single, === Setext underline, or <h1>...</h1>). Leading H1 matching the article title is removed, remaining H1s become H2 (## / <h2>), and # comments inside fenced code blocks stay untouched.'
                            : 'Memindai isi artikel yang tersimpan untuk mencegah H1 ganda (# tunggal, garis bawah ===, maupun <h1>...</h1>). H1 pembuka yang sama dengan judul dihapus, H1 lainnya diturunkan ke H2 (## / <h2>), dan tanda # di dalam blok kode tetap aman.'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setH1AuditPanelOpen(false)}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 self-start min-h-[40px]"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{en ? 'Close Panel' : 'Tutup Panel'}</span>
                      </button>
                    </div>

                    {/* Concise Audit Counters & Scope Filter */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3">
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
                        <span className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                          {en
                            ? `Scanned ${notes.length} articles`
                            : `Dipindai: ${notes.length} artikel`}
                        </span>
                        <span
                          className={`font-semibold tabular-nums ${
                            bodyH1Audit.publishedAffectedCount > 0
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {en
                            ? `Published issues: ${bodyH1Audit.publishedAffectedCount}`
                            : `Terbit bermasalah: ${bodyH1Audit.publishedAffectedCount}`}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                          {en
                            ? `Draft issues: ${bodyH1Audit.draftAffectedCount}`
                            : `Draft bermasalah: ${bodyH1Audit.draftAffectedCount}`}
                        </span>
                        {bodyH1Audit.totalDuplicateH1Count > 0 && (
                          <span className="text-slate-600 dark:text-slate-400 tabular-nums">
                            {en
                              ? `Total body H1s: ${bodyH1Audit.totalDuplicateH1Count}`
                              : `Total H1 isi: ${bodyH1Audit.totalDuplicateH1Count}`}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 p-1 min-h-[40px]">
                          <button
                            type="button"
                            onClick={() => setH1AuditFilter('all')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              h1AuditFilter === 'all'
                                ? 'ml-accent-bg'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {en
                              ? `All (${bodyH1Audit.totalAffectedCount})`
                              : `Semua (${bodyH1Audit.totalAffectedCount})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setH1AuditFilter('published')}
                            className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors ${
                              h1AuditFilter === 'published'
                                ? 'ml-accent-bg'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {en
                              ? `Published (${bodyH1Audit.publishedAffectedCount})`
                              : `Terbit (${bodyH1Audit.publishedAffectedCount})`}
                          </button>
                        </div>

                        {displayedH1AuditItems.length > 0 && (
                          <button
                            type="button"
                            disabled={h1BulkFixing || Boolean(h1SingleFixingSlug)}
                            onClick={() => void handleBulkFixBodyH1(displayedH1AuditItems)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60 min-h-[40px]"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>
                              {h1BulkFixing && h1BulkProgress
                                ? en
                                  ? `Fixing ${h1BulkProgress.current}/${h1BulkProgress.total}...`
                                  : `Memperbaiki ${h1BulkProgress.current}/${h1BulkProgress.total}...`
                                : en
                                ? `Auto-Fix (${displayedH1AuditItems.length})`
                                : `Perbaiki Otomatis (${displayedH1AuditItems.length})`}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Batch progress indicator */}
                    {h1BulkFixing && h1BulkProgress && (
                      <div className="px-3.5 py-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-950 dark:text-amber-100 flex items-center gap-2.5">
                        <RefreshCw className="w-4 h-4 animate-spin shrink-0 text-amber-600" />
                        <span className="truncate">
                          {en
                            ? `Updating ${h1BulkProgress.current} of ${h1BulkProgress.total}: ${h1BulkProgress.currentTitle}`
                            : `Menyimpan ${h1BulkProgress.current} dari ${h1BulkProgress.total}: ${h1BulkProgress.currentTitle}`}
                        </span>
                      </div>
                    )}

                    {/* Last repair summary */}
                    {h1AuditLastSummary && (
                      <div className="px-3.5 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/35 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                        <span>
                          {en
                            ? `Last check & repair: updated ${h1AuditLastSummary.fixedCount} article(s), removed ${h1AuditLastSummary.removedLeading} duplicate leading H1, and converted ${h1AuditLastSummary.demotedCount} body H1(s) to H2.`
                            : `Hasil perbaikan terakhir: ${h1AuditLastSummary.fixedCount} artikel diperbarui, ${h1AuditLastSummary.removedLeading} H1 duplikat awal dihapus, dan ${h1AuditLastSummary.demotedCount} heading H1 isi diturunkan menjadi H2.`}
                        </span>
                      </div>
                    )}

                    {displayedH1AuditItems.length === 0 ? (
                      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/25 p-5 text-center space-y-1.5">
                        <CheckCircle2 className="w-6 h-6 mx-auto text-emerald-600 dark:text-emerald-400" />
                        <p className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                          {h1AuditFilter === 'published' && bodyH1Audit.draftAffectedCount > 0
                            ? en
                              ? `All published articles are clean! (${bodyH1Audit.draftAffectedCount} draft article(s) still have body H1s — switch filter to All to inspect.)`
                              : `Seluruh artikel yang sudah terbit bersih dari H1 ganda! (Masih ada ${bodyH1Audit.draftAffectedCount} draft — pilih filter Semua untuk memeriksanya.)`
                            : en
                            ? 'All articles pass single-H1 SEO check! Every article uses only 1 H1 from its main title.'
                            : 'Semua artikel lolos cek H1 tunggal! Tidak ditemukan heading H1 ganda (#, ===, atau <h1>) di dalam isi artikel.'}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-0.5">
                        {displayedH1AuditItems.map(({ note: itemNote, report }) => {
                          const isSingleFixing = h1SingleFixingSlug === itemNote.slug;
                          return (
                            <div
                              key={itemNote.slug}
                              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3.5 space-y-2.5"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide rounded ${
                                        itemNote.status === 'published'
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                      }`}
                                    >
                                      {itemNote.status === 'published'
                                        ? en
                                          ? 'Published'
                                          : 'Terbit'
                                        : 'Draft'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => onOpenNotePublic(itemNote.slug)}
                                      className="font-display font-semibold text-sm text-slate-900 dark:text-white hover:text-[var(--ml-accent-text)] text-left break-words"
                                    >
                                      {itemNote.title}
                                    </button>
                                  </div>
                                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                                    /{itemNote.slug}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px]">
                                    {report.duplicateLeadingCount > 0 && (
                                      <span className="px-2 py-0.5 rounded bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-red-700 dark:text-red-300 font-medium">
                                        {en
                                          ? `${report.duplicateLeadingCount} duplicate leading H1 (will remove)`
                                          : `${report.duplicateLeadingCount} H1 duplikat awal (dihapus)`}
                                      </span>
                                    )}
                                    {report.extraH1Count > 0 && (
                                      <span className="px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-800 dark:text-amber-200 font-medium">
                                        {en
                                          ? `${report.extraH1Count} body H1(s) → H2`
                                          : `${report.extraH1Count} H1 di isi → H2`}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    disabled={h1BulkFixing || Boolean(h1SingleFixingSlug)}
                                    onClick={() => void handleFixSingleBodyH1(itemNote)}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold rounded-lg bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-60 min-h-[40px]"
                                  >
                                    {isSingleFixing ? (
                                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Wrench className="w-3.5 h-3.5" />
                                    )}
                                    <span>
                                      {isSingleFixing
                                        ? en
                                          ? 'Fixing...'
                                          : 'Memperbaiki...'
                                        : en
                                        ? 'Auto-Fix'
                                        : 'Perbaiki'}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNote(itemNote);
                                      setTab('editor');
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px]"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>Edit</span>
                                  </button>
                                </div>
                              </div>

                              {report.samples.length > 0 && (
                                <div className="rounded-lg bg-slate-50 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 p-2.5 space-y-1 text-[11px] font-mono text-slate-700 dark:text-slate-300">
                                  {report.samples.slice(0, 3).map((sample, sIdx) => (
                                    <div key={`${itemNote.slug}-s-${sIdx}`} className="truncate">
                                      <span className="text-slate-400 mr-1.5">
                                        {en ? `L${sample.line}` : `B${sample.line}`} [
                                        {sample.syntax === 'markdown-hash'
                                          ? '#'
                                          : sample.syntax === 'setext-equals'
                                          ? '==='
                                          : '<h1>'}
                                        ]:
                                      </span>
                                      <span>{sample.text}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {filteredAdminNotes.length === 0 ? (
                  <div className="p-10 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {en
                        ? 'No notes match your search or status filter.'
                        : 'Tidak ada artikel yang cocok dengan pencarian atau filter Anda.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setAdminNotesQuery('');
                        setAdminNotesStatusFilter('all');
                        setAdminNotesPage(1);
                      }}
                      className="mt-3 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {en ? 'Show All Notes' : 'Tampilkan Semua Catatan'}
                    </button>
                  </div>
                ) : (
                  <>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900">
                        <th className="py-3 px-3 sm:px-4">{en ? 'Title & Slug' : 'Judul & Slug'}</th>
                        <th className="py-3 px-3 sm:px-4 text-right whitespace-nowrap w-[1%]">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                      {paginatedAdminNotes.map((n) => (
                        <tr key={n.slug} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                          <td className="py-3.5 px-3 sm:px-4 align-top min-w-0">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <button
                                type="button"
                                onClick={() => onOpenNotePublic(n.slug)}
                                className="font-display font-semibold text-slate-900 dark:text-slate-100 hover:text-[var(--ml-accent-text)] text-left break-words"
                              >
                                {n.title}
                              </button>
                              {n.hasLockedBlocks && (
                                <span
                                  title={
                                    en
                                      ? `${n.lockedCount} encrypted lock block(s)`
                                      : `${n.lockedCount} gembok terenkripsi`
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 dark:text-amber-400 tabular-nums shrink-0"
                                >
                                  <Lock className="w-3.5 h-3.5" />
                                  <span>{n.lockedCount}</span>
                                </span>
                              )}
                            </div>
                            <span className="block text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5 break-all sm:break-words">
                              /{n.slug}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 sm:px-4 align-top whitespace-nowrap text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <span
                                className={`text-xs font-semibold ${
                                  n.status === 'published'
                                    ? 'text-emerald-700 dark:text-emerald-400'
                                    : 'text-amber-700 dark:text-amber-400'
                                }`}
                              >
                                {n.status === 'published' ? (en ? 'Published' : 'Terbit') : 'Draft'}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteNote(n)}
                                className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                                title={en ? 'Delete note' : 'Hapus catatan'}
                                aria-label={en ? `Delete ${n.title}` : `Hapus ${n.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              {new Date(n.updatedAt).toLocaleDateString(en ? 'en-US' : 'id-ID')}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination & Items-per-page Bar */}
                <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                    {en
                      ? `Showing ${adminStartIdx + 1}–${Math.min(adminStartIdx + effectiveAdminPageSize, filteredAdminNotes.length)} of ${filteredAdminNotes.length} notes (Page ${safeAdminNotesPage} of ${adminTotalPages})`
                      : `Menampilkan ${adminStartIdx + 1}–${Math.min(adminStartIdx + effectiveAdminPageSize, filteredAdminNotes.length)} dari ${filteredAdminNotes.length} catatan (Halaman ${safeAdminNotesPage} dari ${adminTotalPages})`}
                  </p>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      <span className="whitespace-nowrap">{en ? 'Per page:' : 'Tampilkan:'}</span>
                      <select
                        value={String(adminNotesPerPage)}
                        onChange={(e) => handleChangeAdminNotesPerPage(e.target.value)}
                        aria-label={en ? 'Notes per page' : 'Jumlah catatan per halaman'}
                        className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                      >
                        <option value="5">{en ? '5 / page' : '5 / hal'}</option>
                        <option value="10">{en ? '10 / page' : '10 / hal'}</option>
                        <option value="20">{en ? '20 / page' : '20 / hal'}</option>
                        <option value="50">{en ? '50 / page' : '50 / hal'}</option>
                        <option value="all">{en ? 'All' : 'Semua'}</option>
                      </select>
                    </label>

                    <nav
                      aria-label={en ? 'Notes table pagination' : 'Paginasi daftar catatan'}
                      className="flex items-center gap-1"
                    >
                      <button
                        type="button"
                        disabled={safeAdminNotesPage <= 1}
                        onClick={() => setAdminNotesPage(Math.max(1, safeAdminNotesPage - 1))}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{en ? 'Previous' : 'Sebelumnya'}</span>
                      </button>

                      {getAdminPageNumbers(safeAdminNotesPage, adminTotalPages).map((item, idx) =>
                        item === 'ellipsis' ? (
                          <span
                            key={`admin-el-${idx}`}
                            className="px-1.5 text-xs text-slate-400 select-none"
                            aria-hidden="true"
                          >
                            …
                          </span>
                        ) : (
                          <button
                            key={item}
                            type="button"
                            onClick={() => setAdminNotesPage(item)}
                            aria-current={item === safeAdminNotesPage ? 'page' : undefined}
                            className={`inline-flex items-center justify-center min-w-[32px] h-8 px-2.5 text-xs font-semibold rounded-lg transition-colors tabular-nums ${
                              item === safeAdminNotesPage
                                ? 'ml-accent-bg'
                                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {item}
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        disabled={safeAdminNotesPage >= adminTotalPages}
                        onClick={() =>
                          setAdminNotesPage(Math.min(adminTotalPages, safeAdminNotesPage + 1))
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
                      >
                        <span className="hidden sm:inline">{en ? 'Next' : 'Berikutnya'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </nav>
                  </div>
                </div>
                  </>
                )}
              </>
          )}
        </div>
      )}

      {/* TAB 2: EDITORIAL GUI */}
      {tab === 'editor' && (
        <NoteEditor
          key={editingNote?.slug || editingNote?.id || 'new'}
          initialNote={editingNote}
          defaultAuthor={config.site.author}
          language={config.site.language}
          siteConfig={config.site}
          isDark={isDark}
          storage={storage}
          existingTags={Array.from(new Set(notes.flatMap((n) => n.tags || [])))}
          onStateChange={onEditorStateChange}
          onRegisterSubmit={onRegisterSaveNote}
          onSaveSuccess={async (saved) => {
            const refreshedNotes = (await onNotesChanged()) || notes;
            void syncFrontpageNow(refreshedNotes, false);
            if (config.storageMode === 'github' && session.githubToken) {
              void storage.syncSeoFilesToGitHub(refreshedNotes).catch(() => {});
            }
            setEditingNote(null);
            setStatusMessage(
              en ? `Note "${saved.title}" saved.` : `Catatan "${saved.title}" berhasil disimpan.`
            );
            setTab('notes');
          }}
          onCancel={() => {
            setEditingNote(null);
            setTab('notes');
          }}
        />
      )}

      {/* TAB 3: VIEWER & CRAWLER STATS */}
      {tab === 'stats' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {config.storageMode === 'd1' && config.d1.workerUrl
                ? en
                  ? 'Showing live visitor and crawler analytics from Cloudflare D1.'
                  : 'Menampilkan data kunjungan langsung dari database Cloudflare D1.'
                : en
                ? 'Mode A (GitHub Repo Only) records local session preview views. Enable Mode B (Cloudflare D1) for centralized Googlebot/Bingbot logs.'
                : 'Mode A (GitHub Repo Only) mencatat pratinjau kunjungan sesi lokal. Aktifkan Mode B (Cloudflare D1) untuk log Googlebot/Bingbot terpusat.'}
            </p>
            <button
              type="button"
              onClick={loadStats}
              disabled={loadingStats}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
              <span>{en ? 'Refresh' : 'Segarkan'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{en ? 'Total Views' : 'Total Tampilan'}</span>
                <BarChart3 className="w-4 h-4" />
              </div>
              <p className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
                {stats?.totalViews ?? 0}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{en ? 'Human Visitors' : 'Pengunjung Manusia'}</span>
                <Users className="w-4 h-4 ml-accent-text" />
              </div>
              <p className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
                {stats?.humanViews ?? 0}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>{en ? 'Crawler / Bot Visits' : 'Kunjungan Crawler / Bot'}</span>
                <Bot className="w-4 h-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
                {stats?.botViews ?? 0}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white mb-4">
                {en ? 'Bot & Search Engine Crawler Detection' : 'Deteksi Bot & Search Engine Crawler'}
              </h3>
              {!stats || stats.crawlers.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {en
                    ? 'No crawler visits recorded yet. Once Googlebot/Bingbot accesses your D1 Worker, entries will appear here.'
                    : 'Belum ada kunjungan crawler yang tercatat. Saat Googlebot/Bingbot mengakses Worker D1 Anda, daftar akan muncul di sini.'}
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 text-left">Crawler</th>
                      <th className="py-2 text-right">{en ? 'Hits' : 'Hit'}</th>
                      <th className="py-2 text-right">{en ? 'Last Seen' : 'Terakhir'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {stats.crawlers.map((c) => (
                      <tr key={c.botName}>
                        <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                          {c.botName}
                        </td>
                        <td className="py-2.5 text-right">{c.count}</td>
                        <td className="py-2.5 text-right text-slate-500">
                          {new Date(c.lastSeen).toLocaleDateString(en ? 'en-US' : 'id-ID')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-5">
              <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white mb-4">
                {en ? 'Most Read Notes' : 'Catatan Paling Banyak Dibaca'}
              </h3>
              {!stats || stats.topNotes.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {en
                    ? 'No reading logs yet. Open any note to start recording view statistics.'
                    : 'Belum ada log pembacaan catatan. Buka salah satu catatan untuk mulai merekam statistik.'}
                </p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 text-left">{en ? 'Note' : 'Catatan'}</th>
                      <th className="py-2 text-right">{en ? 'Human' : 'Manusia'}</th>
                      <th className="py-2 text-right">Bot</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 tabular-nums">
                    {stats.topNotes.map((item) => (
                      <tr key={item.slug}>
                        <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100 truncate max-w-[200px]">
                          {item.title}
                        </td>
                        <td className="py-2.5 text-right">{item.humanViews}</td>
                        <td className="py-2.5 text-right">{item.botViews}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 3B: COMMENTS MODERATION & SEO VALUE GATE */}
      {tab === 'comments' && (
        <CommentsAdminTab
          config={config}
          cfgDraft={cfgDraft}
          session={session}
          notes={notes}
          storage={storage}
          en={en}
          onUpdateCommentsDraft={handleUpdateCommentsDraft}
          onOpenNotePublic={onOpenNotePublic}
        />
      )}

      {/* TAB 4: SETTINGS, PALETTE PICKER & CONFIG EXPORT */}
      {tab === 'settings' && (
        <div className="space-y-6">
          {/* Mode Pemula vs Advanced Mode Switcher */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/80 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 ml-accent-text shrink-0" />
                <h2 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  {settingsExperienceMode === 'newbie'
                    ? en
                      ? 'Beginner Mode (Simple Setup)'
                      : 'Mode Pemula (Tampilan Simpel)'
                    : en
                    ? 'Advanced Mode (Full Technical & AdSense Settings)'
                    : 'Advanced Mode (Pengaturan Lengkap & AdSense)'}
                </h2>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {settingsExperienceMode === 'newbie'
                  ? en
                    ? 'Only shows easy essentials for your personal blog (theme colors, blog name, writer profile, and password). Technical & AdSense settings run automatically.'
                    : 'Hanya menampilkan hal penting untuk blog pribadi (warna tema, nama blog, profil penulis, dan kata sandi). Pengaturan teknis & AdSense sudah diatur otomatis.'
                  : en
                  ? 'Displays all technical controls including storage backend, SEO metadata options, CSS logo variants, config.js export, and AdSense & Legal compliance.'
                  : 'Menampilkan seluruh pengaturan teknis termasuk koneksi GitHub/Cloudflare, detail SEO, variasi gaya logo CSS, ekspor config.js, serta AdSense & Legal.'}
              </p>
            </div>

            <div className="inline-flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0 self-start sm:self-center">
              <button
                type="button"
                onClick={() => handleSetExperienceMode('newbie')}
                aria-pressed={settingsExperienceMode === 'newbie'}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                  settingsExperienceMode === 'newbie'
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-300 dark:ring-emerald-400/80'
                    : 'bg-emerald-700/80 hover:bg-emerald-600 text-white/90 opacity-75 hover:opacity-100'
                }`}
              >
                {en ? 'Beginner Mode' : 'Mode Pemula'}
              </button>
              <button
                type="button"
                onClick={() => handleSetExperienceMode('advanced')}
                aria-pressed={settingsExperienceMode === 'advanced'}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap border ${
                  settingsExperienceMode === 'advanced'
                    ? 'bg-[#102a4c] hover:bg-[#153663] text-white shadow-sm ring-2 ring-blue-400/80 border-blue-400/40'
                    : 'bg-[#102a4c]/80 hover:bg-[#102a4c] text-white/90 opacity-75 hover:opacity-100 border-[#1d4273]/60'
                }`}
              >
                Advanced Mode
              </button>
            </div>
          </div>

          {configSyncState !== 'idle' && (
            <div
              role="status"
              aria-live="polite"
              className={`rounded-xl border px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 ${
                configSyncState === 'synced'
                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/90 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  : configSyncState === 'error'
                  ? 'border-red-200 dark:border-red-800/60 bg-red-50/90 dark:bg-red-950/30 text-red-800 dark:text-red-200'
                  : configSyncState === 'local-only'
                  ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                  : 'border-sky-200 dark:border-sky-800/60 bg-sky-50/90 dark:bg-sky-950/30 text-sky-800 dark:text-sky-200'
              }`}
            >
              <div className="flex items-center gap-2 font-medium">
                {configSyncState === 'synced' ? (
                  <Check className="w-3.5 h-3.5 shrink-0" />
                ) : configSyncState === 'syncing' || configSyncState === 'pending' ? (
                  <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
                ) : (
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{configSyncDetail}</span>
              </div>
              <span className="text-[11px] opacity-80">
                {config.storageMode === 'd1'
                  ? 'Backend: Cloudflare D1'
                  : config.storageMode === 'github'
                  ? 'Backend: GitHub Repo'
                  : en
                  ? 'Backend: Local'
                  : 'Backend: Lokal'}
              </span>
            </div>
          )}

          {settingsExperienceMode === 'newbie' ? (
            <form onSubmit={handleSaveSettings} className="space-y-5">
              {/* Navigasi Shortcut per Bagian (Tab Tunggal Mode Pemula) */}
              {(() => {
                const newbieTabs: Array<{
                  id: 'colors' | 'identity' | 'logo' | 'hero' | 'security';
                  label: string;
                  icon: typeof Palette;
                  activeClass: string;
                  idleClass: string;
                  iconClass: string;
                }> = [
                  {
                    id: 'colors',
                    label: en ? 'Colors & Mood' : 'Warna & Suasana',
                    icon: Palette,
                    activeClass:
                      'border-rose-400 dark:border-rose-500 bg-rose-100/95 dark:bg-rose-950/75 text-rose-950 dark:text-rose-50 ring-2 ring-rose-400/40 shadow-sm font-bold',
                    idleClass:
                      'border-rose-200/80 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-900/85 dark:text-rose-200/85 hover:bg-rose-100/70 dark:hover:bg-rose-900/45 font-medium',
                    iconClass: 'text-rose-600 dark:text-rose-400',
                  },
                  {
                    id: 'identity',
                    label: en ? 'Identity & Profile' : 'Identitas & Profil Blog',
                    icon: Sparkles,
                    activeClass:
                      'border-sky-400 dark:border-sky-500 bg-sky-100/95 dark:bg-sky-950/75 text-sky-950 dark:text-sky-50 ring-2 ring-sky-400/40 shadow-sm font-bold',
                    idleClass:
                      'border-sky-200/80 dark:border-sky-800/60 bg-sky-50/70 dark:bg-sky-950/30 text-sky-900/85 dark:text-sky-200/85 hover:bg-sky-100/70 dark:hover:bg-sky-900/45 font-medium',
                    iconClass: 'text-sky-600 dark:text-sky-400',
                  },
                  {
                    id: 'logo',
                    label: en ? 'Logo & Header Font' : 'Logo & Tipografi Header',
                    icon: Type,
                    activeClass:
                      'border-violet-400 dark:border-violet-500 bg-violet-100/95 dark:bg-violet-950/75 text-violet-950 dark:text-violet-50 ring-2 ring-violet-400/40 shadow-sm font-bold',
                    idleClass:
                      'border-violet-200/80 dark:border-violet-800/60 bg-violet-50/70 dark:bg-violet-950/30 text-violet-900/85 dark:text-violet-200/85 hover:bg-violet-100/70 dark:hover:bg-violet-900/45 font-medium',
                    iconClass: 'text-violet-600 dark:text-violet-400',
                  },
                  {
                    id: 'hero',
                    label: en ? 'Hero & Preview' : 'Kalimat Hero & Pratinjau',
                    icon: LayoutTemplate,
                    activeClass:
                      'border-amber-400 dark:border-amber-500 bg-amber-100/95 dark:bg-amber-950/75 text-amber-950 dark:text-amber-50 ring-2 ring-amber-400/40 shadow-sm font-bold',
                    idleClass:
                      'border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900/85 dark:text-amber-200/85 hover:bg-amber-100/70 dark:hover:bg-amber-900/45 font-medium',
                    iconClass: 'text-amber-600 dark:text-amber-400',
                  },
                  {
                    id: 'security',
                    label: en ? 'Password & Save' : 'Kata Sandi & Simpan',
                    icon: Lock,
                    activeClass:
                      'border-emerald-400 dark:border-emerald-500 bg-emerald-100/95 dark:bg-emerald-950/75 text-emerald-950 dark:text-emerald-50 ring-2 ring-emerald-400/40 shadow-sm font-bold',
                    idleClass:
                      'border-emerald-200/80 dark:border-emerald-800/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900/85 dark:text-emerald-200/85 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/45 font-medium',
                    iconClass: 'text-emerald-600 dark:text-emerald-400',
                  },
                ];
                const currentIdx = newbieTabs.findIndex((t) => t.id === activeNewbieSection);
                const prevTab = currentIdx > 0 ? newbieTabs[currentIdx - 1] : null;
                const nextTab =
                  currentIdx >= 0 && currentIdx < newbieTabs.length - 1
                    ? newbieTabs[currentIdx + 1]
                    : null;

                return (
                  <>
                    <nav
                      aria-label={en ? 'Beginner configuration sections' : 'Navigasi bagian pengaturan'}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-3 sm:p-3.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {newbieTabs.map((item) => {
                          const Icon = item.icon;
                          const isActive = activeNewbieSection === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => setActiveNewbieSection(item.id)}
                              aria-pressed={isActive}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs rounded-lg border transition-all whitespace-nowrap ${
                                isActive ? item.activeClass : item.idleClass
                              }`}
                            >
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconClass}`} />
                              <span>{item.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </nav>

                    {/* BAGIAN 1: WARNA & SUASANA — Rose Surface */}
                    {activeNewbieSection === 'colors' && (
                      <section className="rounded-xl border border-rose-200/90 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/25 p-5 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-rose-200/70 dark:border-rose-800/40">
                          <div className="flex items-center gap-2">
                            <Palette className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                              {en ? '1. Choose Colors' : '1. Pilih Warna'}
                            </h3>
                          </div>

                          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSelectPalette(cfgDraft.site.palette, 'light')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                !isDark
                                  ? 'bg-slate-900 text-white shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <Sun className="w-3.5 h-3.5" />
                              <span>{en ? 'Light Mode' : 'Latar Terang'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectPalette(cfgDraft.site.palette, 'dark')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                isDark
                                  ? 'bg-slate-900 text-white shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <Moon className="w-3.5 h-3.5" />
                              <span>{en ? 'Dark Mode' : 'Latar Gelap'}</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {THEME_PALETTES.map((palette) => {
                            const isSelected = cfgDraft.site.palette === palette.id;
                            return (
                              <button
                                key={palette.id}
                                type="button"
                                onClick={() => handleSelectPalette(palette.id)}
                                aria-label={en ? palette.nameEn : palette.name}
                                title={en ? palette.nameEn : palette.name}
                                aria-pressed={isSelected}
                                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full border transition-all ${
                                  isSelected
                                    ? 'ml-accent-border ring-2 ring-[var(--ml-accent)] bg-white dark:bg-slate-900 shadow-sm'
                                    : 'border-rose-200/80 dark:border-slate-700 bg-white/85 dark:bg-slate-900/75 hover:border-rose-300 dark:hover:border-slate-600'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  {palette.colors.map((hex, idx) => (
                                    <span
                                      key={`${palette.id}-${hex}-${idx}`}
                                      className="w-5 h-5 rounded-full border border-slate-300/80 dark:border-slate-600/80 shrink-0"
                                      style={{ backgroundColor: hex }}
                                    />
                                  ))}
                                </span>
                                {isSelected && (
                                  <span className="ml-1 inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-900 text-white dark:bg-white dark:text-slate-900 shrink-0">
                                    <Check className="w-3 h-3" strokeWidth={3} />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    )}

                    {/* KOTAK A: NAMA BLOG, BAHASA & PROFILMU — Sky Surface */}
                    {activeNewbieSection === 'identity' && (
                      <section className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/25 p-5 sm:p-6 space-y-5">
                        <div className="pb-4 border-b border-sky-200/70 dark:border-sky-800/40">
                          <div className="flex items-center gap-2 mb-1">
                            <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0" />
                            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                              {en ? '2. Blog Name, Language & Profile' : '2. Nama Blog, Bahasa & Profilmu'}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {en
                              ? 'Customize what visitors see at the top and bottom of your personal blog.'
                              : 'Isi nama blog dan profil penulis. Pengaturan halaman dan SEO sudah bekerja otomatis di belakang layar.'}
                          </p>
                        </div>

                        <div className="space-y-1.5">
                          <span className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
                            {en ? 'Blog Language' : 'Bahasa Menu Blog'}
                          </span>
                          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-sky-200/80 dark:border-slate-700">
                            <button
                              type="button"
                              onClick={() => handleChangeLanguage('id-ID')}
                              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                cfgDraft.site.language !== 'en-US'
                                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {en ? 'Indonesian' : 'Bahasa Indonesia'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleChangeLanguage('en-US')}
                              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                                cfgDraft.site.language === 'en-US'
                                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              English
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="newbie-logo-text" className="block text-xs font-semibold mb-1">
                              {en ? 'Blog Name (Top Menu Logo)' : 'Nama Blog (Logo di Menu Atas)'}
                            </label>
                            <input
                              id="newbie-logo-text"
                              type="text"
                              value={cfgDraft.site.logoText}
                              onChange={(e) =>
                                handleLiveSiteAppearance({
                                  logoText: e.target.value,
                                  title: e.target.value.trim() || 'Mind Log',
                                })
                              }
                              placeholder={en ? 'My Personal Blog' : 'Misal: Catatan Nadya'}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div>
                            <label htmlFor="newbie-hero-title" className="block text-xs font-semibold mb-1">
                              {en ? 'Welcome Headline (Frontpage)' : 'Judul Besar di Halaman Depan'}
                            </label>
                            <input
                              id="newbie-hero-title"
                              type="text"
                              value={cfgDraft.site.heroTitle}
                              onChange={(e) => handleLiveSiteAppearance({ heroTitle: e.target.value })}
                              placeholder={en ? 'Stories, Notes & Daily Thoughts' : 'Misal: Cerita, Catatan & Hobi'}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label htmlFor="newbie-desc" className="block text-xs font-semibold mb-1">
                              {en ? 'Short Bio / About Your Blog' : 'Tentang Singkat Blog'}
                            </label>
                            <input
                              id="newbie-desc"
                              type="text"
                              value={cfgDraft.site.description}
                              onChange={(e) => handleLiveSiteAppearance({ description: e.target.value })}
                              placeholder={
                                en
                                  ? 'A quiet space for my writing, hobbies, and study notes.'
                                  : 'Misal: Ruang menulis cerita harian, hobi, dan catatan belajar.'
                              }
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div>
                            <label htmlFor="newbie-author" className="block text-xs font-semibold mb-1">
                              {en ? 'Your Writer Name' : 'Nama Penulis'}
                            </label>
                            <input
                              id="newbie-author"
                              type="text"
                              value={cfgDraft.site.author}
                              onChange={(e) => handleLiveSiteAppearance({ author: e.target.value })}
                              placeholder={en ? 'Your name' : 'Namamu'}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div>
                            <label htmlFor="newbie-footer" className="block text-xs font-semibold mb-1">
                              {en ? 'Footer Name (Bottom of Page)' : 'Nama di Bagian Bawah Halaman (Footer)'}
                            </label>
                            <input
                              id="newbie-footer"
                              type="text"
                              value={cfgDraft.site.footerCopyright}
                              onChange={(e) =>
                                handleLiveSiteAppearance({ footerCopyright: e.target.value })
                              }
                              placeholder={en ? 'My Personal Blog' : 'Misal: Blog Nadya'}
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      </section>
                    )}

                    {/* KOTAK B: GAYA LOGO HEADER, TIPOGRAFI FONT & LAYOUT SLOGAN — Violet Surface */}
                    {activeNewbieSection === 'logo' && (
                      <section className="rounded-xl border border-violet-200/90 dark:border-violet-800/60 bg-violet-50/80 dark:bg-violet-950/25 p-5 sm:p-6">
                        <LogoCustomizer
                          site={cfgDraft.site}
                          isDark={isDark}
                          compact
                          standalone
                          onUpdateLogo={(patch, immediateRemote) =>
                            handleLiveSiteAppearance(patch, { immediateRemote })
                          }
                        />
                      </section>
                    )}

                    {/* KOTAK C: GAYA KALIMAT HERO UTAMA & PRATINJAU LANGSUNG — Amber Surface */}
                    {activeNewbieSection === 'hero' && (
                      <section className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/85 dark:bg-amber-950/25 p-5 sm:p-6 space-y-5">
                        <HeroCustomizer
                          site={cfgDraft.site}
                          backendLabel={storage.getActiveBackendLabel()}
                          isDark={isDark}
                          storage={storage}
                          compact
                          standalone
                          onUpdateHero={(patch, immediateRemote) =>
                            handleLiveSiteAppearance(patch, { immediateRemote })
                          }
                        />

                        <div className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-white/85 dark:bg-slate-900/75 p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              <div>
                                <h4 className="text-xs font-display font-bold text-slate-900 dark:text-white">
                                  {en
                                    ? 'Frontpage 1080×1080 Social Cover & WhatsApp Preview'
                                    : 'Cover Frontpage 1080×1080 & Hook WhatsApp Otomatis'}
                                </h4>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                  {en
                                    ? 'Auto-updated & replaces older frontpage covers whenever Hero theme or articles change.'
                                    : 'Otomatis diperbarui & menghapus cover lama tiap kali tema Hero atau daftar artikel berubah.'}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={refreshingFrontpageCover}
                              onClick={() => void syncFrontpageNow(notes, true)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${refreshingFrontpageCover ? 'animate-spin' : ''}`}
                              />
                              <span>
                                {refreshingFrontpageCover
                                  ? en
                                    ? 'Updating 1080×1080...'
                                    : 'Membuat 1080×1080...'
                                  : en
                                  ? 'Regenerate Cover'
                                  : 'Buat Ulang Cover'}
                              </span>
                            </button>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-3.5 items-start">
                            {frontpageOgPreviewUrl ? (
                              <img
                                src={frontpageOgPreviewUrl}
                                alt={frontpageSocialPreview.ogTitle}
                                className="w-24 h-24 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                              />
                            ) : (
                              <div className="w-24 h-24 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] text-slate-500 text-center px-2 shrink-0">
                                1080×1080
                              </div>
                            )}
                            <div className="min-w-0 flex-1 space-y-1.5 text-xs">
                              <p className="font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                                {cfgDraft.site.frontpageOgTitle || frontpageSocialPreview.ogTitle}
                              </p>
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                                {cfgDraft.site.frontpageSeoDescription ||
                                  frontpageSocialPreview.metaDescription}
                              </p>
                              <p className="text-[11px] italic text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1.5 rounded-md border border-emerald-200/70 dark:border-emerald-800/50">
                                “{cfgDraft.site.frontpageSocialHook ||
                                  frontpageSocialPreview.socialHook}”
                              </p>
                            </div>
                          </div>
                        </div>
                      </section>
                    )}

                    {/* BAGIAN 5: KATA SANDI & SIMPAN — Emerald Surface */}
                    {activeNewbieSection === 'security' && (
                      <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/25 p-5 sm:p-6 space-y-4">
                        <div className="pb-3 border-b border-emerald-200/70 dark:border-emerald-800/40">
                          <div className="flex items-center gap-2 mb-1">
                            <Lock className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                              {en ? '5. Password & Save Changes' : '5. Kata Sandi & Simpan'}
                            </h3>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400">
                            {en
                              ? 'Leave the password blank if you do not want to change your login password.'
                              : 'Biarkan kotak kata sandi kosong jika tidak ingin mengganti kata sandi masuk.'}
                          </p>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                          <div className="flex-1 max-w-md">
                            <label htmlFor="newbie-pass" className="block text-xs font-semibold mb-1">
                              {en
                                ? 'New Login Password (Optional, min. 8 characters)'
                                : 'Ganti Kata Sandi Masuk (Opsional, minimal 8 karakter)'}
                            </label>
                            <input
                              id="newbie-pass"
                              type="password"
                              value={newAdminPass}
                              onChange={(e) => setNewAdminPass(e.target.value)}
                              placeholder={
                                en
                                  ? 'Leave empty to keep current password...'
                                  : 'Kosongkan jika tidak ingin mengganti...'
                              }
                              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <button
                            type="submit"
                            className="px-5 py-2.5 text-sm font-semibold rounded-lg ml-cta-btn transition-opacity min-h-[44px] shrink-0"
                          >
                            {en ? 'Save Blog Settings' : 'Simpan Pengaturan Blog'}
                          </button>
                        </div>
                      </section>
                    )}

                    {/* Navigasi Antar Bagian + Tombol Simpan Cepat */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2">
                        {prevTab && (
                          <button
                            type="button"
                            onClick={() => setActiveNewbieSection(prevTab.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                            <span>{prevTab.label}</span>
                          </button>
                        )}
                        {nextTab && (
                          <button
                            type="button"
                            onClick={() => setActiveNewbieSection(nextTab.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <span>{nextTab.label}</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {activeNewbieSection !== 'security' && (
                        <button
                          type="submit"
                          className="px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity min-h-[38px]"
                        >
                          {en ? 'Save Blog Settings' : 'Simpan Pengaturan Blog'}
                        </button>
                      )}
                    </div>
                  </>
                );
              })()}

              {/* Ajakan Halus ke Advanced Mode di Bawah */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-5 py-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {en
                    ? 'Already familiar with technical options like GitHub, Cloudflare Worker, AdSense & Legal, or config.js export?'
                    : 'Sudah paham dan ingin mengatur koneksi GitHub, Cloudflare, AdSense & Legal, atau salin config.js?'}
                </p>
                <button
                  type="button"
                  onClick={() => handleSetExperienceMode('advanced')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{en ? 'Switch to Advanced Mode' : 'Buka Advanced Mode'}</span>
                </button>
              </div>
            </form>
          ) : (
            (() => {
              const currentAdvIdx = advancedShortcuts.findIndex(
                (item) => item.id === activeAdvancedSection
              );
              const prevAdv = currentAdvIdx > 0 ? advancedShortcuts[currentAdvIdx - 1] : null;
              const nextAdv =
                currentAdvIdx >= 0 && currentAdvIdx < advancedShortcuts.length - 1
                  ? advancedShortcuts[currentAdvIdx + 1]
                  : null;

              return (
                <div className="space-y-5">
                  {/* Navigasi Shortcut Sub-Menu Advanced Mode (Tampil Per Bagian) */}
                  <nav
                    aria-label={
                      en ? 'Advanced configuration sections' : 'Menu shortcut sub-menu Advanced Mode'
                    }
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-3.5 sm:p-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Settings className="w-3.5 h-3.5 ml-accent-text shrink-0" />
                        <span className="text-xs font-display font-bold text-slate-800 dark:text-slate-100">
                          {en
                            ? 'Sub-Menu Navigation (11 Sections):'
                            : 'Navigasi Sub-Menu Pengaturan (11 Bagian):'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setMobileAdvMenuOpen((prev) => !prev)}
                          aria-expanded={mobileAdvMenuOpen}
                          className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 min-h-[36px]"
                        >
                          <span>
                            {mobileAdvMenuOpen
                              ? en
                                ? 'Hide List'
                                : 'Tutup Daftar'
                              : en
                              ? 'All 11 Menus'
                              : 'Semua Menu (11)'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={savingConfig}
                          onClick={() => void handleSaveSettings()}
                          className="px-3.5 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity disabled:opacity-60 min-h-[36px]"
                        >
                          {savingConfig
                            ? en
                              ? 'Saving...'
                              : 'Menyimpan...'
                            : en
                            ? 'Save Config'
                            : 'Simpan Pengaturan'}
                        </button>
                      </div>
                    </div>

                    {/* Mobile Compact Quick Jump (< 640px) */}
                    <div className="sm:hidden flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!prevAdv}
                        onClick={() => prevAdv && setActiveAdvancedSection(prevAdv.id)}
                        aria-label={en ? 'Previous section' : 'Menu sebelumnya'}
                        className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 shrink-0"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>

                      <select
                        aria-label={
                          en ? 'Select Advanced configuration menu' : 'Pilih menu konfigurasi Advanced'
                        }
                        value={activeAdvancedSection}
                        onChange={(e) =>
                          setActiveAdvancedSection(e.target.value as AdvancedSectionId)
                        }
                        className="flex-1 min-w-0 min-h-[44px] px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                      >
                        {advancedShortcuts.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={!nextAdv}
                        onClick={() => nextAdv && setActiveAdvancedSection(nextAdv.id)}
                        aria-label={en ? 'Next section' : 'Menu berikutnya'}
                        className="inline-flex items-center justify-center w-11 h-11 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 disabled:opacity-40 shrink-0"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Responsive Grid (selalu tampil di >= sm; dapat dibuka di mobile lewat tombol Semua Menu) */}
                    <div
                      className={`${
                        mobileAdvMenuOpen ? 'grid' : 'hidden sm:grid'
                      } grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2`}
                    >
                      {advancedShortcuts.map((item) => {
                        const Icon = item.icon;
                        const isCurrent = activeAdvancedSection === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setActiveAdvancedSection(item.id);
                              setMobileAdvMenuOpen(false);
                            }}
                            aria-pressed={isCurrent}
                            className={`inline-flex items-center gap-2 px-3 py-2 min-h-[44px] sm:min-h-[40px] text-xs rounded-lg border transition-all text-left leading-snug ${
                              isCurrent ? item.activeClass : item.idleClass
                            }`}
                          >
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${item.iconClass}`} />
                            <span className="min-w-0 flex-1 break-words">{item.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </nav>

                  {/* 1. LAYOUT ARTIKEL (TATA LETAK DAFTAR ISI / TOC) */}
                  {activeAdvancedSection === 'article-layout' && (
                    <div className="space-y-5">
                      <section className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/20 p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-3.5 border-b border-amber-300/80 dark:border-amber-700/50">
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-600 text-white dark:bg-amber-400 dark:text-slate-950 shadow-xs shrink-0">
                                <LayoutList className="w-4 h-4" />
                              </span>
                              <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-amber-950 dark:text-amber-50 leading-snug">
                                {en
                                  ? '1. Article Layout — Table of Contents (Desktop & Mobile)'
                                  : '1. Layout Artikel — Tata Letak Daftar Isi (Isi Artikel / TOC)'}
                              </h3>
                            </div>
                            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                              {en
                                ? 'Choose whether the Hero-styled Table of Contents appears as a sticky vertical sidebar alongside wide desktop articles (auto-compact on phones) or as a horizontal multi-column grid.'
                                : 'Pilih apakah Daftar Isi (gaya Hero mini) memanjang vertikal sticky di samping artikel pada layar lebar (otomatis ringkas di atas pada layar HP) atau mendatar multi-kolom selebar halaman.'}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            site.articleTocLayout = &quot;{cfgDraft.site.articleTocLayout || 'sidebar-right'}&quot;
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {(
                            [
                              {
                                id: 'sidebar-right' as ArticleTocLayoutMode,
                                title: en
                                  ? 'Right Sticky Vertical Sidebar (Recommended)'
                                  : 'Sidebar Vertikal Kanan Sticky (Rekomendasi AdSense)',
                                badge: en ? 'Max AdSense CTR' : 'Potensi Klik Maksimal',
                                desc: en
                                  ? 'Wide screens show a sticky vertical TOC beside the article body so topArticle ad directly touches Paragraph 1. Phones automatically render compactly above the body.'
                                  : 'Di layar lebar (>=1024px) TOC memanjang vertikal sticky di kanan isi artikel agar slot iklan Awal & Tengah Artikel tetap optimal. Di layar HP otomatis tampil ringkas di atas.',
                              },
                              {
                                id: 'sidebar-left' as ArticleTocLayoutMode,
                                title: en
                                  ? 'Left Sticky Vertical Sidebar'
                                  : 'Sidebar Vertikal Kiri Sticky',
                                badge: en ? 'Docs / Reader Style' : 'Gaya Dokumentasi',
                                desc: en
                                  ? 'Wide screens place the sticky vertical TOC on the left side beside the main reading column. Phones automatically stack compactly above the body.'
                                  : 'Di layar lebar (>=1024px) TOC memanjang vertikal sticky di kiri sebelum kolom baca utama. Di layar HP otomatis tampil ringkas di atas artikel.',
                              },
                              {
                                id: 'horizontal' as ArticleTocLayoutMode,
                                title: en
                                  ? 'Horizontal Full-Width Grid'
                                  : 'Mendatar Full-Width (Multi-Kolom)',
                                badge: en ? 'Single Column' : '1 Kolom Penuh',
                                desc: en
                                  ? 'Full-width 2–3 column horizontal index above the topArticle ad and opening paragraph. Keeps articles single-column while avoiding tall vertical push-down.'
                                  : 'Daftar isi membentang penuh selebar artikel dalam kisi 2–3 kolom mendatar di atas iklan pembuka & paragraf pertama agar halaman tetap ringkas.',
                              },
                            ] as const
                          ).map((opt) => {
                            const activeLayout = cfgDraft.site.articleTocLayout || 'sidebar-right';
                            const isSelected = activeLayout === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() =>
                                  handleLiveSiteAppearance(
                                    { articleTocLayout: opt.id },
                                    { immediateRemote: true }
                                  )
                                }
                                aria-pressed={isSelected}
                                className={`p-3.5 rounded-xl border text-left transition-all flex flex-col gap-2.5 ${
                                  isSelected
                                    ? 'ml-accent-border bg-white dark:bg-slate-900 ring-2 ring-[var(--ml-accent)] shadow-xs'
                                    : 'border-amber-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-amber-300 dark:hover:border-slate-700'
                                }`}
                              >
                                {/* Mini wireframe diagram */}
                                <div
                                  className="w-full h-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1.5 flex gap-1.5"
                                  aria-hidden="true"
                                >
                                  {opt.id === 'horizontal' ? (
                                    <div className="w-full flex flex-col gap-1">
                                      <div className="h-4 rounded-sm bg-amber-500/25 border border-amber-500/50 grid grid-cols-3 gap-1 p-0.5">
                                        <span className="rounded-[2px] bg-amber-600/50" />
                                        <span className="rounded-[2px] bg-amber-600/50" />
                                        <span className="rounded-[2px] bg-amber-600/50" />
                                      </div>
                                      <div className="flex-1 rounded-sm bg-slate-300/60 dark:bg-slate-700/60" />
                                    </div>
                                  ) : opt.id === 'sidebar-left' ? (
                                    <>
                                      <div className="w-1/3 h-full rounded-sm bg-amber-500/25 border border-amber-500/50" />
                                      <div className="w-2/3 h-full rounded-sm bg-slate-300/60 dark:bg-slate-700/60" />
                                    </>
                                  ) : (
                                    <>
                                      <div className="w-2/3 h-full rounded-sm bg-slate-300/60 dark:bg-slate-700/60" />
                                      <div className="w-1/3 h-full rounded-sm bg-amber-500/25 border border-amber-500/50" />
                                    </>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span className="text-xs font-display font-bold text-slate-900 dark:text-white leading-snug">
                                    {opt.title}
                                  </span>
                                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300">
                                    {opt.badge}
                                  </span>
                                </div>

                                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                                  {opt.desc}
                                </p>
                              </button>
                            );
                          })}
                        </div>
                      </section>
                    </div>
                  )}

                  {/* 2. WARNA TEMA (PILIHAN PALET WARNA ADAPTIF) */}
                  {activeAdvancedSection === 'palette' && (
                    <div className="space-y-5">
                      {/* Header & Global Base Toggle — Rose Surface */}
                      <section className="rounded-xl border border-rose-200/90 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/25 p-5 sm:p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-rose-600 text-white dark:bg-rose-400 dark:text-slate-950 shadow-xs shrink-0">
                                <Palette className="w-4 h-4" />
                              </span>
                              <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-rose-950 dark:text-rose-50 leading-snug">
                                {en
                                  ? `2. Theme Colors — Adaptive Palettes (${THEME_PALETTES.length} Themes)`
                                  : `2. Warna Tema — Palet Adaptif (${THEME_PALETTES.length} Tema)`}
                              </h3>
                            </div>
                            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                              {en ? (
                                <>
                                  Choose a color theme and set each palette directly to{' '}
                                  <strong>Light BG</strong> or <strong>Dark BG</strong>.
                                </>
                              ) : (
                                <>
                                  Pilih tema warna dan tentukan langsung di tiap palet apakah
                                  menggunakan <strong>BG Putih (Terang)</strong> atau{' '}
                                  <strong>BG Gelap (Dark)</strong>.
                                </>
                              )}
                            </p>
                          </div>

                          <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-white/90 dark:bg-slate-900 border border-rose-200 dark:border-rose-800/60 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleSelectPalette(cfgDraft.site.palette, 'light')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                !isDark
                                  ? 'bg-slate-900 text-white shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <Sun className="w-3.5 h-3.5" />
                              <span>{en ? 'Light Base' : 'Dasar Putih'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSelectPalette(cfgDraft.site.palette, 'dark')}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                                isDark
                                  ? 'bg-slate-900 text-white shadow-sm'
                                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                              }`}
                            >
                              <Moon className="w-3.5 h-3.5" />
                              <span>{en ? 'Dark Base' : 'Dasar Gelap'}</span>
                            </button>
                          </div>
                        </div>
                      </section>

                      {(
                        [
                          {
                            category: 'standard' as const,
                            heading: en ? 'Standard Character Palettes' : 'Palet Karakter Umum',
                            cardSurface:
                              'border-sky-200/90 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/25',
                            headerBorder: 'border-sky-200/70 dark:border-sky-800/40',
                            idleItemBorder:
                              'border-sky-200/70 dark:border-slate-800 bg-white/90 dark:bg-slate-900/75 hover:border-sky-300 dark:hover:border-slate-700',
                          },
                          {
                            category: 'iron-maiden' as const,
                            heading: en
                              ? 'Iron Maiden Album Editions'
                              : 'Edisi Sampul Album Iron Maiden',
                            cardSurface:
                              'border-amber-200/90 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/25',
                            headerBorder: 'border-amber-200/70 dark:border-amber-800/40',
                            idleItemBorder:
                              'border-amber-200/70 dark:border-slate-800 bg-white/90 dark:bg-slate-900/75 hover:border-amber-300 dark:hover:border-slate-700',
                          },
                          {
                            category: 'guns-n-roses' as const,
                            heading: en
                              ? "Guns N' Roses Album Editions"
                              : "Edisi Sampul Album Guns N' Roses",
                            cardSurface:
                              'border-rose-200/90 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/25',
                            headerBorder: 'border-rose-200/70 dark:border-rose-800/40',
                            idleItemBorder:
                              'border-rose-200/70 dark:border-slate-800 bg-white/90 dark:bg-slate-900/75 hover:border-rose-300 dark:hover:border-slate-700',
                          },
                        ]
                      ).map((group) => (
                        <section
                          key={group.category}
                          className={`rounded-xl border p-3.5 sm:p-5 lg:p-6 space-y-3 lg:space-y-4 ${group.cardSurface}`}
                        >
                          <h4
                            className={`text-sm font-display font-bold text-slate-900 dark:text-white border-b pb-2.5 lg:pb-3 ${group.headerBorder}`}
                          >
                            {group.heading}
                          </h4>
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-3 gap-2 sm:gap-2.5 lg:gap-3.5">
                            {THEME_PALETTES.filter((p) => p.category === group.category).map(
                              (palette) => {
                                const isSelected = cfgDraft.site.palette === palette.id;
                                const activeLightHere = isSelected && !isDark;
                                const activeDarkHere = isSelected && isDark;

                                return (
                                  <div
                                    key={palette.id}
                                    className={`p-2 sm:p-2.5 lg:p-3 rounded-xl border transition-all flex flex-col justify-between gap-1.5 lg:gap-2.5 ${
                                      isSelected
                                        ? 'ml-accent-border ring-2 ring-[var(--ml-accent)] bg-white dark:bg-slate-900 shadow-xs'
                                        : group.idleItemBorder
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      title={en ? palette.nameEn : palette.name}
                                      onClick={() => handleSelectPalette(palette.id)}
                                      aria-pressed={isSelected}
                                      className="text-left w-full flex flex-col lg:flex-row lg:flex-wrap lg:items-center lg:justify-between gap-1.5 lg:gap-x-2"
                                    >
                                      {/* Mobile & Tablet (<lg): visual color swatch bar ("gambar" palet) */}
                                      <div className="lg:hidden w-full h-6 rounded-lg overflow-hidden flex border border-slate-200/80 dark:border-slate-700/80">
                                        <span
                                          className="w-1/5 h-full shrink-0 border-r border-slate-200/60 dark:border-slate-700/60"
                                          style={{
                                            backgroundColor: isDark
                                              ? palette.darkCanvas
                                              : palette.lightCanvas,
                                          }}
                                        />
                                        {palette.colors.map((hex, idx) => (
                                          <span
                                            key={`${hex}-${idx}`}
                                            className="flex-1 h-full"
                                            style={{ backgroundColor: hex }}
                                          />
                                        ))}
                                      </div>

                                      <div className="flex items-start justify-between gap-1 w-full lg:w-auto">
                                        <p className="text-[11px] sm:text-xs lg:text-sm font-display font-bold text-slate-900 dark:text-white leading-tight lg:leading-snug line-clamp-2">
                                          {en ? palette.nameEn : palette.name}
                                        </p>
                                        {isSelected && (
                                          <Check className="lg:hidden w-3.5 h-3.5 ml-accent-text shrink-0 mt-0.5" />
                                        )}
                                      </div>

                                      {/* Desktop (lg+): original color dots */}
                                      <div className="hidden lg:flex items-center gap-1 flex-wrap shrink-0">
                                        {palette.colors.map((hex, idx) => (
                                          <span
                                            key={`${hex}-${idx}`}
                                            title={hex}
                                            className="w-4 h-4 rounded-full border border-slate-300/80 dark:border-slate-600/80 shrink-0"
                                            style={{ backgroundColor: hex }}
                                          />
                                        ))}
                                      </div>
                                    </button>

                                    <div className="hidden lg:grid grid-cols-2 gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleSelectPalette(palette.id, 'light')}
                                        className={`inline-flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                                          activeLightHere
                                            ? 'ml-accent-border bg-white text-slate-900 ring-1 ring-[var(--ml-accent)] shadow-xs'
                                            : 'border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                                        }`}
                                      >
                                        <span
                                          className="w-2.5 h-2.5 rounded-full border border-slate-300 shrink-0"
                                          style={{ backgroundColor: palette.lightCanvas }}
                                        />
                                        <Sun className="w-3 h-3 shrink-0" />
                                        <span>{en ? 'Light BG' : 'BG Putih'}</span>
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => handleSelectPalette(palette.id, 'dark')}
                                        className={`inline-flex items-center justify-center gap-1.5 px-2 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                                          activeDarkHere
                                            ? 'ml-accent-border bg-slate-900 text-white ring-1 ring-[var(--ml-accent)] shadow-xs'
                                            : 'border-slate-200 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                                        }`}
                                      >
                                        <span
                                          className="w-2.5 h-2.5 rounded-full border border-slate-500 shrink-0"
                                          style={{ backgroundColor: palette.darkCanvas }}
                                        />
                                        <Moon className="w-3 h-3 shrink-0" />
                                        <span>{en ? 'Dark BG' : 'BG Gelap'}</span>
                                      </button>
                                    </div>
                                  </div>
                                );
                              }
                            )}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}

                  {/* 3. BAHASA & CLOUD STORAGE */}
                  {activeAdvancedSection === 'language-storage' && (
                    <div className="space-y-5">
                      {/* Card 3A: Bahasa Website — Sky Blue Surface */}
                      <section className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/85 dark:bg-sky-950/25 p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-sky-200/70 dark:border-sky-800/40">
                          <div>
                            <div className="flex items-center gap-3 mb-1">
                              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-sky-600 text-white dark:bg-sky-400 dark:text-slate-950 shadow-xs shrink-0">
                                <Languages className="w-4 h-4" />
                              </span>
                              <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-sky-950 dark:text-sky-50 leading-snug">
                                {en ? '3A. Website Language' : '3A. Bahasa Antarmuka Website'}
                              </h3>
                            </div>
                            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                              {en
                                ? 'Select the active site language (Indonesian or English) for HTML metadata, navigation, and legal pages.'
                                : 'Pilih bahasa antarmuka situs (Indonesia atau Inggris) untuk tag HTML SEO, navigasi, dan halaman legal.'}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            site.language = &quot;{cfgDraft.site.language}&quot;
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleChangeLanguage('id-ID')}
                            className={`p-3.5 rounded-xl border text-left transition-colors ${
                              cfgDraft.site.language !== 'en-US'
                                ? 'ml-accent-border bg-white dark:bg-slate-900 ring-2 ring-[var(--ml-accent)]'
                                : 'border-sky-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-sky-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
                                {en ? 'Indonesian (Default)' : 'Bahasa Indonesia (Default)'}
                              </span>
                              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                id-ID · hreflang=&quot;id&quot;
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                              {en
                                ? 'Sets <html lang="id">, og:locale="id_ID", JSON-LD inLanguage="id-ID", Indonesian navigation, and Indonesian AdSense legal pages.'
                                : 'Mengatur <html lang="id">, hreflang="id", og:locale="id_ID", JSON-LD inLanguage="id-ID", navigasi, dan 5 halaman syarat AdSense berbahasa Indonesia.'}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleChangeLanguage('en-US')}
                            className={`p-3.5 rounded-xl border text-left transition-colors ${
                              cfgDraft.site.language === 'en-US'
                                ? 'ml-accent-border bg-white dark:bg-slate-900 ring-2 ring-[var(--ml-accent)]'
                                : 'border-sky-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-sky-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-display font-bold text-slate-900 dark:text-white">
                                English (Global)
                              </span>
                              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                                en-US · hreflang=&quot;en&quot;
                              </span>
                            </div>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                              {en
                                ? 'Sets <html lang="en">, og:locale="en_US", JSON-LD inLanguage="en-US", English navigation, and English AdSense compliance pages.'
                                : 'Mengatur <html lang="en">, hreflang="en", og:locale="en_US", JSON-LD inLanguage="en-US", navigasi Inggris, dan 5 halaman syarat AdSense berbahasa Inggris.'}
                            </p>
                          </button>
                        </div>
                      </section>

                      {/* Card 3B: Mode Penyimpanan & Cloud Storage — Emerald Surface */}
                      <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/25 p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-2 pb-4 border-b border-emerald-200/70 dark:border-emerald-800/40">
                          <div>
                            <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                              {en ? '3B. Cloud Storage Mode (Mode A vs Mode B)' : '3B. Mode Cloud Storage & Penyimpanan Data'}
                            </h4>
                            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                              {en
                                ? 'Choose whether notes and images are stored directly in a GitHub repository or Cloudflare D1 + Worker.'
                                : 'Pilih apakah catatan dan gambar disimpan langsung di repository GitHub atau Cloudflare D1 + Worker.'}
                            </p>
                          </div>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            storageMode = &quot;{cfgDraft.storageMode}&quot;
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              const saved = saveRuntimeConfigOverride({ storageMode: 'github' });
                              setCfgDraft(saved);
                              onConfigChanged(saved);
                              scheduleRemoteConfigSync(saved, true);
                            }}
                            className={`p-4 rounded-xl border text-left transition-colors ${
                              cfgDraft.storageMode === 'github'
                                ? 'ml-accent-border bg-white dark:bg-slate-900 ring-2 ring-[var(--ml-accent)]'
                                : 'border-emerald-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-emerald-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <p className="text-sm font-display font-bold text-slate-900 dark:text-white">
                              Mode A — GitHub Repo Only
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {en
                                ? 'Zero Database. Markdown & WebP stored directly in your GitHub repository.'
                                : 'Zero Database. Markdown & WebP disimpan langsung ke repository GitHub.'}
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const saved = saveRuntimeConfigOverride({ storageMode: 'd1' });
                              setCfgDraft(saved);
                              onConfigChanged(saved);
                              scheduleRemoteConfigSync(saved, true);
                            }}
                            className={`p-4 rounded-xl border text-left transition-colors ${
                              cfgDraft.storageMode === 'd1'
                                ? 'ml-accent-border bg-white dark:bg-slate-900 ring-2 ring-[var(--ml-accent)]'
                                : 'border-emerald-200/80 dark:border-slate-800 bg-white/85 dark:bg-slate-900/75 hover:border-emerald-300 dark:hover:border-slate-700'
                            }`}
                          >
                            <p className="text-sm font-display font-bold text-slate-900 dark:text-white">
                              Mode B — Cloudflare D1 + Worker
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                              {en
                                ? 'Managed SQLite database for notes, images, crawler stats, and live site_config (no GitHub config.js commits needed).'
                                : 'Database SQLite terkelola untuk catatan, gambar WebP, statistik bot, dan pengaturan situs live di tabel site_config (tanpa commit config.js ke GitHub).'}
                            </p>
                          </button>
                        </div>
                      </section>
                    </div>
                  )}

                  {/* 4. TEKS BRAND, LOGO, HEADER, FOOTER & PAGINASI */}
                  {activeAdvancedSection === 'brand-pagination' && (
                    <div className="space-y-5">
                      {/* Card 4A: Identitas Brand & Metadata Situs — Sky Blue Surface */}
                      <section className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/85 dark:bg-sky-950/25 p-5 sm:p-6 space-y-5">
                        <div className="pb-4 border-b border-sky-200/70 dark:border-sky-800/40">
                          <div className="flex items-center gap-3 mb-1">
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-teal-600 text-white dark:bg-teal-400 dark:text-slate-950 shadow-xs shrink-0">
                              <Sparkles className="w-4 h-4" />
                            </span>
                            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-sky-950 dark:text-sky-50 leading-snug">
                              {en
                                ? '4A. Brand Identity, Header Logo Text & Author'
                                : '4A. Identitas Brand, Teks Logo Header & Penulis'}
                            </h3>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                            {en
                              ? 'Configure the header navbar logo text, SEO site title in browser tabs, and default author name.'
                              : 'Atur teks logo header atas, nama situs untuk SEO/tab browser, serta nama penulis utama.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div>
                            <label htmlFor="logo-text-input" className="block text-xs font-semibold mb-1">
                              {en ? 'Header Logo Text' : 'Teks Logo Header'}
                            </label>
                            <input
                              id="logo-text-input"
                              type="text"
                              value={cfgDraft.site.logoText}
                              onChange={(e) => handleLiveSiteAppearance({ logoText: e.target.value })}
                              placeholder="Mind Log"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {en
                                ? 'Shown only in top navbar logo.'
                                : 'Tampil khusus di logo header atas.'}
                            </p>
                          </div>

                          <div>
                            <label htmlFor="site-title-input" className="block text-xs font-semibold mb-1">
                              {en ? 'Site Name (SEO & Browser Tab)' : 'Nama Situs (SEO & Tab Browser)'}
                            </label>
                            <input
                              id="site-title-input"
                              type="text"
                              value={cfgDraft.site.title}
                              onChange={(e) => handleLiveSiteAppearance({ title: e.target.value })}
                              placeholder="Mind Log"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-semibold mb-1">
                              {en ? 'Author Name' : 'Nama Penulis (Author)'}
                            </label>
                            <input
                              type="text"
                              value={cfgDraft.site.author}
                              onChange={(e) => handleLiveSiteAppearance({ author: e.target.value })}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      </section>

                      {/* Card 4B: Pengaturan Paginasi Daftar Catatan — Teal Surface */}
                      <section className="rounded-xl border border-teal-200/90 dark:border-teal-800/60 bg-teal-50/80 dark:bg-teal-950/25 p-5 sm:p-6 space-y-4">
                        <div className="pb-3 border-b border-teal-200/70 dark:border-teal-800/40">
                          <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                            {en
                              ? '4B. Frontpage & Archive Pagination'
                              : '4B. Pengaturan Paginasi Daftar Catatan'}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                            {en
                              ? 'Control how many notes are rendered per page on the frontpage and tag archive.'
                              : 'Tentukan jumlah catatan yang ditampilkan per halaman di beranda dan arsip tag.'}
                          </p>
                        </div>

                        <div className="max-w-xs">
                          <label className="block text-xs font-semibold mb-1">
                            {en ? 'Notes per Page (Pagination)' : 'Catatan per Halaman (Paginasi)'}
                          </label>
                          <select
                            value={cfgDraft.site.notesPerPage}
                            onChange={(e) =>
                              handleLiveSiteAppearance(
                                { notesPerPage: Number(e.target.value) },
                                { immediateRemote: true }
                              )
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          >
                            <option value={3}>3 {en ? 'notes / page' : 'catatan / halaman'}</option>
                            <option value={5}>5 {en ? 'notes / page' : 'catatan / halaman'}</option>
                            <option value={8}>8 {en ? 'notes / page' : 'catatan / halaman'}</option>
                            <option value={10}>10 {en ? 'notes / page' : 'catatan / halaman'}</option>
                            <option value={15}>15 {en ? 'notes / page' : 'catatan / halaman'}</option>
                          </select>
                        </div>
                      </section>

                      {/* Card 4C: Featured Image Frontpage 1080x1080 & Hook Media Sosial (WhatsApp / OG) */}
                      <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/25 p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-emerald-200/70 dark:border-emerald-800/40">
                          <div className="flex items-center gap-2">
                            <Share2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <div>
                              <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                                {en
                                  ? '4C. Featured Image Frontpage 1080×1080 & Social Hook (WhatsApp / OG)'
                                  : '4C. Featured Image Frontpage 1080×1080 & Hook Media Sosial (WhatsApp / OG)'}
                              </h4>
                              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                                {en
                                  ? 'Synthesized from published article titles & Hero theme. Automatically deletes the previous cover image whenever updated.'
                                  : 'Diramu otomatis dari judul-judul artikel terbit & gaya Hero. Cover lama otomatis dihapus agar penyimpanan bebas sampah.'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={refreshingFrontpageCover}
                            onClick={() => void syncFrontpageNow(notes, true)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${refreshingFrontpageCover ? 'animate-spin' : ''}`}
                            />
                            <span>
                              {refreshingFrontpageCover
                                ? en
                                  ? 'Rendering 1080×1080...'
                                  : 'Membuat 1080×1080...'
                                : en
                                ? 'Refresh Frontpage Cover'
                                : 'Perbarui Cover Frontpage'}
                            </span>
                          </button>
                        </div>

                        <div className="flex flex-col sm:flex-row gap-4 items-start">
                          {frontpageOgPreviewUrl ? (
                            <img
                              src={frontpageOgPreviewUrl}
                              alt={frontpageSocialPreview.ogTitle}
                              className="w-28 h-28 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shadow-sm shrink-0"
                            />
                          ) : (
                            <div className="w-28 h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white/70 dark:bg-slate-900/60 flex items-center justify-center text-xs text-slate-500 text-center px-2 shrink-0">
                              1080×1080 WebP
                            </div>
                          )}
                          <div className="min-w-0 flex-1 space-y-2 text-xs">
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Meta &amp; OG Title
                              </span>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {cfgDraft.site.frontpageOgTitle || frontpageSocialPreview.ogTitle}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                Meta Description
                              </span>
                              <p className="text-slate-700 dark:text-slate-300">
                                {cfgDraft.site.frontpageSeoDescription ||
                                  frontpageSocialPreview.metaDescription}
                              </p>
                            </div>
                            <div>
                              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                {en ? 'WhatsApp & Social Hook' : 'Hook Share WhatsApp & Medsos'}
                              </span>
                              <p className="mt-0.5 italic text-emerald-800 dark:text-emerald-200 bg-white/80 dark:bg-slate-900/65 px-3 py-2 rounded-lg border border-emerald-200/80 dark:border-emerald-800/50">
                                {cfgDraft.site.frontpageSocialHook ||
                                  frontpageSocialPreview.socialHook}
                              </p>
                            </div>
                          </div>
                        </div>
                      </section>

                      {/* Card 4D: Footer Copyright & WhatsApp Link */}
                      <section className="rounded-xl border border-indigo-200/90 dark:border-indigo-800/60 bg-indigo-50/80 dark:bg-indigo-950/25 p-5 sm:p-6 space-y-4">
                        <div className="pb-3 border-b border-indigo-200/70 dark:border-indigo-800/40">
                          <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                            {en
                              ? '4D. Footer Copyright & WhatsApp Link'
                              : '4D. Hak Cipta Footer & Tautan WhatsApp'}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                            {en
                              ? 'Displayed in the footer across all public pages and synced with the Contact page.'
                              : 'Ditampilkan di footer seluruh halaman publik serta terhubung dengan halaman Kontak.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-semibold mb-1">
                              {en
                                ? 'Footer Copyright (Auto Year)'
                                : 'Footer Copyright (Tahun Otomatis)'}
                            </label>
                            <input
                              type="text"
                              value={cfgDraft.site.footerCopyright}
                              onChange={(e) =>
                                handleLiveSiteAppearance({ footerCopyright: e.target.value })
                              }
                              placeholder="Pak Proyek"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {en ? 'Preview:' : 'Pratinjau:'}{' '}
                              <span className="font-medium">
                                {formatFooterCopyright(cfgDraft.site.footerCopyright)}
                              </span>{' '}
                              {en ? (
                                <>
                                  (use <code className="font-mono">{'{year}'}</code> to place the year
                                  explicitly).
                                </>
                              ) : (
                                <>
                                  (gunakan <code className="font-mono">{'{year}'}</code> bila ingin
                                  mengatur posisi tahun secara khusus).
                                </>
                              )}
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold mb-1">
                              {en
                                ? 'WhatsApp Number / wa.me Link (Optional)'
                                : 'Nomor WhatsApp / Link wa.me (Opsional)'}
                            </label>
                            <input
                              type="text"
                              value={cfgDraft.site.footerWhatsapp}
                              onChange={(e) =>
                                handleLiveSiteAppearance({ footerWhatsapp: e.target.value })
                              }
                              placeholder="+628986886061"
                              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {buildWaMeUrl(cfgDraft.site.footerWhatsapp)
                                ? `Link: ${buildWaMeUrl(cfgDraft.site.footerWhatsapp)}`
                                : en
                                ? 'Leave blank to hide the WhatsApp link.'
                                : 'Kosongkan jika tidak ingin menampilkan tautan WhatsApp.'}
                            </p>
                          </div>
                        </div>
                      </section>
                    </div>
                  )}

                  {/* 5. GAYA LOGO, SLOGAN, & FONT */}
                  {activeAdvancedSection === 'logo-studio' && (
                    <LogoCustomizer
                      site={cfgDraft.site}
                      isDark={isDark}
                      onUpdateLogo={(patch, immediateRemote) =>
                        handleLiveSiteAppearance(patch, { immediateRemote })
                      }
                    />
                  )}

                  {/* 6. HERO BERANDA */}
                  {activeAdvancedSection === 'hero-home' && (
                    <div className="space-y-5">
                      {/* Card 6A: Judul Utama H1 & Deskripsi Situs — Sky Blue Surface */}
                      <section className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/85 dark:bg-sky-950/25 p-5 sm:p-6 space-y-5">
                        <div className="pb-4 border-b border-sky-200/70 dark:border-sky-800/40">
                          <div className="flex items-center gap-3 mb-1">
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-sky-600 text-white dark:bg-sky-400 dark:text-slate-950 shadow-xs shrink-0">
                              <LayoutTemplate className="w-4 h-4" />
                            </span>
                            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-sky-950 dark:text-sky-50 leading-snug">
                              {en
                                ? '6A. Frontpage H1 Headline & Site Description'
                                : '6A. Judul Utama Beranda (H1) & Deskripsi Situs'}
                            </h3>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                            {en
                              ? 'Set the frontpage H1 headline (independent from header logo) and default SEO site description.'
                              : 'Atur judul H1 halaman depan (terpisah dari logo header) dan deskripsi subjudul beranda/SEO.'}
                          </p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label htmlFor="hero-title-input" className="block text-xs font-semibold mb-1">
                              {en
                                ? 'Frontpage H1 Heading (Separate from Header Logo)'
                                : 'Judul Utama Beranda / H1 Frontpage (Terpisah dari Logo Header)'}
                            </label>
                            <input
                              id="hero-title-input"
                              type="text"
                              value={cfgDraft.site.heroTitle}
                              onChange={(e) => handleLiveSiteAppearance({ heroTitle: e.target.value })}
                              placeholder={
                                en
                                  ? 'Developer Notes & Thinking Space'
                                  : 'Catatan Developer & Ruang Pikir'
                              }
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              {en
                                ? 'Displayed as the main H1 headline on the frontpage, independent from the header logo.'
                                : 'Ditampilkan sebagai H1 utama di halaman depan (frontpage), terpisah dari sumber input logo header.'}
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-semibold mb-1">
                              {en
                                ? 'Site Description (Frontpage Subtitle & Default SEO)'
                                : 'Deskripsi Situs (Subjudul Beranda & SEO Default)'}
                            </label>
                            <input
                              type="text"
                              value={cfgDraft.site.description}
                              onChange={(e) => handleLiveSiteAppearance({ description: e.target.value })}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                          </div>
                        </div>
                      </section>

                      {/* Card 6B: Baris Info Hero (Eyebrow) — Indigo Surface */}
                      <section className="rounded-xl border border-indigo-200/90 dark:border-indigo-800/60 bg-indigo-50/80 dark:bg-indigo-950/25 p-5 sm:p-6 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-indigo-200/70 dark:border-indigo-800/40">
                          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={cfgDraft.site.showHeroKicker !== false}
                              onChange={(e) =>
                                handleLiveSiteAppearance(
                                  { showHeroKicker: e.target.checked },
                                  { immediateRemote: true }
                                )
                              }
                              className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 accent-[var(--ml-accent)]"
                            />
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              {en
                                ? '6B. Show Hero Eyebrow Line (small info line above frontpage title)'
                                : '6B. Tampilkan Baris Info Hero (teks kecil di atas judul beranda)'}
                            </span>
                          </label>
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                            site.showHeroKicker = {String(cfgDraft.site.showHeroKicker !== false)}
                          </span>
                        </div>

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label
                              htmlFor="hero-kicker-input"
                              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                            >
                              {en
                                ? 'Custom Hero Eyebrow Text (Optional)'
                                : 'Teks Kustom Baris Info Hero (Opsional)'}
                            </label>
                            {cfgDraft.site.heroKicker.trim() && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleLiveSiteAppearance(
                                    { heroKicker: '' },
                                    { immediateRemote: true }
                                  )
                                }
                                className="text-[11px] font-medium ml-accent-text hover:underline"
                              >
                                {en ? 'Reset to auto text' : 'Kembalikan ke teks otomatis'}
                              </button>
                            )}
                          </div>
                          <input
                            id="hero-kicker-input"
                            type="text"
                            disabled={cfgDraft.site.showHeroKicker === false}
                            value={cfgDraft.site.heroKicker}
                            onChange={(e) => handleLiveSiteAppearance({ heroKicker: e.target.value })}
                            placeholder={
                              en
                                ? 'Leave blank for auto: Storage Mode · Partial AES-GCM Encryption · Auto-SEO JSON-LD'
                                : 'Kosongkan untuk otomatis: Mode Penyimpanan · Enkripsi Parsial AES-GCM · Auto-SEO JSON-LD'
                            }
                            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50 disabled:cursor-not-allowed"
                          />
                          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                            {en
                              ? 'Leave empty to display the automatic status line, fill with your own tagline, or uncheck above to hide it completely.'
                              : 'Kosongkan untuk menampilkan baris status otomatis, isi dengan teks kustom Anda sendiri, atau hilangkan centang di atas untuk menyembunyikannya.'}
                          </p>
                        </div>
                      </section>

                      {/* Card 6C–6G: Studio Gaya Kalimat Hero, Harmonisasi Warna & Pratinjau Langsung */}
                      <HeroCustomizer
                        site={cfgDraft.site}
                        backendLabel={storage.getActiveBackendLabel()}
                        isDark={isDark}
                        storage={storage}
                        onUpdateHero={(patch, immediateRemote) =>
                          handleLiveSiteAppearance(patch, { immediateRemote })
                        }
                      />
                    </div>
                  )}

                  {/* 9. BANNER ROTATOR (10 SLOT ROTASI) */}
                  {activeAdvancedSection === 'banner-rotator' && (
                    <div className="space-y-5">
                      <section className="rounded-xl border border-indigo-200/90 dark:border-indigo-800/60 bg-indigo-50/80 dark:bg-indigo-950/25 px-5 py-4">
                        <div className="flex items-center gap-3 mb-1.5">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-indigo-600 text-white dark:bg-indigo-400 dark:text-slate-950 shadow-xs shrink-0">
                            <Megaphone className="w-4 h-4" />
                          </span>
                          <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-indigo-950 dark:text-indigo-50 leading-snug">
                            {en
                              ? '9. Banner Rotator (10 Configurable Slots)'
                              : '9. Banner Rotator (10 Slot Rotasi)'}
                          </h3>
                        </div>
                        <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                          {en
                            ? 'Configure up to 10 rotating bottom banners matching the privacy notice layout — each with its own base color, copy, links, buttons, and auto-hide or click-to-dismiss rules.'
                            : 'Atur hingga 10 slot banner mengambang berdesain identik dengan banner privasi — masing-masing memiliki warna dasar, kalimat, link, tombol, opsi, serta durasi hilang otomatis atau klik tombol yang berbeda.'}
                        </p>
                      </section>

                      <BannerRotatorCustomizer
                        site={cfgDraft.site}
                        isDark={isDark}
                        onUpdateBannerRotator={(nextRotator, immediateRemote) =>
                          handleLiveSiteAppearance(
                            { bannerRotator: nextRotator },
                            { immediateRemote }
                          )
                        }
                      />
                    </div>
                  )}

                  {/* 10. REPO / WORKER & PASSWORD EDITOR ROOM */}
                  {activeAdvancedSection === 'backend-security' && (
                    <form onSubmit={handleSaveSettings} className="space-y-5">
                      {/* Card 10A: Koneksi Repository GitHub / Cloudflare Worker — Emerald Surface */}
                      <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/25 p-5 sm:p-6 space-y-4">
                        <div className="pb-4 border-b border-emerald-200/70 dark:border-emerald-800/40">
                          <div className="flex items-center gap-3 mb-1">
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white dark:bg-emerald-400 dark:text-slate-950 shadow-xs shrink-0">
                              <Globe className="w-4 h-4" />
                            </span>
                            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 leading-snug">
                              {en
                                ? '10A. Repository / Cloudflare Worker Connection'
                                : '10A. Koneksi Repository GitHub / Cloudflare Worker'}
                            </h3>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                            {en
                              ? 'Configure your GitHub repository target (Mode A) or Cloudflare Worker endpoint (Mode B).'
                              : 'Atur target repository GitHub (Mode A) atau URL Cloudflare Worker (Mode B).'}
                          </p>
                        </div>

                        {cfgDraft.storageMode === 'github' ? (
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            <div>
                              <label className="block text-xs font-semibold mb-1">
                                GitHub Username / Owner
                              </label>
                              <input
                                type="text"
                                value={cfgDraft.github.owner}
                                onChange={(e) =>
                                  setCfgDraft((p) => ({
                                    ...p,
                                    github: { ...p.github, owner: e.target.value },
                                  }))
                                }
                                placeholder={en ? 'e.g. alex-dev' : 'misal: budi-dev'}
                                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold mb-1">
                                {en ? 'Repository Name' : 'Nama Repository'}
                              </label>
                              <input
                                type="text"
                                value={cfgDraft.github.repo}
                                onChange={(e) =>
                                  setCfgDraft((p) => ({
                                    ...p,
                                    github: { ...p.github, repo: e.target.value },
                                  }))
                                }
                                placeholder={en ? 'e.g. mind-log' : 'misal: mind-log'}
                                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold mb-1">Branch</label>
                              <input
                                type="text"
                                value={cfgDraft.github.branch}
                                onChange={(e) =>
                                  setCfgDraft((p) => ({
                                    ...p,
                                    github: { ...p.github, branch: e.target.value },
                                  }))
                                }
                                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div>
                              <label className="block text-xs font-semibold mb-1">
                                {en ? 'Cloudflare Worker URL (Mode B)' : 'URL Cloudflare Worker (Mode B)'}
                              </label>
                              <input
                                type="url"
                                value={cfgDraft.d1.workerUrl}
                                onChange={(e) =>
                                  setCfgDraft((p) => ({
                                    ...p,
                                    d1: { ...p.d1, workerUrl: e.target.value },
                                  }))
                                }
                                onBlur={(e) => {
                                  const normalized = normalizeWorkerUrl(e.target.value);
                                  if (normalized !== e.target.value) {
                                    setCfgDraft((p) => ({
                                      ...p,
                                      d1: { ...p.d1, workerUrl: normalized },
                                    }));
                                  }
                                }}
                                placeholder="https://mindlog-api.username.workers.dev"
                                className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                              />
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={handleCopyWorkerScript}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                {copiedWorkerScript ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                                )}
                                <span>
                                  {copiedWorkerScript
                                    ? en
                                      ? 'Copied worker.js!'
                                      : 'worker.js Tersalin!'
                                    : en
                                    ? `Copy worker.js (${EXPECTED_WORKER_VERSION})`
                                    : `Salin worker.js (${EXPECTED_WORKER_VERSION})`}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={checkingWorkerStatus}
                                onClick={() =>
                                  void verifyWorkerStatus({
                                    forceShow: true,
                                    keepOpenIfVerified: workerAlertVisible,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${checkingWorkerStatus ? 'animate-spin' : ''}`}
                                />
                                <span>
                                  {en ? 'Check Worker Version' : 'Cek Versi Worker'}
                                </span>
                              </button>
                            </div>
                          </div>
                        )}

                        {cfgDraft.storageMode === 'github' && session.githubToken && (
                          <div className="pt-2">
                            <button
                              type="button"
                              disabled={syncingSeo}
                              onClick={handleSyncSeoToGitHub}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-slate-700 bg-white/90 dark:bg-slate-900 hover:bg-white dark:hover:bg-slate-800"
                            >
                              <Globe className="w-3.5 h-3.5 ml-accent-text" />
                              <span>
                                {syncingSeo
                                  ? en
                                    ? 'Uploading...'
                                    : 'Mengunggah...'
                                  : en
                                  ? 'Commit sitemap.xml to GitHub'
                                  : 'Commit sitemap.xml ke GitHub'}
                              </span>
                            </button>
                          </div>
                        )}
                      </section>

                      {/* Card 10B: Password Editor Room & Simpan — Amber Surface */}
                      <section className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/85 dark:bg-amber-950/25 p-5 sm:p-6 space-y-4">
                        <div className="pb-4 border-b border-amber-200/70 dark:border-amber-800/40">
                          <div className="flex items-center gap-3 mb-1">
                            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-amber-600 text-white dark:bg-amber-400 dark:text-slate-950 shadow-xs shrink-0">
                              <Lock className="w-4 h-4" />
                            </span>
                            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-amber-950 dark:text-amber-50 leading-snug">
                              {en
                                ? '10B. Editor Room Passphrase & Save Settings'
                                : '10B. Password Editor Room & Simpan Pengaturan'}
                            </h3>
                          </div>
                          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                            {en
                              ? 'Update the local Editor Room passphrase, reset overrides, or save all settings.'
                              : 'Ganti password login lokal, reset ke bawaan config.js, atau simpan seluruh pengaturan.'}
                          </p>
                        </div>

                        <div className="space-y-2">
                          <label className="block text-xs font-semibold">
                            {en
                              ? 'Change Local Editor Room Password (Optional, PBKDF2 210k iterations, min. 12 chars)'
                              : 'Ubah Password Editor Room Lokal (Opsional, PBKDF2 210k iterasi, min. 12 karakter)'}
                          </label>
                          <input
                            type="password"
                            value={newAdminPass}
                            onChange={(e) => setNewAdminPass(e.target.value)}
                            placeholder={
                              en
                                ? 'Leave blank to keep current password...'
                                : 'Kosongkan jika tidak ingin mengganti password...'
                            }
                            className="w-full max-w-md px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                          />
                          <p className="text-[11px] text-slate-600 dark:text-slate-400">
                            {en
                              ? 'For public production, prefer signing in with a GitHub Fine-Grained PAT (Mode A) or a random ADMIN_SECRET >= 32 chars + specific ALLOWED_ORIGIN (Mode B).'
                              : 'Untuk produksi publik, utamakan login dengan GitHub Fine-Grained PAT (Mode A) atau ADMIN_SECRET acak >= 32 karakter + ALLOWED_ORIGIN spesifik (Mode B).'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              clearRuntimeConfigOverride();
                              window.location.reload();
                            }}
                            className="px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          >
                            {en ? 'Reset to default config.js' : 'Reset ke config.js bawaan'}
                          </button>

                          <button
                            type="submit"
                            className="px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity min-h-[40px]"
                          >
                            {en ? 'Save Settings' : 'Simpan Pengaturan'}
                          </button>
                        </div>
                      </section>
                    </form>
                  )}

                  {/* 11. SYNC D1 & BOOTSTRAP PUBLIC/CONFIG.JS */}
                  {activeAdvancedSection === 'export-config' && (
                    <div className="space-y-4">
                      {cfgDraft.storageMode === 'd1' && (
                        <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/85 dark:bg-emerald-950/30 p-5 sm:p-6 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 max-w-2xl">
                              <div className="flex items-center gap-3 mb-1">
                                <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-600 text-white dark:bg-emerald-400 dark:text-slate-950 shadow-xs shrink-0">
                                  <Globe className="w-4 h-4" />
                                </span>
                                <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-emerald-950 dark:text-emerald-50 leading-snug">
                                  {en
                                    ? '11. Cloudflare D1 Config Store (site_config)'
                                    : '11. Mode Cloudflare D1 — Sync Config ke Database D1'}
                                </h3>
                              </div>
                              <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 leading-relaxed">
                                {en
                                  ? 'In D1 mode, you do NOT need to update public/config.js in GitHub when changing themes, Hero styles, Logos, Banner Rotator, or AdSense settings. Everything saves live to your D1 site_config table. public/config.js only needs the minimal 6-line bootstrap (storageMode + workerUrl) once—or set VITE_STORAGE_MODE=d1 and VITE_D1_WORKER_URL in Cloudflare Pages.'
                                  : 'Pada mode D1, Anda TIDAK perlu memperbarui file public/config.js di GitHub setiap kali mengganti tema, gaya Hero, Logo, Banner Rotator, maupun AdSense. Seluruh pengaturan langsung disimpan ke tabel site_config di database D1. File public/config.js di GitHub cukup berisi bootstrap minimal (storageMode + workerUrl) sekali saja—atau pakai Env Var VITE_STORAGE_MODE=d1 & VITE_D1_WORKER_URL di Cloudflare Pages.'}
                              </p>
                            </div>

                            <button
                              type="button"
                              disabled={syncingD1Explicit}
                              onClick={handleExplicitSyncToD1}
                              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity disabled:opacity-60 shrink-0"
                            >
                              <RefreshCw
                                className={`w-3.5 h-3.5 ${syncingD1Explicit ? 'animate-spin' : ''}`}
                              />
                              <span>
                                {syncingD1Explicit
                                  ? en
                                    ? 'Syncing to D1...'
                                    : 'Menyimpan ke D1...'
                                  : en
                                  ? 'Push All Config to D1 Now'
                                  : 'Simpan Semua Config ke D1 Sekarang'}
                              </span>
                            </button>
                          </div>

                          {!session.d1Token && (
                            <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-100/70 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-2">
                              {en
                                ? 'Note: You are currently in local preview without a Worker ADMIN_SECRET session. On your live Cloudflare Pages domain, log in with ADMIN_SECRET so changes sync straight to D1 automatically.'
                                : 'Catatan: Sesi saat ini belum membawa token ADMIN_SECRET Worker (misal mode Dev Preview). Saat login di domain Cloudflare Pages Anda dengan ADMIN_SECRET, setiap perubahan otomatis tersimpan langsung ke tabel site_config D1.'}
                            </p>
                          )}

                          <div className="pt-2 border-t border-emerald-200/70 dark:border-emerald-800/50 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] text-slate-700 dark:text-slate-300">
                              {en
                                ? `Required Cloudflare Worker script version: ${EXPECTED_WORKER_VERSION}`
                                : `Versi script Cloudflare Worker (worker.js) dibutuhkan: ${EXPECTED_WORKER_VERSION}`}
                              {workerRemoteVersion
                                ? en
                                  ? ` · Live: ${workerRemoteVersion}`
                                  : ` · Aktif: ${workerRemoteVersion}`
                                : ''}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={handleCopyWorkerScript}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800"
                              >
                                {copiedWorkerScript ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                                <span>
                                  {copiedWorkerScript
                                    ? en
                                      ? 'Copied worker.js!'
                                      : 'worker.js Tersalin!'
                                    : en
                                    ? 'Copy worker.js'
                                    : 'Salin worker.js'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={handleDownloadWorkerScript}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{en ? 'Download' : 'Unduh'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={checkingWorkerStatus}
                                onClick={() =>
                                  void verifyWorkerStatus({
                                    forceShow: true,
                                    keepOpenIfVerified: workerAlertVisible,
                                  })
                                }
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 dark:hover:bg-slate-800 disabled:opacity-60"
                              >
                                <RefreshCw
                                  className={`w-3.5 h-3.5 ${checkingWorkerStatus ? 'animate-spin' : ''}`}
                                />
                                <span>{en ? 'Check Status' : 'Cek Status'}</span>
                              </button>
                            </div>
                          </div>
                        </section>
                      )}

                      <section className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/95 dark:bg-slate-900/90 overflow-hidden">
                        <div className="px-6 py-4 border-b border-slate-300/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-3">
                              <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-950 shadow-xs shrink-0">
                                <Copy className="w-4 h-4" />
                              </span>
                              <span className="text-base sm:text-lg font-display font-extrabold tracking-tight text-slate-950 dark:text-white leading-snug">
                                {cfgDraft.storageMode === 'd1'
                                  ? '11. Sync D1 & Bootstrap public/config.js'
                                  : en
                                  ? '11. Copy to public/config.js for permanent deployment'
                                  : '11. Salin ke public/config.js untuk deploy permanen'}
                              </span>
                            </div>
                            {cfgDraft.storageMode === 'd1' && (
                              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                                <button
                                  type="button"
                                  onClick={() => setConfigExportFormat('d1-bootstrap')}
                                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                                    configExportFormat === 'd1-bootstrap'
                                      ? 'ml-accent-bg'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {en
                                    ? 'Minimal D1 Bootstrap (Recommended)'
                                    : 'Bootstrap Minimal D1 (Rekomendasi)'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfigExportFormat('full')}
                                  className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                                    configExportFormat === 'full'
                                      ? 'ml-accent-bg'
                                      : 'text-slate-600 dark:text-slate-300'
                                  }`}
                                >
                                  {en ? 'Full Config Backup' : 'Backup Lengkap'}
                                </button>
                              </div>
                            )}
                            {import.meta.env.DEV && (
                              <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                {en
                                  ? 'Local dev auto-sync active: workspace public/config.js stays updated.'
                                  : 'Auto-sync dev lokal aktif: file public/config.js workspace otomatis diperbarui.'}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            {import.meta.env.DEV && (
                              <button
                                type="button"
                                disabled={syncingWorkspaceConfig}
                                onClick={handleManualWriteWorkspaceConfigJs}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-60"
                              >
                                {workspaceConfigJustSynced ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                ) : (
                                  <RefreshCw
                                    className={`w-3.5 h-3.5 ${syncingWorkspaceConfig ? 'animate-spin' : ''}`}
                                  />
                                )}
                                <span>
                                  {workspaceConfigJustSynced
                                    ? en
                                      ? 'Written to public/config.js'
                                      : 'Tersimpan ke public/config.js'
                                    : syncingWorkspaceConfig
                                    ? en
                                      ? 'Writing...'
                                      : 'Menulis...'
                                    : en
                                    ? 'Write to public/config.js'
                                    : 'Tulis ke public/config.js'}
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={handleDownloadConfigJs}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{en ? 'Download config.js' : 'Unduh config.js'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleCopyConfigJs}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700"
                            >
                              {copiedConfig ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {copiedConfig
                                  ? en
                                    ? 'Copied'
                                    : 'Tersalin'
                                  : en
                                  ? 'Copy config.js'
                                  : 'Salin config.js'}
                              </span>
                            </button>
                          </div>
                        </div>
                        <pre className="p-5 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto bg-white dark:bg-[#0B1120]">
                          {displayedConfigJsCode}
                        </pre>
                      </section>
                    </div>
                  )}

                  {/* 7. ADSENSE & LEGAL */}
                  {activeAdvancedSection === 'adsense-legal' && (
                    <div className="space-y-5">
                      <section className="rounded-xl border border-cyan-200/90 dark:border-cyan-800/60 bg-cyan-50/80 dark:bg-cyan-950/25 px-5 py-4">
                        <div className="flex items-center gap-3 mb-1.5">
                          <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-cyan-600 text-white dark:bg-cyan-400 dark:text-slate-950 shadow-xs shrink-0">
                            <FileCheck2 className="w-4 h-4" />
                          </span>
                          <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-cyan-950 dark:text-cyan-50 leading-snug">
                            7. AdSense &amp; Legal
                          </h3>
                        </div>
                        <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200/90 mt-1 leading-relaxed">
                          {en
                            ? 'Manage Google AdSense Publisher ID, ads.txt, Cookie Consent banner, and mandatory legal pages (About, Privacy, Terms, Disclaimer, Contact).'
                            : 'Kelola Google AdSense Publisher ID, file ads.txt, banner izin cookie, dan halaman legal wajib (Tentang, Privasi, Ketentuan, Disclaimer, Kontak).'}
                        </p>
                      </section>

                      <AdSenseComplianceTab
                        config={config}
                        notes={notes}
                        session={session}
                        storage={storage}
                        onChangeDraft={(nextAdsense) => {
                          setCfgDraft((prev) => ({
                            ...prev,
                            adsense: nextAdsense,
                          }));
                        }}
                        onSaveAdsenseConfig={(nextAdsense) => {
                          const updated = saveRuntimeConfigOverride({ adsense: nextAdsense });
                          setCfgDraft(updated);
                          onConfigChanged(updated);
                          scheduleRemoteConfigSync(updated, true);
                        }}
                        onOpenLegalPage={onOpenLegalPage}
                      />
                    </div>
                  )}

                  {/* 8. CUSTOM SCRIPT JS & HTML (<head> / <body>) */}
                  {activeAdvancedSection === 'custom-snippets' && (
                    <CustomSnippetsTab
                      config={cfgDraft}
                      session={session}
                      onChangeDraft={(nextSnippets) => {
                        setCfgDraft((prev) => ({
                          ...prev,
                          site: {
                            ...prev.site,
                            customSnippets: nextSnippets,
                          },
                        }));
                      }}
                      onSaveCustomSnippets={(nextSnippets) => {
                        const updated = saveRuntimeConfigOverride({
                          site: {
                            ...cfgDraft.site,
                            customSnippets: nextSnippets,
                          },
                        });
                        setCfgDraft(updated);
                        onConfigChanged(updated);
                        scheduleRemoteConfigSync(updated, true);
                      }}
                    />
                  )}

                  {/* Navigasi Antar Sub-Menu + Tombol Simpan Cepat (Responsif) */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                    <div className="flex flex-col xs:flex-row sm:flex-row flex-wrap items-stretch sm:items-center gap-2">
                      {prevAdv && (
                        <button
                          type="button"
                          onClick={() => setActiveAdvancedSection(prevAdv.id)}
                          className="inline-flex items-center justify-start gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-left leading-snug"
                        >
                          <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                          <span className="break-words">{prevAdv.label}</span>
                        </button>
                      )}
                      {nextAdv && (
                        <button
                          type="button"
                          onClick={() => setActiveAdvancedSection(nextAdv.id)}
                          className="inline-flex items-center justify-between sm:justify-start gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-left leading-snug"
                        >
                          <span className="break-words">{nextAdv.label}</span>
                          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      )}
                    </div>

                    {activeAdvancedSection !== 'backend-security' &&
                      activeAdvancedSection !== 'adsense-legal' &&
                      activeAdvancedSection !== 'custom-snippets' && (
                        <button
                          type="button"
                          disabled={savingConfig}
                          onClick={() => void handleSaveSettings()}
                          className="px-4 py-2 text-xs font-semibold rounded-lg ml-cta-btn transition-opacity min-h-[40px] disabled:opacity-60 shrink-0"
                        >
                          {savingConfig
                            ? en
                              ? 'Saving...'
                              : 'Menyimpan...'
                            : en
                            ? 'Save Settings'
                            : 'Simpan Pengaturan'}
                        </button>
                      )}
                  </div>
                </div>
              );
            })()
          )}
        </div>
      )}
    </main>
  );
}
