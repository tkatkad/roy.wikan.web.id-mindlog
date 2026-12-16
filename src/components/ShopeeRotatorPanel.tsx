import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Copy,
  Database,
  Eye,
  FileSpreadsheet,
  Link2,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isEnglishLang } from '../lib/i18n';
import { extractPublicExcerpt } from '../lib/markdown';
import { buildShopeeAnglePrompt } from '../lib/shopeeAngleHelper';
import {
  DEFAULT_SHOPEE_CTA_EN,
  DEFAULT_SHOPEE_CTA_ID,
  DEFAULT_SHOPEE_TRANSPARENCY_EN,
  DEFAULT_SHOPEE_TRANSPARENCY_ID,
  MAX_D1_SHOPEE_ITEMS,
  MAX_SHOPEE_ITEMS,
  SHOPEE_HOT_POOL_LIMIT,
  SHOPEE_MATCH_THRESHOLD,
  SHOPEE_REDIR_HOSTS,
  SHOPEE_ROTATOR_POINTER_KEY,
  analyzeShopeeUrl,
  buildDefaultShopeeSubIdPrefix,
  buildShopeeAffiliateUrl,
  exportShopeeItemsToPipeText,
  isArticleEligibleForShopeeRotator,
  normalizeShopeeRotatorConfig,
  normalizeSlugList,
  normalizeTagList,
  parseShopeeBulkInput,
  sanitizeShopeeAffiliateId,
  sanitizeShopeeMinPublicWords,
  sanitizeShopeeSubIdPrefix,
  sanitizeShopeeSubIdPrefixInput,
  selectShopeeProductWithDiagnostics,
} from '../lib/shopeeAffiliate';
import type { StorageAdapter } from '../lib/storage/adapter';
import type {
  DevLogConfig,
  Note,
  ShopeeProductItem,
  ShopeeRotatorConfig,
  ShopeeRotatorDisplayMode,
  ShopeeRotatorOrder,
  ShopeeRotatorPlacement,
} from '../types/note';
import { ShopeeAffiliateCard } from './ShopeeAffiliateCard';
import { ShopeeBookmarkletBuilder } from './ShopeeBookmarkletBuilder';

const ITEMS_PER_PAGE = 25;

interface ShopeeRotatorPanelProps {
  config: DevLogConfig;
  notes: Note[];
  storage?: StorageAdapter;
  onUpdateShopeeRotator: (next: ShopeeRotatorConfig, immediateRemote?: boolean) => void;
  onSyncShopeeSnapshot?: (next: ShopeeRotatorConfig) => void;
}

const SAMPLE_BULK_TEXT_ID = `https://shopee.co.id/Mouse-Wireless-Ergonomis-Silent-Click-i.123456.7890123 | Mouse Wireless Silent Ergonomis | Nyaman dipakai kerja seharian tanpa bunyi klik berisik, baterai awet hingga 3 bulan. | https://down-id.img.susercontent.com/file/id-11134207-sample-mouse.webp | produktivitas, laptop, kerja | Cek Harga di Shopee | Pilihan Editor
https://shopee.co.id/Stand-Laptop-Aluminium-Lipat-Portable-i.223344.5566778 | Stand Laptop Aluminium Lipat | Jaga postur leher saat mengetik dan bantu sirkulasi udara laptop tetap dingin. |  | laptop, meja-kerja |  | 
https://shopee.co.id/Buku-Catatan-Grid-Hardcover-A5-i.998877.1122334 | Buku Catatan Grid A5 Hardcover | Kertas tebal 100gsm anti tembus tinta untuk catatan belajar dan sketsa proyek. |  |  | Lihat Produk | `;

const SAMPLE_BULK_TEXT_EN = `https://shopee.co.id/Ergonomic-Silent-Wireless-Mouse-i.123456.7890123 | Ergonomic Silent Wireless Mouse | Comfortable all-day grip with quiet clicks and long battery life. | https://down-id.img.susercontent.com/file/id-11134207-sample-mouse.webp | productivity, laptop | Check Price on Shopee | Editor Pick
https://shopee.co.id/Foldable-Aluminum-Laptop-Stand-i.223344.5566778 | Foldable Aluminum Laptop Stand | Improves posture and keeps laptop airflow cool during long coding sessions. |  | laptop, desk |  | 
https://shopee.co.id/A5-Hardcover-Grid-Notebook-i.998877.1122334 | A5 Hardcover Grid Notebook | Thick 100gsm bleed-resistant paper for study notes and sketches. |  |  | View Deal | `;

export function ShopeeRotatorPanel({
  config,
  notes,
  storage,
  onUpdateShopeeRotator,
  onSyncShopeeSnapshot,
}: ShopeeRotatorPanelProps) {
  const en = isEnglishLang(config.site.language);
  const rotator = useMemo(
    () => normalizeShopeeRotatorConfig(config.site.shopeeRotator, config.site.baseUrl),
    [config.site.shopeeRotator, config.site.baseUrl]
  );
  const isD1CatalogMode = Boolean(storage?.hasD1AdminSession);
  const rotatorRef = useRef(rotator);
  rotatorRef.current = rotator;
  const onSyncSnapshotRef = useRef(onSyncShopeeSnapshot);
  onSyncSnapshotRef.current = onSyncShopeeSnapshot;

  const autoDefaultSubIdPrefix = useMemo(
    () => buildDefaultShopeeSubIdPrefix(config.site.baseUrl),
    [config.site.baseUrl]
  );

  const [bulkInput, setBulkInput] = useState('');
  const [bulkFeedback, setBulkFeedback] = useState<string | null>(null);
  const [lastImportProblems, setLastImportProblems] = useState<
    Array<{ line: number; reason: string; raw: string }>
  >([]);
  const [itemSearch, setItemSearch] = useState('');
  const [debouncedItemSearch, setDebouncedItemSearch] = useState('');
  const [itemPage, setItemPage] = useState(1);
  const [articleSearch, setArticleSearch] = useState('');
  const [subIdPrefixInput, setSubIdPrefixInput] = useState(rotator.subIdPrefix);
  const [defaultCtaInput, setDefaultCtaInput] = useState(rotator.defaultCtaLabel);
  const [minWordsInput, setMinWordsInput] = useState(String(rotator.minPublicWords));
  const [auditFilter, setAuditFilter] = useState<'above-threshold' | 'all'>('above-threshold');
  const [excludedTagsInput, setExcludedTagsInput] = useState(
    rotator.excludedTags.join(', ')
  );
  const [previewItemId, setPreviewItemId] = useState<string>('');
  const [previewSlug, setPreviewSlug] = useState<string>(() =>
    en ? 'how-to-choose-workspace-gear' : 'panduan-memilih-peralatan-kerja'
  );
  const [simNoteSlug, setSimNoteSlug] = useState<string>('');
  const [copiedPipe, setCopiedPipe] = useState(false);
  const [copiedAnglePrompt, setCopiedAnglePrompt] = useState(false);

  const [d1Catalog, setD1Catalog] = useState<{
    loading: boolean;
    mutating: boolean;
    rebuilding: boolean;
    error: string | null;
    items: ShopeeProductItem[];
    total: number;
    filteredTotal: number;
    activeCount: number;
    fallbackCount: number;
    totalPages: number;
    hotPoolCount: number;
    popularNotesCount: number;
    recentNotesCount: number;
    builtAt: string | null;
  }>(() => ({
    loading: false,
    mutating: false,
    rebuilding: false,
    error: null,
    items: [],
    total: rotator.catalogTotal ?? rotator.items.length,
    filteredTotal: rotator.catalogTotal ?? rotator.items.length,
    activeCount: rotator.items.filter((it) => it.enabled && it.productUrl).length,
    fallbackCount: rotator.items.filter((it) => it.enabled && it.productUrl && it.isFallbackGlobal)
      .length,
    totalPages: 1,
    hotPoolCount: rotator.items.length,
    popularNotesCount: rotator.hotPoolPopularCount ?? 0,
    recentNotesCount: rotator.hotPoolRecentCount ?? 0,
    builtAt: rotator.hotPoolUpdatedAt ?? null,
  }));

  useEffect(() => {
    setSubIdPrefixInput(rotator.subIdPrefix);
  }, [rotator.subIdPrefix]);

  useEffect(() => {
    setDefaultCtaInput(rotator.defaultCtaLabel);
  }, [rotator.defaultCtaLabel]);

  useEffect(() => {
    setMinWordsInput(String(rotator.minPublicWords));
  }, [rotator.minPublicWords]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedItemSearch(itemSearch.trim());
    }, 240);
    return () => window.clearTimeout(timer);
  }, [itemSearch]);

  useEffect(() => {
    setItemPage(1);
  }, [itemSearch]);

  const applyHotPoolSnapshot = useCallback(
    (
      hotPoolItems: ShopeeProductItem[],
      total: number,
      hotPoolStats: {
        count: number;
        limit: number;
        popularNotesCount: number;
        recentNotesCount: number;
        builtAt: string | null;
      } | null
    ) => {
      if (!onSyncSnapshotRef.current) return;
      const cur = rotatorRef.current;
      const nextBuiltAt = hotPoolStats?.builtAt ?? cur.hotPoolUpdatedAt ?? null;
      const nextPop = hotPoolStats?.popularNotesCount ?? cur.hotPoolPopularCount ?? 0;
      const nextRec = hotPoolStats?.recentNotesCount ?? cur.hotPoolRecentCount ?? 0;
      const sameMeta =
        cur.catalogTotal === total &&
        cur.items.length === hotPoolItems.length &&
        cur.hotPoolUpdatedAt === (nextBuiltAt ?? undefined) &&
        cur.hotPoolPopularCount === nextPop &&
        cur.hotPoolRecentCount === nextRec;
      if (sameMeta && hotPoolItems.every((it, idx) => cur.items[idx]?.id === it.id)) {
        return;
      }
      onSyncSnapshotRef.current({
        ...cur,
        items: hotPoolItems,
        catalogTotal: total,
        hotPoolLimit: hotPoolStats?.limit ?? SHOPEE_HOT_POOL_LIMIT,
        ...(nextBuiltAt ? { hotPoolUpdatedAt: nextBuiltAt } : {}),
        hotPoolPopularCount: nextPop,
        hotPoolRecentCount: nextRec,
      });
    },
    []
  );

  const loadD1CatalogPage = useCallback(
    async (targetPage: number, targetQuery: string, syncSnapshot = true) => {
      if (!storage?.hasD1AdminSession) return;
      setD1Catalog((prev) => ({ ...prev, loading: true, error: null }));
      try {
        const res = await storage.listShopeeProductsD1({
          page: targetPage,
          limit: ITEMS_PER_PAGE,
          q: targetQuery,
        });
        setD1Catalog((prev) => ({
          ...prev,
          loading: false,
          error: null,
          items: res.items,
          total: res.total,
          filteredTotal: res.filteredTotal,
          activeCount: res.activeCount,
          fallbackCount: res.fallbackCount,
          totalPages: res.totalPages,
          hotPoolCount: res.hotPoolStats?.count ?? res.hotPoolItems.length,
          popularNotesCount: res.hotPoolStats?.popularNotesCount ?? 0,
          recentNotesCount: res.hotPoolStats?.recentNotesCount ?? 0,
          builtAt: res.hotPoolStats?.builtAt ?? null,
        }));
        if (targetPage > res.totalPages) {
          setItemPage(res.totalPages);
        }
        if (syncSnapshot) {
          applyHotPoolSnapshot(res.hotPoolItems, res.total, res.hotPoolStats);
        }
      } catch (err) {
        setD1Catalog((prev) => ({
          ...prev,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to load D1 Shopee catalog.'
              : 'Gagal memuat katalog Shopee D1.',
        }));
      }
    },
    [storage, en, applyHotPoolSnapshot]
  );

  useEffect(() => {
    if (!isD1CatalogMode) return;
    void loadD1CatalogPage(itemPage, debouncedItemSearch, true);
  }, [isD1CatalogMode, itemPage, debouncedItemSearch, loadD1CatalogPage]);

  const publishedNotes = useMemo(
    () => notes.filter((n) => n.status === 'published'),
    [notes]
  );

  const eligibilityMap = useMemo(() => {
    const map = new Map<
      string,
      {
        live: ReturnType<typeof isArticleEligibleForShopeeRotator>;
        content: ReturnType<typeof isArticleEligibleForShopeeRotator>;
      }
    >();
    let liveEligible = 0;
    let contentEligible = 0;
    let excluded = 0;
    let tooShort = 0;
    for (const note of publishedNotes) {
      const contentRes = isArticleEligibleForShopeeRotator(config, note, undefined, {
        ignoreGlobalSwitches: true,
      });
      const liveRes = isArticleEligibleForShopeeRotator(
        config,
        note,
        contentRes.publicWordCount
      );
      map.set(note.slug, { live: liveRes, content: contentRes });
      if (liveRes.eligible) liveEligible += 1;
      if (contentRes.eligible) {
        contentEligible += 1;
      } else if (
        contentRes.reason === 'excluded-slug' ||
        contentRes.reason === 'excluded-tag' ||
        contentRes.reason === 'article-override-hide'
      ) {
        excluded += 1;
      } else if (contentRes.reason === 'below-min-words') {
        tooShort += 1;
      }
    }
    return {
      map,
      eligible: liveEligible,
      contentEligible,
      excluded,
      tooShort,
      totalPublished: publishedNotes.length,
    };
  }, [config, publishedNotes]);

  const activeItemsCount = useMemo(
    () =>
      isD1CatalogMode
        ? d1Catalog.activeCount
        : rotator.items.filter((it) => it.enabled && it.productUrl).length,
    [isD1CatalogMode, d1Catalog.activeCount, rotator.items]
  );

  const fallbackGlobalCount = useMemo(
    () =>
      isD1CatalogMode
        ? d1Catalog.fallbackCount
        : rotator.items.filter((it) => it.enabled && it.productUrl && it.isFallbackGlobal).length,
    [isD1CatalogMode, d1Catalog.fallbackCount, rotator.items]
  );

  const totalCatalogCount = isD1CatalogMode ? d1Catalog.total : rotator.items.length;
  const maxCatalogCapacity = isD1CatalogMode ? MAX_D1_SHOPEE_ITEMS : MAX_SHOPEE_ITEMS;

  const bulkPreview = useMemo(
    () =>
      bulkInput.trim()
        ? parseShopeeBulkInput(bulkInput, {
            stripTrackingQueryParams: rotator.stripTrackingQueryParams,
            autoMarkEmptyTagAsFallbackGlobal: rotator.autoMarkEmptyTagAsFallbackGlobal,
            en,
          })
        : null,
    [
      bulkInput,
      rotator.stripTrackingQueryParams,
      rotator.autoMarkEmptyTagAsFallbackGlobal,
      en,
    ]
  );

  const updateRotator = (
    patch: Partial<ShopeeRotatorConfig>,
    immediateRemote = false
  ) => {
    onUpdateShopeeRotator(
      {
        ...rotator,
        ...patch,
      },
      immediateRemote
    );
  };

  const handleRebuildHotPool = async () => {
    if (!storage?.hasD1AdminSession) return;
    setD1Catalog((prev) => ({ ...prev, rebuilding: true, error: null }));
    try {
      const res = await storage.bootstrapShopeeCatalogD1(true);
      setD1Catalog((prev) => ({
        ...prev,
        rebuilding: false,
        total: res.total,
        activeCount: res.activeCount,
        hotPoolCount: res.hotPoolStats?.count ?? res.hotPoolItems.length,
        popularNotesCount: res.hotPoolStats?.popularNotesCount ?? 0,
        recentNotesCount: res.hotPoolStats?.recentNotesCount ?? 0,
        builtAt: res.hotPoolStats?.builtAt ?? null,
      }));
      applyHotPoolSnapshot(res.hotPoolItems, res.total, res.hotPoolStats);
      setBulkFeedback(
        en
          ? `D1 table "${res.table}" (${res.indexes.length} indexes) verified & Hot Pool rebuilt: ${res.hotPoolItems.length}/70 active items synced.`
          : `Tabel D1 "${res.table}" (${res.indexes.length} indeks) & Hot Pool diperbarui: ${res.hotPoolItems.length}/70 produk prioritas disinkronkan.`
      );
      window.setTimeout(() => setBulkFeedback(null), 5000);
    } catch (err) {
      setD1Catalog((prev) => ({
        ...prev,
        rebuilding: false,
        error:
          err instanceof Error
            ? err.message
            : en
            ? 'Failed to bootstrap & rebuild Hot Pool.'
            : 'Gagal melakukan bootstrap & pembaruan Hot Pool.',
      }));
    }
  };

  const handleBulkImport = async (mode: 'append' | 'replace') => {
    const parsed = parseShopeeBulkInput(bulkInput, {
      stripTrackingQueryParams: rotator.stripTrackingQueryParams,
      autoMarkEmptyTagAsFallbackGlobal: rotator.autoMarkEmptyTagAsFallbackGlobal,
      en,
    });
    setLastImportProblems(parsed.skipped);

    if (parsed.items.length === 0) {
      setBulkFeedback(
        en
          ? 'No valid Shopee product rows found. Review the problematic rows below.'
          : 'Tidak ada baris produk Shopee yang valid. Periksa daftar peringatan baris bermasalah di bawah.'
      );
      return;
    }

    if (isD1CatalogMode && storage) {
      setD1Catalog((prev) => ({ ...prev, mutating: true, error: null }));
      try {
        const res = await storage.saveShopeeProductsBulkD1({
          mode,
          items: parsed.items.slice(0, MAX_D1_SHOPEE_ITEMS),
          stripTrackingQueryParams: rotator.stripTrackingQueryParams,
          autoMarkEmptyTagAsFallbackGlobal: rotator.autoMarkEmptyTagAsFallbackGlobal,
        });
        applyHotPoolSnapshot(res.hotPoolItems, res.total, res.hotPoolStats);
        setD1Catalog((prev) => ({ ...prev, mutating: false }));
        setBulkInput('');
        setItemPage(1);
        await loadD1CatalogPage(1, debouncedItemSearch, false);
        setBulkFeedback(
          en
            ? `${res.savedCount} products ${mode === 'replace' ? 'saved (replaced D1 catalog)' : 'added to D1 catalog'} · Hot Pool ${res.hotPoolItems.length}/70 updated.`
            : `${res.savedCount} produk ${mode === 'replace' ? 'mengganti katalog D1' : 'ditambahkan ke katalog D1'} · Hot Pool ${res.hotPoolItems.length}/70 diperbarui.`
        );
        window.setTimeout(() => setBulkFeedback(null), 6000);
      } catch (err) {
        setD1Catalog((prev) => ({
          ...prev,
          mutating: false,
          error:
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to import products into D1.'
              : 'Gagal mengimpor produk ke D1.',
        }));
      }
      return;
    }

    const nextItems =
      mode === 'replace'
        ? parsed.items.slice(0, MAX_SHOPEE_ITEMS)
        : [...rotator.items, ...parsed.items].slice(0, MAX_SHOPEE_ITEMS);

    updateRotator({ items: nextItems }, true);
    setBulkInput('');
    setBulkFeedback(
      en
        ? `${parsed.items.length} products ${mode === 'replace' ? 'loaded (replaced pool)' : 'added'} (${parsed.autoWrappedCount} ready for an_redir, ${parsed.skipped.length} problematic rows skipped).`
        : `${parsed.items.length} produk berhasil ${mode === 'replace' ? 'mengganti pool' : 'ditambahkan'} (${parsed.autoWrappedCount} siap auto-wrap an_redir, ${parsed.skipped.length} baris bermasalah dilewati).`
    );
    window.setTimeout(() => setBulkFeedback(null), 6000);
  };

  const handleAddSingleBlankItem = async () => {
    const nextItem: ShopeeProductItem = {
      id: `shp-${Date.now().toString(36)}`,
      enabled: true,
      productUrl: 'https://shopee.co.id/',
      title: en ? 'New Shopee Product' : 'Produk Shopee Baru',
      description: '',
      imageUrl: '',
      targetTags: [],
      ctaLabel: '',
      isFallbackGlobal: rotator.autoMarkEmptyTagAsFallbackGlobal,
    };

    if (isD1CatalogMode && storage) {
      setD1Catalog((prev) => ({ ...prev, mutating: true, error: null }));
      try {
        const res = await storage.saveShopeeProductsBulkD1({
          mode: 'append',
          items: [nextItem],
          stripTrackingQueryParams: rotator.stripTrackingQueryParams,
          autoMarkEmptyTagAsFallbackGlobal: rotator.autoMarkEmptyTagAsFallbackGlobal,
        });
        applyHotPoolSnapshot(res.hotPoolItems, res.total, res.hotPoolStats);
        setD1Catalog((prev) => ({ ...prev, mutating: false }));
        const targetPage = Math.max(1, Math.ceil(res.total / ITEMS_PER_PAGE));
        setItemSearch('');
        setItemPage(targetPage);
        await loadD1CatalogPage(targetPage, '', false);
      } catch (err) {
        setD1Catalog((prev) => ({
          ...prev,
          mutating: false,
          error:
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to add product to D1.'
              : 'Gagal menambah produk ke D1.',
        }));
      }
      return;
    }

    updateRotator({ items: [nextItem, ...rotator.items].slice(0, MAX_SHOPEE_ITEMS) }, false);
    setItemPage(1);
  };

  const commitD1ItemPatch = async (item: ShopeeProductItem) => {
    if (!isD1CatalogMode || !storage) return;
    try {
      const res = await storage.updateShopeeProductD1(item.id, item, {
        stripTrackingQueryParams: rotator.stripTrackingQueryParams,
      });
      if (res.item) {
        setD1Catalog((prev) => ({
          ...prev,
          items: prev.items.map((it) => (it.id === item.id ? { ...it, ...res.item } : it)),
          hotPoolCount: res.hotPoolStats?.count ?? prev.hotPoolCount,
          popularNotesCount: res.hotPoolStats?.popularNotesCount ?? prev.popularNotesCount,
          recentNotesCount: res.hotPoolStats?.recentNotesCount ?? prev.recentNotesCount,
          builtAt: res.hotPoolStats?.builtAt ?? prev.builtAt,
        }));
      }
      if (res.hotPoolItems) {
        applyHotPoolSnapshot(res.hotPoolItems, d1Catalog.total, res.hotPoolStats || null);
      }
    } catch (err) {
      setD1Catalog((prev) => ({
        ...prev,
        error:
          err instanceof Error
            ? err.message
            : en
            ? 'Failed to update item in D1.'
            : 'Gagal memperbarui item di D1.',
      }));
    }
  };

  const handleUpdateItem = (id: string, patch: Partial<ShopeeProductItem>, immediateRemote = false) => {
    if (isD1CatalogMode) {
      let updatedTarget: ShopeeProductItem | null = null;
      setD1Catalog((prev) => ({
        ...prev,
        items: prev.items.map((item) => {
          if (item.id !== id) return item;
          updatedTarget = { ...item, ...patch };
          return updatedTarget;
        }),
      }));
      if (immediateRemote && updatedTarget) {
        void commitD1ItemPatch(updatedTarget);
      }
      return;
    }

    const nextItems = rotator.items.map((item) =>
      item.id === id ? { ...item, ...patch } : item
    );
    updateRotator({ items: nextItems }, immediateRemote);
  };

  const handleDeleteItem = async (id: string) => {
    if (isD1CatalogMode && storage) {
      setD1Catalog((prev) => ({ ...prev, mutating: true, error: null }));
      try {
        const res = await storage.deleteShopeeProductD1(id);
        applyHotPoolSnapshot(res.hotPoolItems, res.total, res.hotPoolStats);
        setD1Catalog((prev) => ({ ...prev, mutating: false }));
        await loadD1CatalogPage(itemPage, debouncedItemSearch, false);
      } catch (err) {
        setD1Catalog((prev) => ({
          ...prev,
          mutating: false,
          error:
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to delete product from D1.'
              : 'Gagal menghapus produk dari D1.',
        }));
      }
      return;
    }

    const nextItems = rotator.items.filter((item) => item.id !== id);
    updateRotator({ items: nextItems }, true);
  };

  const handleClearAllItems = async () => {
    if (isD1CatalogMode && storage) {
      setD1Catalog((prev) => ({ ...prev, mutating: true, error: null }));
      try {
        const res = await storage.deleteShopeeProductD1('ALL');
        applyHotPoolSnapshot(res.hotPoolItems, 0, res.hotPoolStats);
        setD1Catalog((prev) => ({
          ...prev,
          mutating: false,
          items: [],
          total: 0,
          filteredTotal: 0,
          activeCount: 0,
          fallbackCount: 0,
          totalPages: 1,
          hotPoolCount: 0,
        }));
        setItemPage(1);
      } catch (err) {
        setD1Catalog((prev) => ({
          ...prev,
          mutating: false,
          error:
            err instanceof Error
              ? err.message
              : en
              ? 'Failed to clear D1 Shopee catalog.'
              : 'Gagal mengosongkan katalog Shopee D1.',
        }));
      }
      return;
    }

    updateRotator({ items: [] }, true);
    setItemPage(1);
  };

  const handleCopyPoolAsPipe = async () => {
    let sourceItems = rotator.items;
    if (isD1CatalogMode && storage && d1Catalog.total > rotator.items.length) {
      try {
        const allRes = await storage.listShopeeProductsD1({ exportAll: true });
        if (allRes.items.length > 0) {
          sourceItems = allRes.items;
        }
      } catch {
        // fallback ke Hot Pool jika export gagal
      }
    }
    const txt = exportShopeeItemsToPipeText(sourceItems);
    if (!txt) return;
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedPipe(true);
      window.setTimeout(() => setCopiedPipe(false), 2500);
    } catch {
      setBulkInput(txt);
    }
  };

  const handleResetPointer = () => {
    try {
      window.sessionStorage.removeItem(SHOPEE_ROTATOR_POINTER_KEY);
    } catch {
      // ignore
    }
    setBulkFeedback(
      en ? 'Session rotation pointer reset.' : 'Pointer rotasi sesi berhasil di-reset.'
    );
    window.setTimeout(() => setBulkFeedback(null), 2500);
  };

  const toggleExcludedSlug = (rawSlug: string) => {
    const clean = rawSlug.trim().toLowerCase();
    if (!clean) return;
    const exists = rotator.excludedSlugs.includes(clean);
    const next = exists
      ? rotator.excludedSlugs.filter((s) => s !== clean)
      : [...rotator.excludedSlugs, clean];
    updateRotator({ excludedSlugs: normalizeSlugList(next) }, true);
  };

  const filteredItems = useMemo(() => {
    if (isD1CatalogMode) return d1Catalog.items;
    const q = itemSearch.trim().toLowerCase();
    if (!q) return rotator.items;
    return rotator.items.filter(
      (it) =>
        it.title.toLowerCase().includes(q) ||
        it.description.toLowerCase().includes(q) ||
        it.productUrl.toLowerCase().includes(q) ||
        it.targetTags.some((t) => t.toLowerCase().includes(q))
    );
  }, [isD1CatalogMode, d1Catalog.items, rotator.items, itemSearch]);

  const totalFilteredCount = isD1CatalogMode ? d1Catalog.filteredTotal : filteredItems.length;
  const totalPages = isD1CatalogMode
    ? d1Catalog.totalPages
    : Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));
  const safeItemPage = Math.max(1, Math.min(itemPage, totalPages));
  const pagedItems = useMemo(() => {
    if (isD1CatalogMode) return d1Catalog.items;
    const start = (safeItemPage - 1) * ITEMS_PER_PAGE;
    return filteredItems.slice(start, start + ITEMS_PER_PAGE);
  }, [isD1CatalogMode, d1Catalog.items, filteredItems, safeItemPage]);

  const filteredPublishedNotes = useMemo(() => {
    const q = articleSearch.trim().toLowerCase();
    const list = q
      ? publishedNotes.filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.slug.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q))
        )
      : publishedNotes;
    return list.slice(0, 40);
  }, [publishedNotes, articleSearch]);

  const previewItem: ShopeeProductItem = useMemo(() => {
    const found = rotator.items.find((it) => it.id === previewItemId);
    if (found) return found;
    if (rotator.items[0]) return rotator.items[0];
    return {
      id: 'preview-sample',
      enabled: true,
      productUrl: 'https://shopee.co.id/Mouse-Wireless-Silent-Ergonomis-i.123456.7890123',
      title: en ? 'Sample Shopee Product Card' : 'Contoh Kartu Produk Shopee Affiliate',
      description: en
        ? 'Paste your pipe-delimited Shopee product rows below and the blog wraps them into an_redir links automatically.'
        : 'Tempel daftar produk format pipa (|) di bawah dan blog otomatis membungkusnya ke link an_redir beserta sub_id artikel.',
      imageUrl: '',
      targetTags: ['produktivitas'],
      ctaLabel: '',
      badge: '',
      isFallbackGlobal: true,
    };
  }, [rotator.items, previewItemId, en]);

  const previewBuiltUrl = useMemo(
    () =>
      buildShopeeAffiliateUrl({
        productUrl: previewItem.productUrl,
        affiliateId: rotator.affiliateId || '14354840000',
        redirHost: rotator.redirHost,
        slug: previewSlug || (en ? 'sample-article' : 'contoh-artikel'),
        placement: rotator.placement === 'mid' ? 'mid' : 'bottom',
        subIdPrefix: subIdPrefixInput || rotator.subIdPrefix,
        siteBaseUrl: config.site.baseUrl,
        stripTrackingQueryParams: rotator.stripTrackingQueryParams,
      }),
    [previewItem.productUrl, rotator, previewSlug, subIdPrefixInput, config.site.baseUrl]
  );

  const simNote = useMemo(
    () =>
      publishedNotes.find((n) => n.slug === simNoteSlug) || publishedNotes[0] || null,
    [publishedNotes, simNoteSlug]
  );

  const simEvaluation = useMemo(() => {
    if (!simNote) return null;
    const entry = eligibilityMap.map.get(simNote.slug);
    const gate = entry?.live || isArticleEligibleForShopeeRotator(config, simNote);
    const contentGate =
      entry?.content ||
      isArticleEligibleForShopeeRotator(config, simNote, gate.publicWordCount, {
        ignoreGlobalSwitches: true,
      });
    const diag = selectShopeeProductWithDiagnostics(
      {
        ...rotator,
        // Tetap jalankan simulasi skor di tester meski Affiliate ID masih kosong saat tahap uji coba
        affiliateId: rotator.affiliateId || '14354840000',
      },
      simNote,
      {
        placement: rotator.placement === 'mid' ? 'mid' : 'bottom',
        advancePointer: false,
      }
    );
    return { gate, contentGate, diag };
  }, [simNote, eligibilityMap.map, config, rotator]);

  const articleAuditRows = useMemo(() => {
    if (publishedNotes.length === 0 || rotator.items.length === 0) return [];
    const evalRotator: ShopeeRotatorConfig = {
      ...rotator,
      affiliateId: rotator.affiliateId || '14354840000',
    };
    const placementMode = rotator.placement === 'mid' ? 'mid' : 'bottom';
    return publishedNotes
      .map((note) => {
        const entry = eligibilityMap.map.get(note.slug);
        const contentGate =
          entry?.content ||
          isArticleEligibleForShopeeRotator(config, note, undefined, {
            ignoreGlobalSwitches: true,
          });
        const meetsThreshold = contentGate.publicWordCount >= rotator.minPublicWords;
        const diag =
          meetsThreshold || auditFilter === 'all'
            ? selectShopeeProductWithDiagnostics(evalRotator, note, {
                placement: placementMode,
                advancePointer: false,
              })
            : null;
        return {
          note,
          contentGate,
          meetsThreshold,
          diag,
          topCandidate: diag?.evaluatedItems[0] || null,
        };
      })
      .filter((row) => auditFilter === 'all' || row.meetsThreshold)
      .sort((a, b) => {
        const scoreDiff = (b.topCandidate?.score ?? -1) - (a.topCandidate?.score ?? -1);
        if (scoreDiff !== 0) return scoreDiff;
        return b.contentGate.publicWordCount - a.contentGate.publicWordCount;
      });
  }, [publishedNotes, rotator, eligibilityMap.map, config, auditFilter]);

  const activeProblemList = bulkPreview?.skipped.length
    ? bulkPreview.skipped
    : lastImportProblems;

  return (
    <div className="space-y-5">
      {/* 1. MASTER SWITCH, AFFILIATE ID & PAGAR AMAN TRANSPARANSI */}
      <div className="rounded-xl border border-orange-200/90 dark:border-orange-800/60 bg-orange-50/75 dark:bg-orange-950/20 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <label className="inline-flex items-start gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={rotator.enabled}
              onChange={(e) => updateRotator({ enabled: e.target.checked }, true)}
              className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
            />
            <span>
              <span className="block text-sm font-display font-bold text-slate-900 dark:text-white">
                {en
                  ? 'Enable Smart Shopee Affiliate Rotator (No-API Light Mode)'
                  : 'Aktifkan Rotasi Shopee Affiliate Cerdas (Mode Ringan Tanpa API)'}
              </span>
              <span className="block text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                {en
                  ? `${activeItemsCount} active (${fallbackGlobalCount} global fallback) · ${eligibilityMap.contentEligible}/${eligibilityMap.totalPublished} content-ready (≥${rotator.minPublicWords} words), ${eligibilityMap.excluded} excluded, ${eligibilityMap.tooShort} <${rotator.minPublicWords} words.`
                  : `${activeItemsCount} produk aktif (${fallbackGlobalCount} cadangan global) · ${eligibilityMap.contentEligible}/${eligibilityMap.totalPublished} artikel memenuhi syarat konten (≥${rotator.minPublicWords} kata), ${eligibilityMap.excluded} dikecualikan, ${eligibilityMap.tooShort} <${rotator.minPublicWords} kata.`}
                {!rotator.enabled
                  ? en
                    ? ' (Master switch OFF)'
                    : ' · Saklar utama belum dicentang'
                  : activeItemsCount === 0
                  ? en
                    ? ' (Add active products below)'
                    : ' · Tambahkan produk aktif di bawah'
                  : ''}
              </span>
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            {isD1CatalogMode && (
              <button
                type="button"
                disabled={d1Catalog.rebuilding}
                onClick={handleRebuildHotPool}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-950 text-orange-800 dark:text-orange-200 hover:bg-orange-100/70 disabled:opacity-50 whitespace-nowrap"
              >
                <Database className="w-3.5 h-3.5" />
                <span>
                  {d1Catalog.rebuilding
                    ? en
                      ? 'Rebuilding Hot Pool...'
                      : 'Memperbarui Hot Pool...'
                    : en
                    ? `Refresh Hot Pool (${d1Catalog.hotPoolCount}/70)`
                    : `Perbarui Hot Pool (${d1Catalog.hotPoolCount}/70)`}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={handleResetPointer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{en ? 'Reset Rotation Pointer' : 'Reset Urutan Sesi'}</span>
            </button>
          </div>
        </div>

        {isD1CatalogMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-300/80 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/35 px-3.5 py-2 text-[11px] text-emerald-900 dark:text-emerald-200">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <Database className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                {en
                  ? `Cloudflare D1 Auto-Bootstrap Catalog: ${d1Catalog.total} / ${MAX_D1_SHOPEE_ITEMS} stored in D1 · Public readers only receive ${d1Catalog.hotPoolCount}/${SHOPEE_HOT_POOL_LIMIT} curated Hot Pool items (matched to top ${d1Catalog.popularNotesCount || 50} popular + ${d1Catalog.recentNotesCount || 20} recent articles) + automatic /api/shopee/match fallback.`
                  : `Mode Katalog D1 (Auto-Bootstrap): ${d1Catalog.total} / ${MAX_D1_SHOPEE_ITEMS} produk di D1 · Pembaca publik hanya memuat ${d1Catalog.hotPoolCount}/${SHOPEE_HOT_POOL_LIMIT} item Hot Pool terkurasi (cocok dengan ${d1Catalog.popularNotesCount || 50} artikel terpopuler + ${d1Catalog.recentNotesCount || 20} terbaru) + fallback /api/shopee/match.`}
              </span>
            </span>
            {d1Catalog.error && (
              <span className="text-red-700 dark:text-red-300 font-semibold">{d1Catalog.error}</span>
            )}
          </div>
        )}

        {rotator.enabled && !rotator.affiliateId && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <p>
              {en
                ? 'Fill in your Shopee Affiliate ID below so plain shopee.co.id product URLs are automatically wrapped with an_redir tracking links.'
                : 'Isi Shopee Affiliate ID Anda di bawah agar semua URL produk shopee.co.id biasa otomatis dibungkus menjadi tautan pelacakan an_redir.'}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-orange-200/70 dark:border-orange-900/40">
          <div className="md:col-span-5">
            <label
              htmlFor="shopee-affiliate-id-input"
              className="block text-xs font-bold text-slate-900 dark:text-white mb-1"
            >
              {en ? 'Shopee Affiliate ID' : 'Shopee Affiliate ID (Wajib untuk Mode Ringan)'}
            </label>
            <input
              id="shopee-affiliate-id-input"
              type="text"
              value={rotator.affiliateId}
              onChange={(e) =>
                updateRotator({ affiliateId: sanitizeShopeeAffiliateId(e.target.value) })
              }
              onBlur={() => updateRotator({}, true)}
              placeholder={en ? 'Example: 14354840000' : 'Contoh: 14354840000'}
              className="w-full px-3 py-2 text-xs font-mono font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="md:col-span-4">
            <label
              htmlFor="shopee-redir-host"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              {en ? 'Universal Link Domain (an_redir)' : 'Domain Universal Link (an_redir)'}
            </label>
            <select
              id="shopee-redir-host"
              value={rotator.redirHost}
              onChange={(e) => updateRotator({ redirHost: e.target.value }, true)}
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              {SHOPEE_REDIR_HOSTS.map((item) => (
                <option key={item.host} value={item.host}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="shopee-subid-prefix"
                className="block text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                {en ? 'Sub ID Prefix (+ Slug)' : 'Awalan sub_id (+ Slug)'}
              </label>
              {subIdPrefixInput !== autoDefaultSubIdPrefix && (
                <button
                  type="button"
                  onClick={() => {
                    setSubIdPrefixInput(autoDefaultSubIdPrefix);
                    updateRotator({ subIdPrefix: autoDefaultSubIdPrefix }, true);
                  }}
                  className="text-[10px] font-semibold text-orange-700 dark:text-orange-300 hover:underline"
                >
                  {en ? 'Auto' : 'Otomatis'}
                </button>
              )}
            </div>
            <input
              id="shopee-subid-prefix"
              type="text"
              value={subIdPrefixInput}
              onChange={(e) => {
                const live = sanitizeShopeeSubIdPrefixInput(e.target.value);
                setSubIdPrefixInput(live);
              }}
              onBlur={() => {
                const finalized = sanitizeShopeeSubIdPrefix(
                  subIdPrefixInput,
                  config.site.baseUrl
                );
                setSubIdPrefixInput(finalized);
                updateRotator({ subIdPrefix: finalized }, true);
              }}
              placeholder={autoDefaultSubIdPrefix}
              className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
              {en
                ? 'Shopee backend rule: letters A–Z / a–z only (no "_", "-", digits, or symbols).'
                : 'Aturan backend Shopee: wajib huruf A–Z / a–z saja (tanpa "_", "-", angka, atau simbol).'}
            </p>
          </div>
        </div>

        {/* Format, Rotation & Placement Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <div>
            <label
              htmlFor="shopee-display-mode"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              {en ? 'Snippet Format' : 'Format Tampilan Snippet'}
            </label>
            <select
              id="shopee-display-mode"
              value={rotator.displayMode}
              onChange={(e) =>
                updateRotator({ displayMode: e.target.value as ShopeeRotatorDisplayMode }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="auto">
                {en
                  ? 'Auto (Card if image exists, else Link Callout)'
                  : 'Otomatis (Kartu jika ada gambar, else Link Callout)'}
              </option>
              <option value="card">
                {en ? 'Image + Desc Card (Link if empty)' : 'Kartu Gambar + Deskripsi (Link jika kosong)'}
              </option>
              <option value="link">
                {en ? 'Link / Callout Strip Only' : 'Link / Callout Ringan Saja'}
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="shopee-rotation-order"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              {en ? 'Selection Mode (Score ≥ 65 / Fallback)' : 'Pemilihan Kandidat (Skor ≥ 65 / Fallback)'}
            </label>
            <select
              id="shopee-rotation-order"
              value={rotator.rotationOrder}
              onChange={(e) =>
                updateRotator({ rotationOrder: e.target.value as ShopeeRotatorOrder }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="per-slug">
                {en
                  ? 'Deterministic per Slug (hashSlug % len) — Recommended'
                  : 'Deterministik per Slug (hashSlug % len) — Disarankan'}
              </option>
              <option value="sequential">
                {en ? 'Sequential among matched/fallback' : 'Berurutan di antara kandidat lolos'}
              </option>
              <option value="random">
                {en ? 'Random among matched/fallback' : 'Acak di antara kandidat lolos'}
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="shopee-placement"
              className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
            >
              {en ? 'Article Placement (32px Safe Gap)' : 'Posisi di Artikel (Jarak Aman 32px)'}
            </label>
            <select
              id="shopee-placement"
              value={rotator.placement}
              onChange={(e) =>
                updateRotator({ placement: e.target.value as ShopeeRotatorPlacement }, true)
              }
              className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            >
              <option value="bottom">
                {en ? 'Bottom of Article (After Bottom Ad)' : 'Bawah Artikel (Jarak Aman 32px)'}
              </option>
              <option value="mid">
                {en ? 'Mid-Article (Separate from AdSense)' : 'Tengah Artikel (Terpisah dari AdSense)'}
              </option>
              <option value="both">
                {en ? 'Both (Link Callout Mid + Card Bottom)' : 'Keduanya (Link di Tengah + Kartu di Bawah)'}
              </option>
            </select>
          </div>
        </div>

        {/* Site-Wide Transparency Label, Word Threshold & Auto-Fallback Options */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-orange-200/70 dark:border-orange-900/40 items-end">
          <div className="md:col-span-4 space-y-1.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={rotator.showTransparencyLabel}
                onChange={(e) =>
                  updateRotator({ showTransparencyLabel: e.target.checked }, true)
                }
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>
                {en
                  ? 'Show Site-Wide Transparency Label'
                  : 'Tampilkan Label Transparansi Situs'}
              </span>
            </label>
            <input
              id="shopee-default-transparency-label"
              type="text"
              disabled={!rotator.showTransparencyLabel}
              value={rotator.defaultTransparencyLabel}
              onChange={(e) =>
                updateRotator({ defaultTransparencyLabel: e.target.value })
              }
              onBlur={() => updateRotator({}, true)}
              aria-label={en ? 'Default Transparency Label' : 'Label Transparansi Bawaan'}
              placeholder={en ? DEFAULT_SHOPEE_TRANSPARENCY_EN : DEFAULT_SHOPEE_TRANSPARENCY_ID}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
            />
          </div>

          <div className="md:col-span-4">
            <div className="flex items-center justify-between gap-2 mb-1">
              <label
                htmlFor="shopee-min-words-input"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
              >
                {en ? 'Min Words Threshold' : 'Threshold Minimal Kata Artikel'}
              </label>
              <div className="flex items-center gap-1">
                {[50, 100, 150, 300].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setMinWordsInput(String(preset));
                      updateRotator({ minPublicWords: preset }, true);
                    }}
                    className={`px-1.5 py-0.5 text-[10px] font-mono rounded border ${
                      rotator.minPublicWords === preset
                        ? 'border-orange-500 bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200 font-bold'
                        : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <input
              id="shopee-min-words-input"
              type="number"
              min={1}
              max={5000}
              value={minWordsInput}
              onChange={(e) => setMinWordsInput(e.target.value)}
              onBlur={() => {
                const nextMin = sanitizeShopeeMinPublicWords(minWordsInput);
                setMinWordsInput(String(nextMin));
                updateRotator({ minPublicWords: nextMin }, true);
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
            <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
              {en
                ? 'Articles with public words >= threshold get scored (default 300).'
                : 'Artikel publik >= threshold kata ikut dinilai & dipasang link (default 300).'}
            </p>
          </div>

          <div className="md:col-span-4 space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
            <label className="inline-flex items-start gap-2 cursor-pointer font-semibold text-orange-900 dark:text-orange-200">
              <input
                type="checkbox"
                checked={rotator.fallbackToAllWhenNoTagMatch}
                onChange={(e) =>
                  updateRotator({ fallbackToAllWhenNoTagMatch: e.target.checked }, true)
                }
                className="mt-0.5 rounded border-slate-300 dark:border-slate-700"
              />
              <span>
                {en
                  ? `Allow widget on all articles >= ${rotator.minPublicWords} words (rotate all active products if score < 65)`
                  : `Semua artikel >= ${rotator.minPublicWords} kata boleh pasang widget (rotasi semua produk aktif jika skor < 65)`}
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={rotator.autoMarkEmptyTagAsFallbackGlobal}
                onChange={(e) =>
                  updateRotator({ autoMarkEmptyTagAsFallbackGlobal: e.target.checked }, true)
                }
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>
                {en
                  ? 'Auto-mark empty tag_target as Global Fallback'
                  : 'Otomatis tandai item tanpa tag_target sebagai Cadangan Global'}
              </span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={rotator.stripTrackingQueryParams}
                onChange={(e) =>
                  updateRotator({ stripTrackingQueryParams: e.target.checked }, true)
                }
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>
                {en
                  ? 'Strip sp_atk/xptdk/utm params'
                  : 'Bersihkan parameter sampah (?sp_atk, ?xptdk, utm_*)'}
              </span>
            </label>
          </div>
        </div>

        {/* Site-Wide Default teks_cta (Global Fallback) */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-3 border-t border-orange-200/70 dark:border-orange-900/40 items-start">
          <div className="md:col-span-5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="shopee-default-cta-label"
                className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300"
              >
                {en
                  ? 'Site-Wide Default CTA (teks_cta Fallback)'
                  : 'Default Teks CTA Global (Fallback teks_cta)'}
              </label>
              <span className="text-[10px] font-mono text-slate-400">
                {defaultCtaInput.length}/80
              </span>
            </div>
            <input
              id="shopee-default-cta-label"
              type="text"
              maxLength={80}
              value={defaultCtaInput}
              onChange={(e) => {
                const v = e.target.value;
                setDefaultCtaInput(v);
                if (v.trim()) {
                  updateRotator({ defaultCtaLabel: v.trim() });
                }
              }}
              onBlur={() => {
                const next =
                  defaultCtaInput.trim().slice(0, 80) ||
                  (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID);
                setDefaultCtaInput(next);
                updateRotator({ defaultCtaLabel: next }, true);
              }}
              placeholder={en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
            />
          </div>

          <div className="md:col-span-7 space-y-1.5">
            <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              {en ? 'Quick CTA Presets & Fallback Rule' : 'Preset Cepat & Aturan Fallback'}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(en
                ? [
                    'Check Price on Shopee',
                    'See Deal on Shopee',
                    'Buy Now on Shopee',
                    'View Promo on Shopee',
                  ]
                : [
                    'Cek Harga di Shopee',
                    'Lihat Promo Shopee',
                    'Beli di Shopee',
                    'Cek Diskon Hari Ini',
                  ]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setDefaultCtaInput(preset);
                    updateRotator({ defaultCtaLabel: preset }, true);
                  }}
                  className={`px-2 py-1 text-[10px] font-semibold rounded-md border transition-colors ${
                    rotator.defaultCtaLabel === preset
                      ? 'border-orange-500 bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {en
                ? 'Used automatically by all Shopee product cards & :::sh::: blocks whenever an item leaves teks_cta blank.'
                : 'Otomatis dipakai oleh semua kartu produk Shopee & blok :::sh::: saat kolom teks_cta produk dikosongkan.'}
            </p>
          </div>
        </div>
      </div>

      {/* 2. LIVE PREVIEW & SIMULATOR SKOR MATCHING (AMBANG >= 65) */}
      <div className="rounded-xl border border-amber-200/90 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/20 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Eye className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0" />
            <span className="text-xs font-bold text-slate-900 dark:text-white">
              {en
                ? 'Live Preview — Automatic an_redir Link & Weighted Matching (Threshold ≥ 65)'
                : 'Pratinjau Langsung — Pembungkus an_redir & Simulasi Matching (Ambang ≥ 65 Poin)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {rotator.items.length > 0 && (
              <select
                value={previewItem.id}
                onChange={(e) => setPreviewItemId(e.target.value)}
                aria-label={en ? 'Choose product to preview' : 'Pilih produk untuk pratinjau'}
                className="px-2.5 py-1 text-[11px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 max-w-[220px]"
              >
                {rotator.items.slice(0, 50).map((it, idx) => (
                  <option key={it.id} value={it.id}>
                    #{idx + 1} {it.title}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              value={previewSlug}
              onChange={(e) => setPreviewSlug(e.target.value)}
              placeholder={en ? 'article-slug' : 'slug-artikel'}
              aria-label={en ? 'Sample article slug for sub_id' : 'Contoh slug artikel untuk sub_id'}
              className="px-2.5 py-1 text-[11px] font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-44"
            />
          </div>
        </div>

        <ShopeeAffiliateCard
          item={previewItem}
          rotator={{
            ...rotator,
            affiliateId: rotator.affiliateId || '14354840000',
          }}
          noteSlug={previewSlug || (en ? 'sample-article' : 'contoh-artikel')}
          placement={rotator.placement === 'mid' ? 'mid' : 'bottom'}
          language={config.site.language}
          previewMode
        />

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/80 px-3 py-2 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {en ? 'Generated Affiliate URL:' : 'Hasil URL Affiliate Otomatis:'}
            </span>
            <span className="font-mono text-[10px] text-orange-700 dark:text-orange-300">
              sub_id={previewBuiltUrl.subId}
            </span>
          </div>
          <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
            {previewBuiltUrl.href}
          </p>
        </div>

        {/* Simulasi Matching Berbobot pada Artikel Terbit */}
        {publishedNotes.length > 0 && rotator.items.length > 0 && simNote && simEvaluation && (
          <div className="rounded-lg border border-amber-300/75 dark:border-amber-800/60 bg-white/85 dark:bg-slate-950/75 p-3 space-y-2">
            {isD1CatalogMode && d1Catalog.total > rotator.items.length && (
              <p className="text-[11px] text-amber-800 dark:text-amber-200 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/50 rounded px-2.5 py-1.5">
                {en
                  ? `Simulator checks the active ${rotator.items.length}-item Hot Pool. Public readers on articles outside this Hot Pool automatically fetch exact matches from all ${d1Catalog.total} D1 items via /api/shopee/match.`
                  : `Simulator di bawah mengevaluasi ${rotator.items.length} item Hot Pool aktif. Di halaman artikel publik di luar Hot Pool (artikel #71+), sistem otomatis mengambil produk paling cocok dari seluruh ${d1Catalog.total} item D1 lewat /api/shopee/match.`}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {en ? 'Test Matching on Published Article:' : 'Uji Skor Matching pada Artikel Terbit:'}
                </span>
              </span>
              <select
                value={simNote.slug}
                onChange={(e) => setSimNoteSlug(e.target.value)}
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 max-w-xs"
              >
                {publishedNotes.slice(0, 60).map((n) => (
                  <option key={n.slug} value={n.slug}>
                    {n.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="text-[11px] text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2">
              <span className="font-semibold">
                {en ? 'Gate Status:' : 'Status Gerbang:'}
              </span>
              {simEvaluation.gate.eligible ? (
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-semibold">
                  ✓ {en ? 'Eligible & Active' : 'Lolos & Aktif'} ({simEvaluation.gate.publicWordCount}{' '}
                  {en ? 'words' : 'kata'})
                </span>
              ) : simEvaluation.contentGate.eligible ? (
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-semibold">
                  ⚠{' '}
                  {simEvaluation.gate.reason === 'disabled'
                    ? en
                      ? 'Content Eligible, Master Switch OFF'
                      : 'Konten Lolos, Saklar Utama Belum Aktif'
                    : simEvaluation.gate.reason === 'missing-affiliate-id'
                    ? en
                      ? 'Content Eligible, Affiliate ID Missing'
                      : 'Konten Lolos, Affiliate ID Kosong'
                    : simEvaluation.gate.reason}{' '}
                  ({simEvaluation.contentGate.publicWordCount} {en ? 'words' : 'kata'})
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 font-semibold">
                  ✕ {simEvaluation.gate.reason} ({simEvaluation.gate.publicWordCount}{' '}
                  {en ? 'words' : 'kata'})
                </span>
              )}

              {simEvaluation.contentGate.eligible && (
                <>
                  <span>·</span>
                  <span>
                    {simEvaluation.diag.mode === 'matched-pool' ? (
                      <>
                        <strong>{en ? 'Matched Pool' : 'Matched Pool ≥ 65'}</strong>:{' '}
                        {simEvaluation.diag.selected?.title} ({en ? 'Top Score' : 'Skor'}:{' '}
                        {simEvaluation.diag.topScore}/100,{' '}
                        {simEvaluation.diag.matchedPool.length}{' '}
                        {en ? 'qualified' : 'kandidat lolos'})
                      </>
                    ) : simEvaluation.diag.mode === 'fallback-global' ? (
                      <>
                        <strong>{en ? 'Fallback Global' : 'Cadangan Global'}</strong>:{' '}
                        {simEvaluation.diag.selected?.title} (
                        {simEvaluation.diag.fallbackCount} {en ? 'fallback items' : 'item cadangan'})
                      </>
                    ) : simEvaluation.diag.mode === 'fallback-all' ? (
                      <>
                        <strong>
                          {en
                            ? `Active Pool Fallback (≥ ${rotator.minPublicWords}w)`
                            : `Pasang Semua Artikel ≥ ${rotator.minPublicWords} Kata`}
                        </strong>
                        : {simEvaluation.diag.selected?.title} ({simEvaluation.diag.fallbackCount}{' '}
                        {en ? 'active items' : 'produk aktif'})
                      </>
                    ) : (
                      <span className="text-slate-500">
                        {en
                          ? `No item scored ≥ ${SHOPEE_MATCH_THRESHOLD} and no is_fallback_global active (Fail-safe: hidden).`
                          : `Belum ada item mencapai ≥ ${SHOPEE_MATCH_THRESHOLD} poin dan belum ada Cadangan Global (Fail-safe: tidak tampil).`}
                      </span>
                    )}
                  </span>
                </>
              )}

              {simEvaluation.diag.selected && (
                <button
                  type="button"
                  onClick={async () => {
                    if (!simNote || !simEvaluation.diag.selected) return;
                    const prompt = buildShopeeAnglePrompt({
                      articleTitle: simNote.title,
                      articleTags: simNote.tags,
                      articleExcerpt:
                        simNote.summary?.trim() || extractPublicExcerpt(simNote.contentMd, 260),
                      product: simEvaluation.diag.selected,
                      en,
                    });
                    try {
                      await navigator.clipboard.writeText(prompt);
                      setCopiedAnglePrompt(true);
                      window.setTimeout(() => setCopiedAnglePrompt(false), 2600);
                    } catch {
                      // ignore
                    }
                  }}
                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-orange-300 dark:border-orange-700 bg-orange-50 dark:bg-orange-950/40 text-orange-800 dark:text-orange-200 hover:bg-orange-100/80 font-semibold text-[11px]"
                >
                  <Copy className="w-3 h-3" />
                  <span>
                    {copiedAnglePrompt
                      ? en
                        ? 'Angle Prompt Copied!'
                        : 'Prompt Angle Tersalin!'
                      : en
                      ? 'Copy Angle Shifting Prompt'
                      : 'Salin Prompt Angle Shifting'}
                  </span>
                </button>
              )}
            </div>

            {simEvaluation.contentGate.eligible &&
              simEvaluation.diag.evaluatedItems.length > 0 && (
                <div className="pt-2 border-t border-amber-200/70 dark:border-amber-900/40 space-y-1">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {en
                      ? 'Top Product Matching Scores (Exact + Levenshtein, Threshold ≥ 65):'
                      : 'Rincian Skor Produk Teratas (Exact + Kemiripan Levenshtein, Ambang ≥ 65):'}
                  </div>
                  <div className="space-y-1 max-h-40 overflow-y-auto">
                    {simEvaluation.diag.evaluatedItems.slice(0, 5).map((cand) => (
                      <div
                        key={cand.item.id}
                        className="flex flex-wrap items-center justify-between gap-2 text-[11px] rounded px-2 py-1 bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[260px]">
                          {cand.item.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold tabular-nums ${
                              cand.score >= SHOPEE_MATCH_THRESHOLD
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {cand.score}/100
                          </span>
                          <span className="text-slate-500">
                            Tag:{cand.tagScore} Body:{cand.bodyScore}
                          </span>
                          <span className="text-sky-700 dark:text-sky-300">
                            {cand.matchedKeywords.length > 0
                              ? `${en ? 'Matched' : 'Cocok'}: ${cand.matchedKeywords
                                  .slice(0, 5)
                                  .join(', ')}`
                              : en
                              ? '0 matched'
                              : '0 cocok'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

            {/* Audit Skor Semua Artikel (> Threshold Kata) */}
            {publishedNotes.length > 0 && (
              <div className="pt-2.5 border-t border-amber-200/70 dark:border-amber-900/40 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                    {en
                      ? `Article Score Audit (${articleAuditRows.length} articles · Exact + Levenshtein)`
                      : `Audit Skor Tiap Artikel (${articleAuditRows.length} artikel · Exact + Kemiripan Levenshtein)`}
                  </span>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      onClick={() => setAuditFilter('above-threshold')}
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        auditFilter === 'above-threshold'
                          ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {en
                        ? `≥ ${rotator.minPublicWords} Words`
                        : `≥ ${rotator.minPublicWords} Kata`}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuditFilter('all')}
                      className={`px-2 py-0.5 rounded border font-semibold ${
                        auditFilter === 'all'
                          ? 'border-amber-500 bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {en ? 'All Published' : 'Semua Terbit'}
                    </button>
                  </div>
                </div>

                {articleAuditRows.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {en
                      ? `No published articles have >= ${rotator.minPublicWords} public words yet. Lower the "Min Words Threshold" above or switch to "All Published" to inspect exact word counts.`
                      : `Belum ada artikel terbit dengan jumlah kata publik >= ${rotator.minPublicWords} kata. Turunkan "Threshold Minimal Kata Artikel" di atas atau klik "Semua Terbit" untuk melihat jumlah kata tiap artikel.`}
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/80">
                    {articleAuditRows.map((row) => {
                      const top = row.topCandidate;
                      const matchedViaPool = row.diag?.mode === 'matched-pool';
                      const matchedViaFallback =
                        row.diag?.mode === 'fallback-global' || row.diag?.mode === 'fallback-all';
                      const isSelectedRow = simNote?.slug === row.note.slug;
                      return (
                        <button
                          key={row.note.slug}
                          type="button"
                          onClick={() => setSimNoteSlug(row.note.slug)}
                          className={`w-full text-left px-2.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] transition-colors ${
                            isSelectedRow
                              ? 'bg-amber-50/90 dark:bg-amber-950/35'
                              : 'bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {row.note.title}
                              </span>
                              <span className="text-[10px] font-mono text-slate-500 shrink-0">
                                ({row.contentGate.publicWordCount} {en ? 'w' : 'kata'})
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {top ? (
                                <>
                                  {en ? 'Top Product' : 'Produk Teratas'}: {top.item.title}
                                  {top.matchedKeywords.length > 0
                                    ? ` · ${top.matchedKeywords.slice(0, 4).join(', ')}`
                                    : ''}
                                </>
                              ) : (
                                en ? 'No active Shopee product' : 'Belum ada produk Shopee aktif'
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0 font-mono text-[10px]">
                            {!row.contentGate.eligible && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 font-semibold">
                                {row.contentGate.reason}
                              </span>
                            )}
                            {top && (
                              <span
                                className={`px-1.5 py-0.5 rounded font-bold tabular-nums ${
                                  matchedViaPool
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    : matchedViaFallback
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                }`}
                              >
                                {top.score}/100
                                {row.diag?.mode === 'fallback-global'
                                  ? ' (Fallback)'
                                  : row.diag?.mode === 'fallback-all'
                                  ? en
                                    ? ' (All Products)'
                                    : ' (Semua Produk)'
                                  : ''}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. IMPORT / PASTE MASSAL FORMAT PIPA (|) */}
      <div className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/20 p-5 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-sky-700 dark:text-sky-300 shrink-0" />
              <h4 className="text-xs font-display font-bold text-slate-900 dark:text-white">
                {en
                  ? 'Bulk Pipe (|) Import — Shopee Product Data Hub'
                  : 'Import / Paste Massal Format Pipa (|) — Pusat Data Produk Shopee'}
              </h4>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
              {en
                ? `7 Columns: url_shopee (required: shopee.co.id / s.shopee.co.id / shope.ee) | judul (required) | deskripsi_singkat | url_gambar (optional, empty = Link Callout) | tag_target (comma-separated) | teks_cta (optional, blank = global: ${rotator.defaultCtaLabel}) | label_badge (optional)`
                : `Urutan 7 Kolom: url_shopee (wajib: shopee.co.id / s.shopee.co.id / shope.ee) | judul (wajib) | deskripsi_singkat | url_gambar (opsional, kosong = Link Callout) | tag_target (pisah koma) | teks_cta (opsional, kosong = global: ${rotator.defaultCtaLabel}) | label_badge (opsional)`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setBulkInput(en ? SAMPLE_BULK_TEXT_EN : SAMPLE_BULK_TEXT_ID)}
              className="px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-950 text-sky-800 dark:text-sky-200 hover:bg-sky-100/70"
            >
              {en ? 'Fill Pipe Sample' : 'Isi Contoh Format (|)'}
            </button>
            {(rotator.items.length > 0 || totalCatalogCount > 0) && (
              <button
                type="button"
                onClick={handleCopyPoolAsPipe}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100"
              >
                <ClipboardCopy className="w-3 h-3" />
                <span>
                  {copiedPipe
                    ? en
                      ? 'Copied!'
                      : 'Tersalin!'
                    : en
                    ? `Export Pool (${totalCatalogCount}) as Pipe (|)`
                    : `Salin Daftar (${totalCatalogCount}) Format (|)`}
                </span>
              </button>
            )}
          </div>
        </div>

        <ShopeeBookmarkletBuilder
          en={en}
          stripTrackingQueryParams={rotator.stripTrackingQueryParams}
          defaultCtaLabel={rotator.defaultCtaLabel}
        />

        <textarea
          rows={5}
          value={bulkInput}
          onChange={(e) => setBulkInput(e.target.value)}
          placeholder={
            en
              ? 'https://shopee.co.id/Product-i.123.456 | Product Title | Short 1-2 sentence description | https://...image.jpg | laptop, work | Check Price on Shopee | Editor Pick'
              : 'https://shopee.co.id/Nama-Produk-i.123456.7890123 | Judul Produk | Deskripsi singkat 1-2 kalimat | https://...gambar.jpg | produktivitas, laptop | Cek Harga di Shopee | Pilihan'
          }
          className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        />

        {bulkPreview && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium">
            <span className="text-emerald-700 dark:text-emerald-300">
              ✓ {bulkPreview.items.length}{' '}
              {en ? 'valid rows' : 'baris valid'} ({bulkPreview.autoWrappedCount}{' '}
              {en ? 'auto-wrap an_redir' : 'auto-wrap an_redir'})
            </span>
            {bulkPreview.warnings.length > 0 && (
              <span className="text-amber-700 dark:text-amber-300">
                ⚠ {bulkPreview.warnings.length}{' '}
                {en ? 'row notices' : 'catatan baris'}
              </span>
            )}
            {bulkPreview.skipped.length > 0 && (
              <span className="text-red-700 dark:text-red-300">
                ✕ {bulkPreview.skipped.length}{' '}
                {en ? 'problematic rows skipped' : 'baris bermasalah dilewati'}
              </span>
            )}
          </div>
        )}

        {activeProblemList.length > 0 && (
          <div className="rounded-lg border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/35 p-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-red-800 dark:text-red-200">
                {en
                  ? `Problematic Rows (${activeProblemList.length}):`
                  : `Daftar Peringatan Baris Bermasalah (${activeProblemList.length}):`}
              </span>
              {!bulkPreview && lastImportProblems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setLastImportProblems([])}
                  className="text-[10px] font-semibold text-red-700 dark:text-red-300 underline"
                >
                  {en ? 'Dismiss' : 'Tutup'}
                </button>
              )}
            </div>
            <ul className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-red-700 dark:text-red-300 font-mono">
              {activeProblemList.map((prob, pIdx) => (
                <li key={`${prob.line}-${pIdx}`}>
                  {en ? 'Line' : 'Baris'} {prob.line}: {prob.reason} — <span className="opacity-75">{prob.raw}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!bulkPreview || bulkPreview.items.length === 0 || d1Catalog.mutating}
              onClick={() => handleBulkImport('append')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg bg-sky-600 hover:bg-sky-700 text-white disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {d1Catalog.mutating
                  ? en
                    ? 'Saving to D1...'
                    : 'Menyimpan ke D1...'
                  : en
                  ? 'Append to Product Pool'
                  : 'Tambahkan ke Daftar Produk'}
              </span>
            </button>
            <button
              type="button"
              disabled={!bulkPreview || bulkPreview.items.length === 0 || d1Catalog.mutating}
              onClick={() => handleBulkImport('replace')}
              className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40"
            >
              {en ? 'Replace Entire Pool' : 'Ganti Semua Daftar'}
            </button>
          </div>

          {bulkFeedback && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{bulkFeedback}</span>
            </span>
          )}
        </div>
      </div>

      {/* 4. DAFTAR ITEM PRODUK SHOPEE DI POOL */}
      <div className="rounded-xl border border-teal-200/90 dark:border-teal-800/60 bg-teal-50/70 dark:bg-teal-950/20 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-teal-700 dark:text-teal-300 shrink-0" />
            <h4 className="text-xs font-display font-bold text-slate-900 dark:text-white">
              {isD1CatalogMode
                ? en
                  ? `Shopee Product Catalog (D1: ${totalCatalogCount}/${maxCatalogCapacity} · Hot Pool ${d1Catalog.hotPoolCount}/70)`
                  : `Pusat Data Produk Shopee (D1: ${totalCatalogCount}/${maxCatalogCapacity} · Hot Pool ${d1Catalog.hotPoolCount}/70)`
                : en
                ? `Shopee Product Pool (${totalCatalogCount}/${maxCatalogCapacity})`
                : `Pusat Data Produk Shopee (${totalCatalogCount}/${maxCatalogCapacity})`}
            </h4>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder={en ? 'Filter products or tags...' : 'Cari judul, URL, atau tag...'}
                className="pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-48"
              />
            </div>

            <button
              type="button"
              disabled={d1Catalog.mutating}
              onClick={handleAddSingleBlankItem}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-950 text-teal-800 dark:text-teal-200 hover:bg-teal-100/70 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{en ? 'Add Item' : 'Tambah Satuan'}</span>
            </button>

            {totalCatalogCount > 0 && (
              <button
                type="button"
                disabled={d1Catalog.mutating}
                onClick={handleClearAllItems}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 bg-white dark:bg-slate-950 text-red-700 dark:text-red-300 hover:bg-red-50 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{en ? 'Clear All' : 'Kosongkan'}</span>
              </button>
            )}
          </div>
        </div>

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-slate-950/70 rounded-lg border border-teal-200/70 dark:border-teal-800/50 px-3 py-1.5">
            <span>
              {en
                ? `Page ${safeItemPage} of ${totalPages} (${totalFilteredCount} matching products, ${ITEMS_PER_PAGE}/page)`
                : `Halaman ${safeItemPage} dari ${totalPages} (${totalFilteredCount} produk ditemukan, ${ITEMS_PER_PAGE}/halaman)`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safeItemPage <= 1 || d1Catalog.loading}
                onClick={() => setItemPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>{en ? 'Prev' : 'Seb'}</span>
              </button>
              <button
                type="button"
                disabled={safeItemPage >= totalPages || d1Catalog.loading}
                onClick={() => setItemPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 disabled:opacity-40"
              >
                <span>{en ? 'Next' : 'Ses'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {isD1CatalogMode && d1Catalog.loading && pagedItems.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
            {en ? 'Loading D1 Shopee catalog...' : 'Memuat katalog produk Shopee dari D1...'}
          </p>
        ) : totalCatalogCount === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {en
              ? 'No Shopee products yet. Use Bulk Pipe Import above or click "Add Item" to start.'
              : 'Belum ada produk Shopee. Gunakan Import Format Pipa (|) di atas atau klik "Tambah Satuan".'}
          </p>
        ) : pagedItems.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
            {en
              ? 'No products match your search query.'
              : 'Tidak ada produk yang cocok dengan kata kunci pencarian.'}
          </p>
        ) : (
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto pr-1">
            {pagedItems.map((item, idx) => {
              const displayNumber =
                item.catalogIndex && item.catalogIndex >= 1
                  ? item.catalogIndex
                  : (safeItemPage - 1) * ITEMS_PER_PAGE + idx + 1;
              const urlInfo = analyzeShopeeUrl(
                item.productUrl,
                rotator.stripTrackingQueryParams
              );
              const handleBlurCommit = () => {
                if (isD1CatalogMode) {
                  void commitD1ItemPatch(item);
                } else {
                  updateRotator({}, true);
                }
              };
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3.5 space-y-2.5 bg-white dark:bg-slate-950 ${
                    item.enabled
                      ? 'border-slate-200 dark:border-slate-800'
                      : 'border-slate-200/70 dark:border-slate-800/60 opacity-65'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={item.enabled}
                          onChange={(e) =>
                            handleUpdateItem(item.id, { enabled: e.target.checked }, true)
                          }
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                        <span>#{displayNumber}</span>
                      </label>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
                          urlInfo.canWrapAnRedir
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : urlInfo.kind === 'shortlink'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300'
                        }`}
                      >
                        <Link2 className="w-3 h-3" />
                        <span>
                          {urlInfo.canWrapAnRedir
                            ? 'Auto an_redir'
                            : urlInfo.kind === 'shortlink'
                            ? 'Shortlink'
                            : en
                            ? 'Invalid Domain'
                            : 'Domain Non-Shopee'}
                        </span>
                      </span>

                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(item.isFallbackGlobal)}
                          onChange={(e) =>
                            handleUpdateItem(
                              item.id,
                              { isFallbackGlobal: e.target.checked },
                              true
                            )
                          }
                          className="rounded border-slate-300 dark:border-slate-700"
                        />
                        <span>
                          {en ? 'Global Fallback (is_fallback_global)' : 'Cadangan Global'}
                        </span>
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewItemId(item.id)}
                        className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 hover:underline"
                      >
                        {en ? 'Preview' : 'Pratinjau'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteItem(item.id)}
                        aria-label={en ? 'Delete product' : 'Hapus produk'}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                    <div className="md:col-span-6">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en ? 'Shopee URL (url_shopee)' : 'URL Shopee (url_shopee)'}
                      </label>
                      <input
                        type="text"
                        value={item.productUrl}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { productUrl: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en ? 'Product Title (judul)' : 'Judul Produk (judul)'}
                      </label>
                      <input
                        type="text"
                        value={item.title}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { title: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en ? 'Short Description (deskripsi_singkat)' : 'Deskripsi Singkat (1–2 kalimat)'}
                      </label>
                      <input
                        type="text"
                        value={item.description}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { description: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        placeholder={en ? '1-2 concise sentences...' : 'Deskripsi singkat 1-2 kalimat...'}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-6">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en
                          ? 'Image URL (url_gambar — blank = Link Callout)'
                          : 'URL Gambar (kosong = Link / Callout Ringan)'}
                      </label>
                      <input
                        type="text"
                        value={item.imageUrl}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { imageUrl: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        placeholder="https://..."
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-5">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en ? 'Target Tags (tag_target)' : 'Tag Target (pisah koma)'}
                      </label>
                      <input
                        type="text"
                        value={item.targetTags.join(', ')}
                        onChange={(e) =>
                          handleUpdateItem(item.id, {
                            targetTags: normalizeTagList(e.target.value),
                          })
                        }
                        onBlur={handleBlurCommit}
                        placeholder="produktivitas, laptop, kerja"
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en
                          ? 'CTA Label (teks_cta, blank = global)'
                          : 'Teks CTA (teks_cta, kosong = global)'}
                      </label>
                      <input
                        type="text"
                        value={item.ctaLabel}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { ctaLabel: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        placeholder={rotator.defaultCtaLabel}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        {en ? 'Transparency Label (label_badge)' : 'Label Badge (kosong = global)'}
                      </label>
                      <input
                        type="text"
                        value={item.badge || ''}
                        onChange={(e) =>
                          handleUpdateItem(item.id, { badge: e.target.value })
                        }
                        onBlur={handleBlurCommit}
                        placeholder={rotator.defaultTransparencyLabel}
                        className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. PENGECUALIAN ARTIKEL & TAG (OPT-OUT) */}
      <div className="rounded-xl border border-rose-200/90 dark:border-rose-800/60 bg-rose-50/75 dark:bg-rose-950/20 p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <Ban className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-display font-bold text-slate-900 dark:text-white">
              {en
                ? `Fast Opt-Out Gate & Exclusions (Published ≥ ${rotator.minPublicWords} Words Only)`
                : `Gerbang Awal Cepat & Pengecualian Artikel (Hanya Published ≥ ${rotator.minPublicWords} Kata)`}
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
              {en
                ? `Drafts, articles below ${rotator.minPublicWords} public words, locked/widget-only posts, excluded tags, and opted-out articles return null before scoring.`
                : `Draft, artikel < ${rotator.minPublicWords} kata, artikel yang hanya berisi blok terkunci/widget, tag pengecualian global, dan artikel bertanda "Kecualikan dari rotasi Shopee Affiliate" otomatis dilewati sebelum memproses produk.`}
            </p>
          </div>
        </div>

        <div>
          <label
            htmlFor="shopee-excluded-tags"
            className="block text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1"
          >
            {en
              ? 'Global Excluded Tags (comma-separated)'
              : 'Tag Pengecualian Global (pisahkan dengan koma)'}
          </label>
          <input
            id="shopee-excluded-tags"
            type="text"
            value={excludedTagsInput}
            onChange={(e) => setExcludedTagsInput(e.target.value)}
            onBlur={() => {
              const parsedTags = normalizeTagList(excludedTagsInput);
              setExcludedTagsInput(parsedTags.join(', '));
              updateRotator({ excludedTags: parsedTags }, true);
            }}
            placeholder="kebijakan, edukasi-anak, opini-sensitif"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
          />
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {en
                ? `Exclude Specific Published Articles (${rotator.excludedSlugs.length} excluded)`
                : `Kecualikan Artikel Terbit Tertentu (${rotator.excludedSlugs.length} dikecualikan)`}
            </span>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={articleSearch}
                onChange={(e) => setArticleSearch(e.target.value)}
                placeholder={en ? 'Search article title or slug...' : 'Cari judul atau slug artikel...'}
                className="pl-8 pr-2.5 py-1 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-56"
              />
            </div>
          </div>

          {publishedNotes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {en ? 'No published articles yet.' : 'Belum ada artikel yang terbit.'}
            </p>
          ) : (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredPublishedNotes.map((n) => {
                const isExcludedSlug = rotator.excludedSlugs.includes(n.slug.toLowerCase());
                const gateEntry = eligibilityMap.map.get(n.slug);
                const liveGate = gateEntry?.live;
                const contentGate = gateEntry?.content;
                const wordCnt = contentGate?.publicWordCount ?? 0;

                const statusBadge = isExcludedSlug
                  ? en
                    ? 'Excluded Slug'
                    : 'Dikecualikan'
                  : contentGate?.reason === 'article-override-hide'
                  ? en
                    ? 'Editor Opt-Out'
                    : 'Opt-Out Editor'
                  : contentGate?.reason === 'excluded-tag'
                  ? en
                    ? 'Excluded Tag'
                    : 'Tag Pengecualian'
                  : contentGate?.reason === 'below-min-words'
                  ? `< ${rotator.minPublicWords} ${en ? 'words' : 'kata'} (${wordCnt})`
                  : liveGate?.reason === 'disabled'
                  ? `${en ? 'Content OK' : 'Konten OK'} (${wordCnt}) · ${en ? 'Off' : 'Nonaktif'}`
                  : liveGate?.reason === 'no-active-items'
                  ? `${en ? 'Content OK' : 'Konten OK'} (${wordCnt}) · ${en ? 'No Items' : '0 Produk'}`
                  : liveGate?.reason === 'missing-affiliate-id'
                  ? `${en ? 'Content OK' : 'Konten OK'} (${wordCnt}) · ${en ? 'No Aff ID' : 'Tanpa ID'}`
                  : `${en ? 'Eligible' : 'Siap'} (${wordCnt} ${en ? 'w' : 'kata'})`;

                const isBlocked =
                  isExcludedSlug ||
                  contentGate?.reason === 'article-override-hide' ||
                  contentGate?.reason === 'excluded-tag' ||
                  contentGate?.reason === 'below-min-words';
                const isWaitingSwitch = !isBlocked && !liveGate?.eligible;

                return (
                  <label
                    key={n.slug}
                    className="flex items-center justify-between gap-3 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-900/60"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={isExcludedSlug}
                        onChange={() => toggleExcludedSlug(n.slug)}
                        className="rounded border-slate-300 dark:border-slate-700 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium text-slate-900 dark:text-slate-100 truncate">
                          {n.title}
                        </span>
                        <span className="block text-[10px] font-mono text-slate-500 truncate">
                          /{n.slug}
                        </span>
                      </span>
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 tabular-nums ${
                        isBlocked
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : isWaitingSwitch
                          ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}
                    >
                      {statusBadge}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
