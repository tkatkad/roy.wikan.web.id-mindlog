import {
  AlertTriangle,
  AlignLeft,
  Bold,
  Calculator,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Code2,
  Copy,
  Cpu,
  Eye,
  FileText,
  Heading2,
  ImagePlus,
  Italic,
  Lock,
  Percent,
  Pilcrow,
  Redo2,
  RotateCcw,
  Save,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Table,
  Trash2,
  Type,
  Undo2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { encryptSecretText } from '../lib/crypto';
import {
  generateHeroSquareCover,
  type HeroCoverResolution,
} from '../lib/heroCoverGenerator';
import { isEnglishLang } from '../lib/i18n';
import { compressImageToWebP } from '../lib/imageCompressor';
import {
  RESERVED_SEO_SLUGS,
  buildLockedBlockMarkup,
  buildShopeeBlockMarkup,
  buildWidgetBlockMarkup,
  calculateReadingTime,
  countLockedBlocks,
  countShopeeBlocks,
  countWidgetBlocks,
  extractMarkdownInsertionTargets,
  extractPublicExcerpt,
  extractPublicImages,
  inspectBodyHeadingsH1,
  isValidSeoSlug,
  isWorthyFeaturedDimension,
  pickBestFeaturedImage,
  renderSafeMarkdownHtml,
  sanitizeBodyHeadingsH1,
  sanitizeSlug,
  slugifyTitle,
  splitContentSegments,
  suggestSmartTagsFromContent,
  type MeasuredImageCandidate,
} from '../lib/markdown';
import {
  DEFAULT_SHOPEE_CTA_EN,
  DEFAULT_SHOPEE_CTA_ID,
  normalizeShopeeRotatorConfig,
  resolveShopeeManualBlockItem,
  selectShopeeProductForPlacement,
} from '../lib/shopeeAffiliate';
import {
  buildShopeeAnglePrompt,
  generateShopeeAnglePresets,
} from '../lib/shopeeAngleHelper';
import {
  buildPocSeoArticleDraft,
  WIDGET_POC_PRESETS,
  type WidgetPocPreset,
} from '../lib/widgetPocPresets';
import {
  cleanAndFormatText,
  detectPasteSource,
  type FormatMode,
  type PasteSourceHint,
} from '../lib/smartPaste';
import type { StorageAdapter } from '../lib/storage/adapter';
import {
  normalizeArticleVisibility,
  resolveArticleVisibility,
} from '../lib/articleVisibility';
import {
  SHORT_SENTENCE_MAX_WORDS,
  computeEditorTextStats,
} from '../lib/textStats';
import type {
  CommentsConfig,
  CoverDisplayMode,
  DevLogConfig,
  Note,
  NoteStatus,
  ShopeeProductItem,
  ShopeeRotatorDisplayMode,
  SiteLanguage,
  VisibilityRuleMode,
} from '../types/note';
import { InteractiveWidgetCard } from './InteractiveWidgetCard';
import { LockedBlockCard } from './LockedBlockCard';
import { ShopeeAffiliateCard } from './ShopeeAffiliateCard';

interface NoteEditorProps {
  initialNote?: Note | null;
  defaultAuthor: string;
  language?: SiteLanguage;
  siteConfig?: DevLogConfig['site'];
  commentsConfig?: CommentsConfig;
  isDark?: boolean;
  storage: StorageAdapter;
  existingTags?: string[];
  onSaveSuccess: (saved: Note) => void;
  onCancel: () => void;
  onStateChange?: (state: { saving: boolean; status: NoteStatus }) => void;
  onRegisterSubmit?: (submitFn: (() => void) | null) => void;
  onOpenStage3Polish?: (draft: { title: string; contentMd: string; slug?: string }) => void;
}

const EDITOR_MODE_STORAGE_KEY = 'devlog_editor_experience_mode';
const AUTO_HERO_COVER_STORAGE_KEY = 'devlog_auto_hero_cover_on_publish';
const HERO_COVER_RES_STORAGE_KEY = 'devlog_hero_cover_resolution';

function probeImageDimensions(url: string, timeoutMs = 1500): Promise<MeasuredImageCandidate | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const finish = (res: MeasuredImageCandidate | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(res);
    };
    const timer = window.setTimeout(() => finish(null), timeoutMs);
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      finish({
        url,
        width: img.naturalWidth || 0,
        height: img.naturalHeight || 0,
      });
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

export function NoteEditor({
  initialNote,
  defaultAuthor,
  language = 'id-ID',
  siteConfig,
  commentsConfig,
  isDark = false,
  storage,
  existingTags = [],
  onSaveSuccess,
  onCancel,
  onStateChange,
  onRegisterSubmit,
  onOpenStage3Polish,
}: NoteEditorProps) {
  const en = isEnglishLang(language);
  const isEditing = Boolean(initialNote);
  const [editorExperienceMode, setEditorExperienceMode] = useState<'newbie' | 'advanced'>(() => {
    if (typeof window === 'undefined') return 'newbie';
    try {
      const savedEditor = window.localStorage.getItem(EDITOR_MODE_STORAGE_KEY);
      if (savedEditor === 'advanced' || savedEditor === 'newbie') return savedEditor;
      return window.localStorage.getItem('devlog_settings_experience_mode') === 'advanced'
        ? 'advanced'
        : 'newbie';
    } catch {
      return 'newbie';
    }
  });

  const [title, setTitle] = useState(initialNote?.title || '');
  const [slug, setSlug] = useState(initialNote?.slug || '');
  const [manualSlug, setManualSlug] = useState(Boolean(initialNote));
  const [status, setStatus] = useState<NoteStatus>(initialNote?.status || 'published');
  const [tags, setTags] = useState<string[]>(initialNote?.tags || []);
  const [tagInput, setTagInput] = useState('');
  const [summary, setSummary] = useState(initialNote?.summary || '');
  const [coverImage, setCoverImage] = useState(initialNote?.coverImage || '');
  const [coverSource, setCoverSource] = useState<'generated' | 'manual' | 'inline' | undefined>(
    initialNote?.coverSource
  );
  const [coverDisplayMode, setCoverDisplayMode] = useState<CoverDisplayMode>(
    initialNote?.coverDisplayMode === 'card-og-only' ? 'card-og-only' : 'poster'
  );
  const [visibilityComments, setVisibilityComments] = useState<VisibilityRuleMode>(
    initialNote?.visibility?.comments || 'inherit'
  );
  const [visibilityToc, setVisibilityToc] = useState<VisibilityRuleMode>(
    initialNote?.visibility?.toc || 'inherit'
  );
  const [visibilityRelated, setVisibilityRelated] = useState<VisibilityRuleMode>(
    initialNote?.visibility?.related || 'inherit'
  );
  const [visibilityAffiliate, setVisibilityAffiliate] = useState<VisibilityRuleMode>(
    initialNote?.visibility?.affiliate || 'inherit'
  );
  const [autoGenerateHeroCover, setAutoGenerateHeroCover] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      return window.localStorage.getItem(AUTO_HERO_COVER_STORAGE_KEY) !== '0';
    } catch {
      return true;
    }
  });
  const [generatingCover, setGeneratingCover] = useState(false);
  const [heroCoverResolution, setHeroCoverResolution] = useState<HeroCoverResolution>(() => {
    if (typeof window === 'undefined') return 720;
    try {
      const saved = Number(window.localStorage.getItem(HERO_COVER_RES_STORAGE_KEY));
      return saved === 540 || saved === 720 || saved === 1080 ? saved : 720;
    } catch {
      return 720;
    }
  });
  const effectiveCoverResolution: HeroCoverResolution =
    editorExperienceMode === 'newbie' ? 720 : heroCoverResolution;
  const [contentMd, setContentMd] = useState(initialNote?.contentMd || '');
  const [historyState, setHistoryState] = useState<{
    entries: Array<{ value: string; selStart: number; selEnd: number }>;
    index: number;
  }>(() => {
    const initial = initialNote?.contentMd || '';
    return {
      entries: [{ value: initial, selStart: initial.length, selEnd: initial.length }],
      index: 0,
    };
  });

  const [editorTab, setEditorTab] = useState<'write' | 'preview'>('write');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'info' | 'error'; text: string } | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<string | null>(null);

  // Banner deteksi otomatis saat user Ctrl+V teks mentah ke editor
  const [pasteHint, setPasteHint] = useState<{
    source: Exclude<PasteSourceHint, 'plain'>;
    rawClip: string;
  } | null>(null);

  // Modal Rapikan Teks (bisa rapikan teks pilihan, seluruh editor, atau teks tempel baru)
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [formatScope, setFormatScope] = useState<'selection' | 'all' | 'insert' | 'replace-clip'>('all');
  const [formatSelectionRange, setFormatSelectionRange] = useState<{ start: number; end: number } | null>(
    null
  );
  const [formatMode, setFormatMode] = useState<FormatMode>('auto');
  const [formatRawText, setFormatRawText] = useState('');
  const [stripWaHeaders, setStripWaHeaders] = useState(true);
  const [unwrapLines, setUnwrapLines] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);

  // Lock Block Modal State
  const [lockModalOpen, setLockModalOpen] = useState(false);
  const [lockHintLabel, setLockHintLabel] = useState(() =>
    isEnglishLang(language) ? 'Locked Section' : 'Bagian Terkunci'
  );
  const [lockPlainText, setLockPlainText] = useState('');
  const [lockPassword, setLockPassword] = useState('');
  const [lockSelectionRange, setLockSelectionRange] = useState<{ start: number; end: number } | null>(
    null
  );
  const [encrypting, setEncrypting] = useState(false);

  // Interactive Widget Modal State (Opsi 1: Sandboxed Widget Block)
  const [widgetModalOpen, setWidgetModalOpen] = useState(false);
  const [widgetTitle, setWidgetTitle] = useState(() =>
    isEnglishLang(language) ? WIDGET_POC_PRESETS[0].titleEn : WIDGET_POC_PRESETS[0].titleId
  );
  const [widgetHeight, setWidgetHeight] = useState<number>(WIDGET_POC_PRESETS[0].height);
  const [widgetSchemaType, setWidgetSchemaType] = useState<string>(WIDGET_POC_PRESETS[0].schemaType);
  const [widgetCode, setWidgetCode] = useState<string>(WIDGET_POC_PRESETS[0].code);
  const [selectedPocId, setSelectedPocId] = useState<WidgetPocPreset['id']>(
    WIDGET_POC_PRESETS[0].id
  );
  const [widgetBlockId, setWidgetBlockId] = useState<string>(
    WIDGET_POC_PRESETS[0].blockId || `${WIDGET_POC_PRESETS[0].id}-poc`
  );
  const [widgetSelectionRange, setWidgetSelectionRange] = useState<{
    start: number;
    end: number;
  } | null>(null);

  // Manual Shopee Affiliate Insertion Modal State (___sh___ & :::sh{...}:::)
  const [shopeeModalOpen, setShopeeModalOpen] = useState(false);
  const [shopeeBlockSyntax, setShopeeBlockSyntax] = useState<'simple' | 'structured'>('simple');
  const [shopeeBlockProductId, setShopeeBlockProductId] = useState<string>('auto');
  const [shopeeBlockMode, setShopeeBlockMode] = useState<ShopeeRotatorDisplayMode>('auto');
  const [shopeeBlockHook, setShopeeBlockHook] = useState('');
  const [shopeeBlockTitle, setShopeeBlockTitle] = useState('');
  const [shopeeBlockDesc, setShopeeBlockDesc] = useState('');
  const [shopeeBlockCta, setShopeeBlockCta] = useState('');
  const [shopeeBlockBadge, setShopeeBlockBadge] = useState('');
  const [shopeeSelectionRange, setShopeeSelectionRange] = useState<{
    start: number;
    end: number;
  } | null>(null);
  const [shopeeInsertTargetKey, setShopeeInsertTargetKey] = useState<string>('cursor');
  const [shopeeAutoFallbackHook, setShopeeAutoFallbackHook] = useState<boolean>(true);
  const [shopeePromptCopied, setShopeePromptCopied] = useState(false);
  const [d1CatalogExtraItems, setD1CatalogExtraItems] = useState<ShopeeProductItem[] | null>(null);
  const [loadingD1CatalogExtra, setLoadingD1CatalogExtra] = useState(false);

  const formRef = useRef<HTMLFormElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadedDimensionsRef = useRef<Map<string, { width: number; height: number }>>(new Map());
  const initialSavedCoverRef = useRef<string>(initialNote?.coverImage?.trim() || '');
  const sessionUploadedCoversRef = useRef<Set<string>>(new Set());
  const pendingRetireCoversRef = useRef<Set<string>>(new Set());
  const typingBurstRef = useRef<{ time: number; mode: 'insert' | 'delete' }>({
    time: 0,
    mode: 'insert',
  });

  useEffect(() => {
    onStateChange?.({ saving, status });
  }, [saving, status, onStateChange]);

  useEffect(() => {
    if (!onRegisterSubmit) return;
    onRegisterSubmit(() => {
      formRef.current?.requestSubmit();
    });
    return () => {
      onRegisterSubmit(null);
    };
  }, [onRegisterSubmit]);

  const handleSetEditorExperienceMode = (nextMode: 'newbie' | 'advanced') => {
    setEditorExperienceMode(nextMode);
    try {
      window.localStorage.setItem(EDITOR_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignore
    }
    if (nextMode === 'advanced') {
      if (!slug.trim() && title.trim()) {
        setSlug(slugifyTitle(title));
      }
      if (tags.length === 0 && (title.trim() || contentMd.trim())) {
        setTags(suggestSmartTagsFromContent(title, contentMd, 3, existingTags, en));
      }
    }
  };

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!manualSlug) {
      setSlug(slugifyTitle(val));
    }
  };

  const addTag = (raw: string) => {
    const clean = raw
      .split(',')
      .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'))
      .filter(Boolean);
    if (clean.length === 0) return;
    setTags((prev) => Array.from(new Set([...prev, ...clean])));
    setTagInput('');
  };

  const canUndo = historyState.index > 0;
  const canRedo = historyState.index < historyState.entries.length - 1;

  const commitContentChange = (
    nextValue: string,
    selStart = nextValue.length,
    selEnd = selStart,
    options?: { discrete?: boolean; insertedNewline?: boolean }
  ) => {
    setContentMd(nextValue);

    const now = Date.now();
    const isDiscrete = options?.discrete ?? false;

    setHistoryState((prev) => {
      const currentEntry = prev.entries[prev.index];
      if (currentEntry && currentEntry.value === nextValue) {
        return prev;
      }

      const prevLen = currentEntry ? currentEntry.value.length : 0;
      const mode: 'insert' | 'delete' = nextValue.length >= prevLen ? 'insert' : 'delete';
      const deltaLen = Math.abs(nextValue.length - prevLen);

      const canCoalesce =
        !isDiscrete &&
        !options?.insertedNewline &&
        prev.index > 0 &&
        prev.index === prev.entries.length - 1 &&
        deltaLen <= 2 &&
        mode === typingBurstRef.current.mode &&
        now - typingBurstRef.current.time < 650;

      if (canCoalesce) {
        typingBurstRef.current = { time: now, mode };
        const updatedEntries = [...prev.entries];
        updatedEntries[prev.index] = { value: nextValue, selStart, selEnd };
        return { entries: updatedEntries, index: prev.index };
      }

      typingBurstRef.current = isDiscrete ? { time: 0, mode: 'insert' } : { time: now, mode };
      const sliced = prev.entries.slice(0, prev.index + 1);
      sliced.push({ value: nextValue, selStart, selEnd });
      const MAX_HISTORY = 100;
      const entries = sliced.length > MAX_HISTORY ? sliced.slice(sliced.length - MAX_HISTORY) : sliced;
      return {
        entries,
        index: entries.length - 1,
      };
    });
  };

  const restoreTextareaSelection = (selStart: number, selEnd: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const clampedStart = Math.max(0, Math.min(selStart, el.value.length));
      const clampedEnd = Math.max(0, Math.min(selEnd, el.value.length));
      el.setSelectionRange(clampedStart, clampedEnd);
    });
  };

  const handleEditorUndo = () => {
    if (historyState.index <= 0) return;
    const nextIndex = historyState.index - 1;
    const target = historyState.entries[nextIndex];
    if (!target) return;
    typingBurstRef.current = { time: 0, mode: 'insert' };
    setHistoryState((prev) => ({ ...prev, index: nextIndex }));
    setContentMd(target.value);
    setUndoSnapshot(null);
    restoreTextareaSelection(target.selStart, target.selEnd);
  };

  const handleEditorRedo = () => {
    if (historyState.index >= historyState.entries.length - 1) return;
    const nextIndex = historyState.index + 1;
    const target = historyState.entries[nextIndex];
    if (!target) return;
    typingBurstRef.current = { time: 0, mode: 'insert' };
    setHistoryState((prev) => ({ ...prev, index: nextIndex }));
    setContentMd(target.value);
    restoreTextareaSelection(target.selStart, target.selEnd);
  };

  const insertAtCursor = (snippet: string, replaceRange?: { start: number; end: number }) => {
    const el = textareaRef.current;
    if (!el) {
      const next = contentMd ? `${contentMd}\n${snippet}` : snippet;
      commitContentChange(next, next.length, next.length, { discrete: true });
      return;
    }
    const start = replaceRange ? replaceRange.start : el.selectionStart;
    const end = replaceRange ? replaceRange.end : el.selectionEnd;
    const next = contentMd.slice(0, start) + snippet + contentMd.slice(end);
    const pos = start + snippet.length;
    commitContentChange(next, pos, pos, { discrete: true });
    restoreTextareaSelection(pos, pos);
  };

  const wrapSelection = (before: string, after: string, fallbackText: string) => {
    const el = textareaRef.current;
    if (!el) {
      insertAtCursor(`${before}${fallbackText}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = contentMd.slice(start, end) || fallbackText;
    insertAtCursor(`${before}${selected}${after}`, { start, end });
  };

  const handleOpenLockModal = () => {
    const el = textareaRef.current;
    if (el) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = contentMd.slice(start, end);
      setLockSelectionRange({ start, end });
      setLockPlainText(selected);
    } else {
      setLockSelectionRange(null);
      setLockPlainText('');
    }
    setLockHintLabel(en ? 'Locked Section' : 'Bagian Terkunci');
    setLockPassword('');
    setLockModalOpen(true);
  };

  const handleInsertEncryptedBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!lockPlainText.trim()) {
      setFeedback({
        type: 'error',
        text: en
          ? 'Secret text content to lock cannot be empty.'
          : 'Isi teks rahasia yang ingin dikunci tidak boleh kosong.',
      });
      return;
    }
    if (lockPassword.length < 4) {
      setFeedback({
        type: 'error',
        text: en
          ? 'Lock password must be at least 4 characters.'
          : 'Password gembok minimal 4 karakter.',
      });
      return;
    }

    setEncrypting(true);
    try {
      const encrypted = await encryptSecretText(lockPlainText, lockPassword, en);
      const id = `sec-${Date.now().toString(36)}`;
      const markup = `\n${buildLockedBlockMarkup(id, lockHintLabel, encrypted, en)}\n`;
      insertAtCursor(markup, lockSelectionRange || undefined);
      setLockModalOpen(false);
      setLockPlainText('');
      setLockPassword('');
      setFeedback({
        type: 'info',
        text: en
          ? 'Block encrypted with AES-GCM 256-bit and inserted into your note.'
          : 'Blok berhasil dienkripsi dengan AES-GCM 256-bit dan disisipkan ke catatan.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : en ? 'Failed to encrypt text.' : 'Gagal mengenkripsi teks.',
      });
    } finally {
      setEncrypting(false);
    }
  };

  const handleOpenWidgetModal = () => {
    const el = textareaRef.current;
    if (el) {
      setWidgetSelectionRange({ start: el.selectionStart, end: el.selectionEnd });
    } else {
      setWidgetSelectionRange(null);
    }
    setWidgetModalOpen(true);
  };

  const handleLoadWidgetPreset = (preset: WidgetPocPreset) => {
    setSelectedPocId(preset.id);
    setWidgetBlockId(preset.blockId || `${preset.id}-poc`);
    setWidgetTitle(en ? preset.titleEn : preset.titleId);
    setWidgetHeight(preset.height);
    setWidgetSchemaType(preset.schemaType);
    setWidgetCode(preset.code);
  };

  const handleInsertWidgetBlock = () => {
    if (!widgetCode.trim()) {
      setFeedback({
        type: 'error',
        text: en
          ? 'Widget HTML/CSS/JS code cannot be empty.'
          : 'Kode HTML/CSS/JS widget tidak boleh kosong.',
      });
      return;
    }
    const markup = `\n${buildWidgetBlockMarkup({
      id: widgetBlockId,
      title: widgetTitle,
      height: widgetHeight,
      schemaType: widgetSchemaType,
      htmlCode: widgetCode,
      en,
    })}\n`;
    insertAtCursor(markup, widgetSelectionRange || undefined);
    setWidgetModalOpen(false);
    setFeedback({
      type: 'info',
      text: en
        ? 'Sandboxed interactive widget inserted. Switch to Preview tab to test it live.'
        : 'Blok widget interaktif terisolasi disisipkan. Buka tab Pratinjau untuk mengujinya langsung.',
    });
  };

  const handleLoadFullPocSeoArticle = (preset: WidgetPocPreset) => {
    const draft = buildPocSeoArticleDraft(preset, en);
    setTitle(draft.title);
    if (!manualSlug) {
      setSlug(slugifyTitle(draft.title));
    }
    if (tags.length === 0) {
      setTags(draft.tags);
    }
    commitContentChange(draft.contentMd, 0, 0, { discrete: true });
    setWidgetModalOpen(false);
    setEditorTab('preview');
    setFeedback({
      type: 'info',
      text: en
        ? 'Loaded complete SEO + AdSense PoC article with live interactive tool. Try changing inputs or downloading the .xlsx file right here!'
        : 'Artikel PoC SEO + AdSense lengkap beserta alat interaktif dimuat. Coba ubah angka atau klik download .xlsx langsung di Pratinjau ini!',
    });
  };

  const normalizedShopeeRotator = useMemo(() => {
    const base = normalizeShopeeRotatorConfig(siteConfig?.shopeeRotator, siteConfig?.baseUrl);
    if (!d1CatalogExtraItems || d1CatalogExtraItems.length === 0) {
      return base;
    }
    const mergedMap = new Map<string, ShopeeProductItem>();
    for (const it of d1CatalogExtraItems) mergedMap.set(it.id, it);
    for (const it of base.items) {
      if (!mergedMap.has(it.id)) mergedMap.set(it.id, it);
    }
    return {
      ...base,
      items: Array.from(mergedMap.values()),
    };
  }, [siteConfig?.shopeeRotator, siteConfig?.baseUrl, d1CatalogExtraItems]);

  const activeShopeePool = useMemo(
    () => normalizedShopeeRotator.items.filter((it) => it.enabled && Boolean(it.productUrl)),
    [normalizedShopeeRotator.items]
  );

  const resolvePreviewShopeeProduct = (preferredId?: string): ShopeeProductItem => {
    if (preferredId && preferredId !== 'auto') {
      const resolved =
        resolveShopeeManualBlockItem(normalizedShopeeRotator, preferredId) ||
        normalizedShopeeRotator.items.find((it) => it.id === preferredId);
      if (resolved) return resolved;
    }
    if (activeShopeePool.length > 0) {
      const autoPicked = selectShopeeProductForPlacement(
        normalizedShopeeRotator,
        {
          slug: slug || 'preview-draft',
          title,
          tags,
          contentMd,
        },
        { placement: 'mid', advancePointer: false }
      );
      if (autoPicked) return autoPicked;
      return activeShopeePool[0];
    }
    return {
      id: 'sample-shopee',
      enabled: true,
      productUrl: 'https://shopee.co.id/Produk-Contoh-Shopee-i.123456.7890123',
      title: en ? 'Sample Shopee Product (Add items in Menu 9)' : 'Contoh Produk Shopee (Tambah produk di Menu 9)',
      description: en
        ? 'Add Shopee products in Menu 9 (Shopee Affiliate) to pick real items here.'
        : 'Tambahkan produk di Menu 9 (Shopee Affiliate) agar bisa dipilih langsung di sini.',
      imageUrl: '',
      targetTags: tags.slice(0, 3),
      ctaLabel:
        normalizedShopeeRotator.defaultCtaLabel ||
        (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID),
      badge: '',
      isFallbackGlobal: true,
    };
  };

  const selectedShopeeBaseProduct = useMemo(
    () => resolvePreviewShopeeProduct(shopeeBlockProductId),
    [shopeeBlockProductId, activeShopeePool, normalizedShopeeRotator, slug, title, tags, contentMd, en]
  );

  const shopeeAnglePresets = useMemo(
    () =>
      generateShopeeAnglePresets({
        articleTitle: title,
        articleTags: tags,
        product: selectedShopeeBaseProduct,
        en,
      }),
    [title, tags, selectedShopeeBaseProduct, en]
  );

  const shopeePreviewResolvedItem: ShopeeProductItem = useMemo(
    () => ({
      ...selectedShopeeBaseProduct,
      title: shopeeBlockTitle.trim() || selectedShopeeBaseProduct.title,
      description:
        shopeeBlockDesc.trim() !== ''
          ? shopeeBlockDesc.trim()
          : selectedShopeeBaseProduct.description,
      ctaLabel: shopeeBlockCta.trim() || selectedShopeeBaseProduct.ctaLabel,
      badge:
        shopeeBlockBadge.trim() !== ''
          ? shopeeBlockBadge.trim()
          : selectedShopeeBaseProduct.badge,
    }),
    [
      selectedShopeeBaseProduct,
      shopeeBlockTitle,
      shopeeBlockDesc,
      shopeeBlockCta,
      shopeeBlockBadge,
    ]
  );

  const markdownInsertionTargets = useMemo(
    () => extractMarkdownInsertionTargets(contentMd, en),
    [contentMd, en]
  );

  const selectedShopeeInsertionTarget = useMemo(() => {
    if (shopeeInsertTargetKey === 'cursor') return null;
    return markdownInsertionTargets.find((t) => t.key === shopeeInsertTargetKey) || null;
  }, [shopeeInsertTargetKey, markdownInsertionTargets]);

  const effectiveShopeeHook = useMemo(() => {
    const manualHook = shopeeBlockHook.trim();
    if (manualHook) return manualHook;
    if (shopeeAutoFallbackHook) {
      return shopeeAnglePresets[0]?.hook || '';
    }
    return '';
  }, [shopeeBlockHook, shopeeAutoFallbackHook, shopeeAnglePresets]);

  const handleOpenShopeeModal = () => {
    const el = textareaRef.current;
    let selectedHook = '';
    if (el) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      setShopeeSelectionRange({ start, end });
      const selectedText = contentMd.slice(start, end).replace(/\s+/g, ' ').trim();
      if (selectedText && selectedText.length <= 240) {
        selectedHook = selectedText;
      }
    } else {
      setShopeeSelectionRange(null);
    }
    setShopeeBlockProductId((prev) =>
      prev !== 'auto' && activeShopeePool.some((it) => it.id === prev) ? prev : 'auto'
    );
    setShopeeInsertTargetKey('cursor');
    setShopeeBlockMode('auto');
    setShopeeBlockHook(selectedHook);
    setShopeeBlockTitle('');
    setShopeeBlockDesc('');
    setShopeeBlockCta('');
    setShopeeBlockBadge('');
    setShopeePromptCopied(false);
    setShopeeModalOpen(true);

    if (
      storage.hasD1AdminSession &&
      (normalizedShopeeRotator.catalogTotal ?? 0) > normalizedShopeeRotator.items.length &&
      !d1CatalogExtraItems &&
      !loadingD1CatalogExtra
    ) {
      setLoadingD1CatalogExtra(true);
      storage
        .listShopeeProductsD1({ page: 1, limit: 250 })
        .then((res) => {
          if (res.items.length > 0) {
            setD1CatalogExtraItems(res.items);
          }
        })
        .catch(() => {
          // fallback ke Hot Pool 70
        })
        .finally(() => {
          setLoadingD1CatalogExtra(false);
        });
    }
  };

  const shopeeSelectedNumberRef = useMemo(() => {
    if (!shopeeBlockProductId || shopeeBlockProductId === 'auto') return undefined;
    const idx = normalizedShopeeRotator.items.findIndex((it) => it.id === shopeeBlockProductId);
    if (idx < 0) return shopeeBlockProductId;
    const matchedItem = normalizedShopeeRotator.items[idx];
    return `#${matchedItem?.catalogIndex || idx + 1}`;
  }, [shopeeBlockProductId, normalizedShopeeRotator.items]);

  const generatedShopeeMarkup = useMemo(
    () =>
      buildShopeeBlockMarkup({
        id: shopeeBlockProductId === 'auto' ? undefined : shopeeBlockProductId,
        simpleId: shopeeSelectedNumberRef,
        syntax: shopeeBlockSyntax,
        mode: shopeeBlockMode,
        hook: effectiveShopeeHook,
        title: shopeeBlockTitle,
        desc: shopeeBlockDesc,
        cta: shopeeBlockCta,
        badge: shopeeBlockBadge,
      }),
    [
      shopeeBlockProductId,
      shopeeSelectedNumberRef,
      shopeeBlockSyntax,
      shopeeBlockMode,
      effectiveShopeeHook,
      shopeeBlockTitle,
      shopeeBlockDesc,
      shopeeBlockCta,
      shopeeBlockBadge,
    ]
  );

  const handleInsertShopeeBlock = () => {
    if (selectedShopeeInsertionTarget) {
      const offset = Math.max(
        0,
        Math.min(selectedShopeeInsertionTarget.offset, contentMd.length)
      );
      const beforeClean = contentMd.slice(0, offset).replace(/\n+$/, '');
      const afterClean = contentMd.slice(offset).replace(/^\n+/, '');
      const prefixSep = beforeClean ? '\n\n' : '';
      const suffixSep = afterClean ? '\n\n' : '\n';
      const nextContent = `${beforeClean}${prefixSep}${generatedShopeeMarkup}${suffixSep}${afterClean}`;
      const caretStart = beforeClean.length + prefixSep.length;
      const caretEnd = caretStart + generatedShopeeMarkup.length;
      commitContentChange(nextContent, caretStart, caretEnd, { discrete: true });
      restoreTextareaSelection(caretStart, caretEnd);
      setShopeeModalOpen(false);
      setFeedback({
        type: 'info',
        text: en
          ? `Inserted Shopee Affiliate block at "${selectedShopeeInsertionTarget.label}". Automatic mid-article rotation is paused to avoid duplicates.`
          : `Blok afiliasi disisipkan pada "${selectedShopeeInsertionTarget.label}". Slot mid otomatis dinonaktifkan agar tidak tampil ganda.`,
      });
      return;
    }

    const markup = `\n${generatedShopeeMarkup}\n`;
    insertAtCursor(markup, shopeeSelectionRange || undefined);
    setShopeeModalOpen(false);
    setFeedback({
      type: 'info',
      text: en
        ? 'Manual Shopee Affiliate block inserted at cursor. Automatic mid-article rotation is automatically suppressed on this post to prevent duplicates.'
        : 'Blok Shopee Affiliate manual disisipkan di posisi kursor. Slot mid otomatis akan dinonaktifkan pada artikel ini agar tidak tampil ganda.',
    });
  };

  const handleCopyShopeeAnglePrompt = async () => {
    const prompt = buildShopeeAnglePrompt({
      articleTitle: title,
      articleTags: tags,
      articleExcerpt: summary.trim() || extractPublicExcerpt(contentMd, 260),
      product: selectedShopeeBaseProduct,
      en,
    });
    try {
      await navigator.clipboard.writeText(prompt);
      setShopeePromptCopied(true);
      window.setTimeout(() => setShopeePromptCopied(false), 2600);
    } catch {
      // ignore
    }
  };

  const liveFormatResult = useMemo(
    () =>
      cleanAndFormatText(formatRawText, formatMode, {
        stripWaHeaders,
        unwrapLines,
        en,
      }),
    [formatRawText, formatMode, stripWaHeaders, unwrapLines, en]
  );

  const handleOpenFormatModal = (prefillClip?: string) => {
    setClipboardNotice(null);
    const el = textareaRef.current;

    if (typeof prefillClip === 'string') {
      setFormatScope('replace-clip');
      setFormatSelectionRange(null);
      setFormatRawText(prefillClip);
      const detected = detectPasteSource(prefillClip);
      setFormatMode(detected === 'whatsapp' ? 'whatsapp' : detected === 'ai' ? 'ai' : 'auto');
      setFormatModalOpen(true);
      return;
    }

    if (el && el.selectionStart !== el.selectionEnd) {
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const selected = contentMd.slice(start, end);
      setFormatScope('selection');
      setFormatSelectionRange({ start, end });
      setFormatRawText(selected);
      const detected = detectPasteSource(selected);
      setFormatMode(detected === 'whatsapp' ? 'whatsapp' : detected === 'ai' ? 'ai' : 'auto');
    } else if (contentMd.trim()) {
      setFormatScope('all');
      setFormatSelectionRange(null);
      setFormatRawText(contentMd);
      const detected = detectPasteSource(contentMd);
      setFormatMode(detected === 'whatsapp' ? 'whatsapp' : detected === 'ai' ? 'ai' : 'auto');
    } else {
      setFormatScope('insert');
      setFormatSelectionRange(null);
      setFormatRawText('');
      setFormatMode('auto');
    }

    setFormatModalOpen(true);
  };

  const handlePasteFromClipboardIntoModal = async () => {
    setClipboardNotice(null);
    try {
      const clipText = await navigator.clipboard.readText();
      if (!clipText || !clipText.trim()) {
        setClipboardNotice(
          en
            ? 'Clipboard is empty. Copy text first or press Ctrl+V in the left box.'
            : 'Clipboard kosong. Salin teks terlebih dahulu atau tekan Ctrl+V di kotak kiri.'
        );
        return;
      }
      setFormatRawText(clipText);
      if (formatScope === 'all' && contentMd.trim() && clipText.trim() !== contentMd.trim()) {
        setFormatScope('insert');
      }
      const detected = detectPasteSource(clipText);
      if (detected === 'whatsapp') setFormatMode('whatsapp');
      else if (detected === 'ai') setFormatMode('ai');
    } catch {
      setClipboardNotice(
        en
          ? 'Browser blocked automatic clipboard access — click the left box and press Ctrl+V.'
          : 'Browser memblokir akses otomatis clipboard — silakan klik kotak kiri lalu tekan Ctrl+V.'
      );
    }
  };

  const handleApplyFormattedText = () => {
    const formatted = liveFormatResult.output;
    if (!formatted.trim()) return;

    setUndoSnapshot(contentMd);

    if (formatScope === 'selection' && formatSelectionRange) {
      insertAtCursor(formatted, formatSelectionRange);
    } else if (formatScope === 'all') {
      commitContentChange(formatted, 0, 0, { discrete: true });
    } else if (pasteHint && contentMd.includes(pasteHint.rawClip)) {
      const idx = contentMd.indexOf(pasteHint.rawClip);
      const next = contentMd.replace(pasteHint.rawClip, formatted);
      commitContentChange(next, idx + formatted.length, idx + formatted.length, { discrete: true });
      setPasteHint(null);
    } else {
      insertAtCursor(formatted);
    }

    setFormatModalOpen(false);
    setFeedback({
      type: 'info',
      text:
        liveFormatResult.changes.length > 0
          ? en
            ? `Text formatted (${liveFormatResult.changes.join(', ')}).`
            : `Teks berhasil dirapikan (${liveFormatResult.changes.join(', ')}).`
          : en
          ? 'Text applied to editor.'
          : 'Teks berhasil diterapkan ke editor.',
    });
  };

  const handleUndoFormat = () => {
    if (undoSnapshot === null) return;
    commitContentChange(undoSnapshot, undoSnapshot.length, undoSnapshot.length, { discrete: true });
    setUndoSnapshot(null);
    setFeedback({
      type: 'info',
      text: en
        ? 'Formatting changes reverted to previous version.'
        : 'Perubahan pemformatan dikembalikan ke versi sebelumnya.',
    });
  };

  const handleImageFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (fileArr.length === 0) return;

    const existingImageCount = extractPublicImages(contentMd).length;
    let addedCount = 0;
    let assignedCover = Boolean(coverImage.trim());

    setUploadingImage(true);
    setFeedback(null);
    try {
      for (const file of fileArr) {
        const compressed = await compressImageToWebP(file, { en });
        const uploadedUrl = await storage.uploadImage(compressed);
        uploadedDimensionsRef.current.set(uploadedUrl, {
          width: compressed.width,
          height: compressed.height,
        });
        const altText = file.name.replace(/\.[^.]+$/, '').replace(/[-_]/g, ' ');
        insertAtCursor(`\n![${altText}](${uploadedUrl})\n`);
        addedCount += 1;

        if (
          !assignedCover &&
          existingImageCount + addedCount > 1 &&
          isWorthyFeaturedDimension(compressed.width, compressed.height)
        ) {
          setCoverImage(uploadedUrl);
          setCoverSource('inline');
          assignedCover = true;
        }
        const origKb = Math.round(compressed.originalSizeBytes / 1024);
        const nextKb = Math.round(compressed.sizeBytes / 1024);
        setFeedback({
          type: 'info',
          text: en
            ? `Image compressed to WebP (${origKb} KB → ${nextKb} KB) and inserted.`
            : `Gambar dikompresi ke WebP (${origKb} KB → ${nextKb} KB) dan disisipkan.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : en
            ? 'Failed to compress or upload image.'
            : 'Gagal mengompres atau mengunggah gambar.',
      });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleTextareaPaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    // 1. Cek jika clipboard berisi gambar (Screenshot / Ctrl+V)
    const items = Array.from(e.clipboardData.items);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) imageFiles.push(f);
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      await handleImageFiles(imageFiles);
      return;
    }

    // 2. Deteksi teks WA / AI / baris berantakan agar user bisa rapikan 1-klik
    const pastedText = e.clipboardData.getData('text/plain');
    if (pastedText) {
      const detected = detectPasteSource(pastedText);
      if (detected === 'whatsapp' || detected === 'ai' || detected === 'messy') {
        setPasteHint({ source: detected, rawClip: pastedText });
      }
    }
  };

  const handleConvertLastPaste = () => {
    if (!pasteHint) return;
    const result = cleanAndFormatText(
      pasteHint.rawClip,
      pasteHint.source === 'whatsapp' ? 'whatsapp' : pasteHint.source === 'ai' ? 'ai' : 'cleanup',
      { stripWaHeaders: true, en }
    );

    setUndoSnapshot(contentMd);

    // Ganti teks mentah terakhir jika masih ada persis di dalam editor
    if (contentMd.includes(pasteHint.rawClip)) {
      const idx = contentMd.indexOf(pasteHint.rawClip);
      const next = contentMd.replace(pasteHint.rawClip, result.output);
      commitContentChange(next, idx + result.output.length, idx + result.output.length, {
        discrete: true,
      });
    } else {
      insertAtCursor(result.output);
    }
    setPasteHint(null);
    setFeedback({
      type: 'info',
      text:
        result.changes.length > 0
          ? en
            ? `Pasted text formatted (${result.changes.join(', ')}).`
            : `Teks hasil tempel dirapikan (${result.changes.join(', ')}).`
          : en
          ? 'Pasted text is already clean.'
          : 'Teks hasil tempel sudah bersih dan rapi.',
    });
  };

  const resolveAutoFeaturedImage = async (
    markdownBody: string,
    preferredCover?: string
  ): Promise<string | undefined> => {
    const publicUrls = extractPublicImages(markdownBody);
    if (publicUrls.length < 2) return undefined;

    const candidates: MeasuredImageCandidate[] = [];
    for (const url of publicUrls.slice(0, 6)) {
      const known = uploadedDimensionsRef.current.get(url);
      if (known) {
        candidates.push({ url, width: known.width, height: known.height });
        continue;
      }
      const probed = await probeImageDimensions(url);
      if (probed) {
        uploadedDimensionsRef.current.set(url, { width: probed.width, height: probed.height });
        candidates.push(probed);
      }
    }

    const best = pickBestFeaturedImage(candidates, preferredCover);
    return best || undefined;
  };

  const handleToggleAutoHeroCover = (checked: boolean) => {
    setAutoGenerateHeroCover(checked);
    try {
      window.localStorage.setItem(AUTO_HERO_COVER_STORAGE_KEY, checked ? '1' : '0');
    } catch {
      // ignore
    }
  };

  const handleSelectHeroCoverResolution = (size: HeroCoverResolution) => {
    setHeroCoverResolution(size);
    try {
      window.localStorage.setItem(HERO_COVER_RES_STORAGE_KEY, String(size));
    } catch {
      // ignore
    }
  };

  const cleanupUnusedCoverUrl = async (
    urlToDelete: string,
    activeKeepUrls: string[],
    markdownBody: string
  ) => {
    const clean = urlToDelete.trim();
    if (!clean) return;
    if (activeKeepUrls.some((keep) => keep.trim() === clean)) return;
    if (extractPublicImages(markdownBody).includes(clean)) return;
    const excludeSlug = (initialNote?.slug || slug || '').trim().toLowerCase() || undefined;
    await storage.deleteImageByUrl(clean, { excludeSlug }).catch(() => {});
  };

  const generateAndUploadHeroCover = async (
    targetTitle: string,
    targetSummary: string,
    targetTags: string[],
    targetSize: HeroCoverResolution = effectiveCoverResolution
  ): Promise<{ url: string; sizeBytes: number; width: number; height: number }> => {
    const excerptForCover =
      targetSummary.trim() || extractPublicExcerpt(contentMd, 115) || '';
    const compressed = await generateHeroSquareCover({
      title: targetTitle.trim(),
      summary: excerptForCover,
      tags: targetTags,
      author: initialNote?.author || defaultAuthor || 'Developer Owner',
      dateIso: initialNote?.createdAt || new Date().toISOString(),
      siteTitle: siteConfig?.title || 'Mind Log',
      siteBaseUrl: siteConfig?.baseUrl || '',
      heroStyle: siteConfig?.heroStyle || 'default',
      heroFont: siteConfig?.heroFont || 'auto',
      heroAccentOverride: siteConfig?.heroAccentOverride,
      paletteId: siteConfig?.palette || 'professional',
      bgMode: isDark ? 'dark' : siteConfig?.paletteMode || 'light',
      language,
      readingTimeMin: calculateReadingTime(contentMd),
      size: targetSize,
    });
    const uploadedUrl = await storage.uploadImage(compressed);
    uploadedDimensionsRef.current.set(uploadedUrl, {
      width: compressed.width,
      height: compressed.height,
    });
    sessionUploadedCoversRef.current.add(uploadedUrl);

    const prevCover = coverImage.trim();
    if (prevCover && prevCover !== uploadedUrl) {
      if (prevCover === initialSavedCoverRef.current) {
        pendingRetireCoversRef.current.add(prevCover);
      } else if (sessionUploadedCoversRef.current.has(prevCover)) {
        sessionUploadedCoversRef.current.delete(prevCover);
        await cleanupUnusedCoverUrl(
          prevCover,
          [uploadedUrl, initialSavedCoverRef.current],
          contentMd
        );
      } else {
        pendingRetireCoversRef.current.add(prevCover);
      }
    }

    return {
      url: uploadedUrl,
      sizeBytes: compressed.sizeBytes,
      width: compressed.width,
      height: compressed.height,
    };
  };

  const handleGenerateHeroCoverClick = async () => {
    if (!title.trim()) {
      setFeedback({
        type: 'error',
        text: en
          ? 'Enter the article title first before generating a Hero-styled cover.'
          : 'Isi judul artikel terlebih dahulu sebelum membuat cover dari Gaya Hero.',
      });
      return;
    }

    const activeTags =
      editorExperienceMode === 'newbie' && tags.length === 0
        ? suggestSmartTagsFromContent(title, contentMd, 3, existingTags, en)
        : tags;
    const activeSummary = summary.trim() || extractPublicExcerpt(contentMd, 115);

    setGeneratingCover(true);
    setFeedback(null);
    try {
      const { url, sizeBytes, width, height } = await generateAndUploadHeroCover(
        title,
        activeSummary,
        activeTags,
        effectiveCoverResolution
      );
      setCoverImage(url);
      setCoverSource('generated');
      const kb = Math.max(1, Math.round(sizeBytes / 1024));
      setFeedback({
        type: 'info',
        text: en
          ? `${width}×${height} square Hero cover generated (${kb} KB JPEG) and uploaded to permanent storage. Previous unused covers for this article will be cleaned up.`
          : `Cover bujur sangkar ${width}×${height} dari Gaya Hero berhasil dibuat (${kb} KB JPEG) dan diunggah permanen. Cover lama artikel yang tidak terpakai akan dibersihkan.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : en
            ? 'Failed to generate Hero cover image.'
            : 'Gagal membuat gambar cover dari Gaya Hero.',
      });
    } finally {
      setGeneratingCover(false);
    }
  };

  const handleClearCoverClick = () => {
    const prevCover = coverImage.trim();
    setCoverImage('');
    setCoverSource(undefined);
    if (!prevCover) return;
    if (prevCover === initialSavedCoverRef.current) {
      pendingRetireCoversRef.current.add(prevCover);
    } else if (sessionUploadedCoversRef.current.has(prevCover)) {
      sessionUploadedCoversRef.current.delete(prevCover);
      void cleanupUnusedCoverUrl(prevCover, [initialSavedCoverRef.current], contentMd);
    } else {
      pendingRetireCoversRef.current.add(prevCover);
    }
  };

  const handleCancelEditor = async () => {
    const unsavedSessionCovers = Array.from(sessionUploadedCoversRef.current).filter(
      (u) => u && u !== initialSavedCoverRef.current
    );
    for (const u of unsavedSessionCovers) {
      await cleanupUnusedCoverUrl(u, [initialSavedCoverRef.current], contentMd);
    }
    sessionUploadedCoversRef.current.clear();
    pendingRetireCoversRef.current.clear();
    onCancel();
  };

  const handleSubmitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setFeedback({
        type: 'error',
        text: en ? 'Note title is required.' : 'Judul catatan wajib diisi.',
      });
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (!contentMd.trim()) {
      setFeedback({
        type: 'error',
        text: en ? 'Note content cannot be empty.' : 'Isi catatan masih kosong.',
      });
      formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    const isNewbie = editorExperienceMode === 'newbie';
    let finalSlug = '';

    if (isNewbie) {
      if (isEditing && initialNote?.slug && isValidSeoSlug(initialNote.slug)) {
        finalSlug = initialNote.slug;
      } else {
        const prefix = en ? 'note' : 'catatan';
        let autoSlug = slugifyTitle(title) || `${prefix}-${Date.now().toString(36)}`;
        if (RESERVED_SEO_SLUGS.has(autoSlug)) {
          autoSlug = `${autoSlug}-blog`;
        }
        if (!isValidSeoSlug(autoSlug)) {
          autoSlug = `${prefix}-${Date.now().toString(36)}`;
        }
        finalSlug = autoSlug;
      }
    } else {
      const rawSlug = slug.trim() ? sanitizeSlug(slug) : slugifyTitle(title);
      if (!rawSlug || !isValidSeoSlug(rawSlug)) {
        setFeedback({
          type: 'error',
          text: en
            ? 'Invalid URL slug or reserved system route name. Use lowercase letters, numbers, and hyphens (-).'
            : 'Slug URL tidak valid atau menggunakan nama rute sistem yang dicadangkan. Gunakan huruf kecil, angka, dan tanda hubung (-).',
        });
        formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      finalSlug = rawSlug;
    }

    setSaving(true);
    setFeedback(null);
    try {
      const h1Sanitized = sanitizeBodyHeadingsH1(contentMd, title.trim());
      const cleanContentMd = (h1Sanitized.changed ? h1Sanitized.contentMd : contentMd).trim();
      if (h1Sanitized.changed) {
        setContentMd(cleanContentMd);
      }

      const now = new Date().toISOString();
      const lockedCount = countLockedBlocks(cleanContentMd);

      const pendingTags = tagInput.trim()
        ? tagInput
            .split(',')
            .map((t) => t.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'))
            .filter(Boolean)
        : [];
      const finalTags = isNewbie
        ? suggestSmartTagsFromContent(title, cleanContentMd, 3, existingTags, en)
        : Array.from(new Set([...tags, ...pendingTags]));

      const finalSummary = isNewbie
        ? extractPublicExcerpt(cleanContentMd, 158)
        : summary.trim() || extractPublicExcerpt(cleanContentMd, 158);

      const inlineImages = extractPublicImages(cleanContentMd);
      let finalCoverImage = coverImage.trim();
      let finalCoverSource = finalCoverImage ? coverSource : undefined;

      if (!finalCoverImage) {
        if (inlineImages.length >= 2) {
          finalCoverImage = (await resolveAutoFeaturedImage(cleanContentMd)) || '';
          if (finalCoverImage) finalCoverSource = 'inline';
        } else if (isNewbie && inlineImages.length === 1) {
          const singleUrl = inlineImages[0];
          const known = uploadedDimensionsRef.current.get(singleUrl);
          const probed = known
            ? { url: singleUrl, width: known.width, height: known.height }
            : await probeImageDimensions(singleUrl);
          if (probed && isWorthyFeaturedDimension(probed.width, probed.height)) {
            uploadedDimensionsRef.current.set(singleUrl, {
              width: probed.width,
              height: probed.height,
            });
            finalCoverImage = probed.url;
            finalCoverSource = 'inline';
          }
        }
      }

      const isLegacyNonJpegCover =
        Boolean(finalCoverImage) && !/\.(?:jpe?g|png)(?:[?#].*)?$/i.test(finalCoverImage);
      const shouldAutoGenerateCover = isNewbie
        ? status === 'published' &&
          ((!finalCoverImage) || (inlineImages.length === 0 && isLegacyNonJpegCover))
        : !finalCoverImage &&
          status === 'published' &&
          autoGenerateHeroCover &&
          inlineImages.length === 0;

      if (shouldAutoGenerateCover) {
        try {
          const generated = await generateAndUploadHeroCover(
            title,
            finalSummary,
            finalTags,
            effectiveCoverResolution
          );
          finalCoverImage = generated.url;
          finalCoverSource = 'generated';
          setCoverImage(generated.url);
          setCoverSource('generated');
        } catch (coverErr) {
          console.warn('Gagal auto-generate cover Hero saat publish:', coverErr);
        }
      }

      if (finalCoverImage && !finalCoverSource && inlineImages.includes(finalCoverImage)) {
        finalCoverSource = 'inline';
      }

      // Di Mode Pemula, pilih mode tampilan cover otomatis demi SEO & tata letak terbaik:
      // - Artikel dengan gambar inline -> 'card-og-only' agar kartu & OG memakai gambar layak tanpa duplikasi poster di atas H1.
      // - Artikel tanpa gambar inline -> 'poster' agar poster bujur sangkar Gaya Hero tampil di atas H1 + kartu + OG.
      const finalCoverDisplayMode: CoverDisplayMode = isNewbie
        ? inlineImages.length > 0
          ? 'card-og-only'
          : 'poster'
        : coverDisplayMode;

      const finalVisibility = normalizeArticleVisibility({
        comments: visibilityComments,
        toc: visibilityToc,
        related: visibilityRelated,
        affiliate: visibilityAffiliate,
      });

      const notePayload: Note = {
        id: initialNote?.id || finalSlug,
        slug: finalSlug,
        title: title.trim(),
        summary: finalSummary,
        contentMd: cleanContentMd,
        tags: finalTags,
        status,
        hasLockedBlocks: lockedCount > 0,
        lockedCount,
        coverImage: finalCoverImage || undefined,
        coverDisplayMode: finalCoverImage ? finalCoverDisplayMode : undefined,
        coverSource: finalCoverImage ? finalCoverSource : undefined,
        ...(finalVisibility ? { visibility: finalVisibility } : {}),
        author: initialNote?.author || defaultAuthor || 'Developer Owner',
        readingTimeMin: calculateReadingTime(cleanContentMd),
        createdAt: initialNote?.createdAt || now,
        updatedAt: now,
        sha: initialNote?.sha,
      };

      const saved = await storage.saveNote(notePayload);

      const obsoleteUrls = new Set<string>([
        ...pendingRetireCoversRef.current,
        ...sessionUploadedCoversRef.current,
      ]);
      if (initialSavedCoverRef.current && initialSavedCoverRef.current !== finalCoverImage) {
        obsoleteUrls.add(initialSavedCoverRef.current);
      }
      for (const oldUrl of obsoleteUrls) {
        if (oldUrl && oldUrl !== finalCoverImage) {
          await cleanupUnusedCoverUrl(oldUrl, [finalCoverImage], cleanContentMd);
        }
      }
      pendingRetireCoversRef.current.clear();
      sessionUploadedCoversRef.current.clear();
      initialSavedCoverRef.current = finalCoverImage;

      onSaveSuccess(saved);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : en ? 'Failed to save note.' : 'Gagal menyimpan catatan.',
      });
    } finally {
      setSaving(false);
    }
  };

  const liveBodyH1Check = useMemo(
    () => inspectBodyHeadingsH1(contentMd, title),
    [contentMd, title]
  );

  const handleQuickFixBodyH1 = () => {
    const fixed = sanitizeBodyHeadingsH1(contentMd, title.trim());
    if (!fixed.changed) return;
    commitContentChange(fixed.contentMd, 0, 0, { discrete: true });
    setFeedback({
      type: 'info',
      text: en
        ? `Fixed body H1 headings (${fixed.removedLeadingH1 ? 'removed 1 duplicate leading H1, ' : ''}converted ${fixed.demotedCount} H1 heading(s) to H2).`
        : `Berhasil merapikan H1 isi artikel (${fixed.removedLeadingH1 ? '1 H1 duplikat awal dihapus, ' : ''}${fixed.demotedCount} heading H1 diturunkan ke H2).`,
    });
  };

  const previewSegments = useMemo(
    () => splitContentSegments(sanitizeBodyHeadingsH1(contentMd, title).contentMd),
    [contentMd, title]
  );

  const detectedShopeeBlocks = useMemo(() => {
    const blocks: Array<{
      index: number;
      productTitle: string;
      usedFallbackProduct: boolean;
      hookSummary: string;
      ctaLabel: string;
      variant: 'auto' | 'card' | 'link';
    }> = [];
    for (const seg of previewSegments) {
      if (seg.type !== 'shopee' || !seg.shopeeBlock) continue;
      const b = seg.shopeeBlock;
      const explicitMatch =
        b.id && b.id !== 'auto'
          ? resolveShopeeManualBlockItem(normalizedShopeeRotator, b.id) ||
            normalizedShopeeRotator.items.find((it) => it.id === b.id)
          : undefined;
      const base = explicitMatch || resolvePreviewShopeeProduct(b.id);
      const usedFallbackProduct = Boolean(b.id && b.id !== 'auto' && !explicitMatch);
      const resolvedTitle = b.title || base.title;
      const resolvedCta =
        b.cta ||
        base.ctaLabel ||
        normalizedShopeeRotator.defaultCtaLabel ||
        (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID);
      const hookSummary = b.hook
        ? b.hook.length > 56
          ? `${b.hook.slice(0, 55).trimEnd()}…`
          : b.hook
        : en
        ? 'Default card copy'
        : 'Copywriting bawaan produk';
      blocks.push({
        index: blocks.length + 1,
        productTitle: resolvedTitle,
        usedFallbackProduct,
        hookSummary,
        ctaLabel: resolvedCta,
        variant: b.mode === 'card' || b.mode === 'link' ? b.mode : 'auto',
      });
    }
    return blocks;
  }, [previewSegments, normalizedShopeeRotator, activeShopeePool, slug, title, tags, contentMd, en]);

  const inheritedVisibility = useMemo(
    () =>
      resolveArticleVisibility(
        { site: siteConfig, comments: commentsConfig },
        { tags, visibility: undefined }
      ),
    [siteConfig, commentsConfig, tags]
  );

  const editorTextStats = useMemo(
    () => computeEditorTextStats(contentMd),
    [contentMd]
  );

  return (
    <form ref={formRef} onSubmit={handleSubmitNote} className="space-y-6 scroll-mt-20">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h2 className="text-xl font-display font-bold text-slate-900 dark:text-white">
            {isEditing
              ? en
                ? 'Edit Note'
                : 'Edit Catatan'
              : en
              ? 'Write New Note'
              : 'Tulis Catatan Baru'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {editorExperienceMode === 'newbie'
              ? en
                ? 'Write your title and story comfortably — URL slug, up to 3 topic tags, cover image, and SEO summary are handled automatically.'
                : 'Tulis judul dan ceritamu dengan nyaman — link URL, maksimal 3 tag topik, gambar sampul, dan ringkasan SEO diatur otomatis.'
              : en
              ? 'Supports Markdown, smart text formatter (WhatsApp/ChatGPT/paragraphs), automatic WebP images, and AES-GCM encryption.'
              : 'Mendukung Markdown, perapi format teks (WhatsApp/ChatGPT/paragraf), gambar WebP otomatis, dan enkripsi AES-GCM.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Switcher Mode Pemula vs Advanced Mode */}
          <div className="inline-flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => handleSetEditorExperienceMode('newbie')}
              aria-pressed={editorExperienceMode === 'newbie'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap ${
                editorExperienceMode === 'newbie'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-300 dark:ring-emerald-400/80'
                  : 'bg-emerald-700/80 hover:bg-emerald-600 text-white/90 opacity-75 hover:opacity-100'
              }`}
            >
              <SlidersHorizontal className="w-3 h-3" />
              <span>{en ? 'Beginner Mode' : 'Mode Pemula'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleSetEditorExperienceMode('advanced')}
              aria-pressed={editorExperienceMode === 'advanced'}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-all whitespace-nowrap border ${
                editorExperienceMode === 'advanced'
                  ? 'bg-[#102a4c] hover:bg-[#153663] text-white shadow-sm ring-2 ring-blue-400/80 border-blue-400/40'
                  : 'bg-[#102a4c]/80 hover:bg-[#102a4c] text-white/90 opacity-75 hover:opacity-100 border-[#1d4273]/60'
              }`}
            >
              Advanced Mode
            </button>
          </div>

          <button
            type="button"
            onClick={handleCancelEditor}
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-red-950/60 bg-red-800 hover:bg-red-900 text-white shadow-xs transition-colors min-h-[40px]"
          >
            {en ? 'Cancel' : 'Batal'}
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 hover:opacity-90 disabled:opacity-60 min-h-[40px]"
          >
            <Save className="w-4 h-4" />
            <span>
              {saving
                ? en
                  ? 'Saving...'
                  : 'Menyimpan...'
                : status === 'published'
                ? en
                  ? 'Save & Publish'
                  : 'Simpan & Terbitkan'
                : en
                ? 'Save Draft'
                : 'Simpan Draft'}
            </span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex flex-wrap items-center justify-between gap-2 ${
            feedback.type === 'error'
              ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          <span>{feedback.text}</span>
          <div className="flex items-center gap-2">
            {feedback.type === 'info' && undoSnapshot !== null && (
              <button
                type="button"
                onClick={handleUndoFormat}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-emerald-400/60 dark:border-emerald-700 bg-white/80 dark:bg-slate-900/80 text-emerald-800 dark:text-emerald-200 hover:opacity-90 font-semibold"
              >
                <RotateCcw className="w-3 h-3" />
                <span>{en ? 'Undo' : 'Urungkan'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFeedback(null);
                setUndoSnapshot(null);
              }}
              aria-label={en ? 'Close message' : 'Tutup pesan'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Metadata Fields: Mode Pemula (Judul + Status saja) vs Advanced Mode (Lengkap) */}
      {editorExperienceMode === 'newbie' ? (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          <div className="md:col-span-9">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {en ? 'Note Title' : 'Judul Catatan'}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder={
                en
                  ? 'e.g. Weekend Trip Notes or Today’s Study Log'
                  : 'Misal: Cerita Liburan Akhir Pekan atau Catatan Belajar Hari Ini'
              }
              className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[42px]"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {en ? 'Post Status' : 'Status Tulisan'}
            </label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 min-h-[42px]">
              <button
                type="button"
                onClick={() => setStatus('published')}
                className={`text-xs font-semibold rounded-md transition-colors ${
                  status === 'published'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {en ? 'Publish' : 'Terbit'}
              </button>
              <button
                type="button"
                onClick={() => setStatus('draft')}
                className={`text-xs font-semibold rounded-md transition-colors ${
                  status === 'draft'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Draft
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {en ? 'Note Title' : 'Judul Catatan'}
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => handleTitleChange(e.target.value)}
                placeholder={
                  en
                    ? 'e.g. Nginx Reverse Proxy & SSL Configuration'
                    : 'Misal: Konfigurasi Nginx Reverse Proxy & SSL'
                }
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[42px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {en ? 'Clean URL Slug' : 'Slug URL Bersih'}
                </label>
                {manualSlug && (
                  <button
                    type="button"
                    onClick={() => {
                      setManualSlug(false);
                      setSlug(slugifyTitle(title));
                    }}
                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {en ? 'Auto from title' : 'Otomatis dari judul'}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={slug}
                onChange={(e) => {
                  setManualSlug(true);
                  setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-'));
                }}
                onBlur={() => {
                  const cleaned = sanitizeSlug(slug || title);
                  if (cleaned) setSlug(cleaned);
                }}
                placeholder={en ? 'nginx-reverse-proxy-ssl' : 'konfigurasi-nginx-ssl'}
                className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[42px]"
              />
              <p className="mt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                SEO URL: /note/{sanitizeSlug(slug || title) || (en ? 'your-article-slug' : 'slug-artikel-anda')}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {en ? 'Tags / Topics (press Enter or comma)' : 'Tag / Topik (tekan Enter atau koma)'}
              </label>
              <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 min-h-[42px]">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200"
                  >
                    <span>#{t}</span>
                    <button
                      type="button"
                      onClick={() => setTags((prev) => prev.filter((item) => item !== t))}
                      aria-label={en ? `Remove tag ${t}` : `Hapus tag ${t}`}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ',') {
                      e.preventDefault();
                      addTag(tagInput);
                    }
                  }}
                  onBlur={() => addTag(tagInput)}
                  placeholder={tags.length === 0 ? 'devops, linux, react' : en ? 'Add tag...' : 'Tambah tag...'}
                  className="flex-1 min-w-[120px] bg-transparent text-sm text-slate-900 dark:text-slate-100 focus:outline-none px-1"
                />
              </div>
              {tags.length > 3 && (
                <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                  {en
                    ? 'Tip: Stick to 2–3 core tags per article to avoid duplicate archive pages in Google Search.'
                    : 'Saran SEO: Gunakan maksimal 2–3 tag utama per artikel agar tidak memicu duplikasi halaman arsip & index bloat di Google.'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en ? 'Post Status' : 'Status Tulisan'}
                </label>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 min-h-[42px]">
                  <button
                    type="button"
                    onClick={() => setStatus('published')}
                    className={`text-xs font-semibold rounded-md transition-colors ${
                      status === 'published'
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {en ? 'Published' : 'Terbit'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus('draft')}
                    className={`text-xs font-semibold rounded-md transition-colors ${
                      status === 'draft'
                        ? 'bg-amber-600 text-white'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Draft
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en
                    ? 'Featured Image URL (Optional — shown if > 1 worthy image)'
                    : 'URL Featured Image (Opsional — tampil jika > 1 gambar layak)'}
                </label>
                <input
                  type="text"
                  value={coverImage}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setCoverImage(nextVal);
                    setCoverSource(nextVal.trim() ? 'manual' : undefined);
                  }}
                  placeholder={en ? 'Auto if > 1 images...' : 'Otomatis jika > 1 gambar...'}
                  className="w-full px-3 py-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[42px]"
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {en
                ? 'Public SEO Summary (Optional — auto-generated from public paragraphs if blank)'
                : 'Ringkasan SEO Publik (Opsional — otomatis dibuat dari paragraf publik jika kosong)'}
            </label>
            <input
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder={
                en
                  ? 'Brief 1–2 sentence summary for Google meta description...'
                  : 'Ringkasan singkat 1–2 kalimat untuk meta description Google...'
              }
              className="w-full px-3.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600 min-h-[40px]"
            />
          </div>
        </>
      )}

      {/* Square Hero-Styled Featured Cover Panel (Advanced Mode Only; Beginner Mode is fully automated) */}
      {editorExperienceMode === 'advanced' && (
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 flex items-center justify-center shadow-2xs">
            {coverImage.trim() ? (
              <img
                src={coverImage.trim()}
                alt={title || (en ? 'Cover preview' : 'Pratinjau sampul')}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="text-center px-2">
                <Sparkles className="w-5 h-5 mx-auto text-slate-400 mb-1" />
                <span className="block text-[10px] leading-tight text-slate-400 font-medium">
                  1:1 Square
                </span>
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Square Featured Cover (Hero Theme & Font)'
                    : 'Featured Image Bujur Sangkar (Gaya Hero Aktif)'}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {en
                    ? `Renders your H1 title, tags, excerpt & author on a ${effectiveCoverResolution}×${effectiveCoverResolution} JPEG cover using the active Hero style.`
                    : `Menangkap judul H1, kutipan, tag, tanggal & penulis ke gambar JPEG ${effectiveCoverResolution}×${effectiveCoverResolution} sesuai model, warna & font Hero.`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {en ? 'Cover Size:' : 'Ukuran Cover:'}
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950">
                {([540, 720, 1080] as const).map((sizeOption) => {
                  const active = heroCoverResolution === sizeOption;
                  return (
                    <button
                      key={sizeOption}
                      type="button"
                      onClick={() => handleSelectHeroCoverResolution(sizeOption)}
                      aria-pressed={active}
                      className={`px-2 py-1 text-[11px] font-semibold rounded-md transition-colors tabular-nums ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-blue-600'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {sizeOption}×{sizeOption}
                      {sizeOption === 720 ? ' (Default)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={generatingCover || saving}
                onClick={handleGenerateHeroCoverClick}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {generatingCover
                    ? en
                      ? `Generating ${effectiveCoverResolution}×${effectiveCoverResolution}...`
                      : `Membuat Cover ${effectiveCoverResolution}×${effectiveCoverResolution}...`
                    : coverImage.trim()
                    ? en
                      ? 'Regenerate Cover from Hero Style'
                      : 'Buat Cover (lagi) dari Gaya Hero'
                    : en
                    ? 'Generate Cover from Hero Style'
                    : 'Buat Cover dari Gaya Hero'}
                </span>
              </button>

              {coverImage.trim() && (
                <button
                  type="button"
                  onClick={handleClearCoverClick}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{en ? 'Clear Cover' : 'Hapus Cover'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={autoGenerateHeroCover}
              onChange={(e) => handleToggleAutoHeroCover(e.target.checked)}
              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              {en
                ? 'Auto-generate square Hero cover on publish (if cover & article images are empty)'
                : 'Otomatis buat cover bujur sangkar saat publish (jika coverImage & gambar artikel kosong)'}
            </span>
          </label>

          <div className="inline-flex flex-wrap items-center gap-1.5 p-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]">
            <button
              type="button"
              onClick={() => setCoverDisplayMode('poster')}
              aria-pressed={coverDisplayMode === 'poster'}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                coverDisplayMode === 'poster'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en
                ? 'Poster Cover (Above H1 + Card & OG)'
                : 'Poster Cover (Di atas H1 + Kartu & OG)'}
            </button>
            <button
              type="button"
              onClick={() => setCoverDisplayMode('card-og-only')}
              aria-pressed={coverDisplayMode === 'card-og-only'}
              className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                coverDisplayMode === 'card-og-only'
                  ? 'bg-slate-900 text-white dark:bg-blue-600'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en
                ? 'Card & Social OG Only (Hidden inside article)'
                : 'Kartu Daftar & OG Saja (Tidak tampil di artikel)'}
            </button>
          </div>
        </div>
      </div>
      )}

      {/* Panel Visibilitas Fitur Artikel (Prioritas 1 — Per Postingan) */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white">
              {en
                ? 'Article Feature Visibility (Overrides Tag & Global)'
                : 'Visibilitas Fitur Artikel (Prioritas Tertinggi)'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {en
                ? 'Control Comments, Table of Contents, In-Body "Read Also", and Shopee Affiliate rotation for this post alone.'
                : 'Atur tampilan Komentar, Daftar Isi (TOC), blok "Baca Juga", dan rotasi Shopee Affiliate khusus untuk artikel ini.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                key: 'comments' as const,
                label: en ? 'Comments Section' : 'Bagian Komentar',
                value: visibilityComments,
                setter: setVisibilityComments,
                inherited: inheritedVisibility.details.comments,
              },
              {
                key: 'toc' as const,
                label: en ? 'Table of Contents (TOC)' : 'Daftar Isi (TOC)',
                value: visibilityToc,
                setter: setVisibilityToc,
                inherited: inheritedVisibility.details.toc,
              },
              {
                key: 'related' as const,
                label: en ? 'In-Body "Read Also"' : 'Blok "Baca Juga"',
                value: visibilityRelated,
                setter: setVisibilityRelated,
                inherited: inheritedVisibility.details.related,
              },
              {
                key: 'affiliate' as const,
                label: 'Shopee Affiliate',
                value: visibilityAffiliate,
                setter: setVisibilityAffiliate,
                inherited: inheritedVisibility.details.affiliate,
              },
            ] as const
          ).map((item) => {
            const inheritedStateText = item.inherited.enabled
              ? en
                ? 'Active'
                : 'Aktif'
              : en
              ? 'Hidden'
              : 'Nonaktif';
            const inheritedSourceText =
              item.inherited.source === 'tag-hide' || item.inherited.source === 'tag-show'
                ? `${en ? 'Tag' : 'Tag'} #${item.inherited.matchedTags[0] || ''}`
                : 'Global';
            return (
              <div
                key={item.key}
                className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-3 space-y-1.5"
              >
                <label className="block text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {item.label}
                </label>
                <select
                  value={item.value}
                  onChange={(e) => item.setter(e.target.value as VisibilityRuleMode)}
                  className={`w-full px-2.5 py-2 text-xs rounded-lg border bg-white dark:bg-slate-900 ${
                    item.value === 'hide'
                      ? 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-300 font-semibold'
                      : item.value === 'show'
                      ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold'
                      : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <option value="inherit">
                    {en ? 'Follow Tag / Global' : 'Ikuti Tag / Global'}
                  </option>
                  <option value="show">{en ? 'Show' : 'Tampilkan'}</option>
                  <option value="hide">
                    {item.key === 'affiliate'
                      ? en
                        ? 'Exclude from Shopee rotation'
                        : 'Kecualikan dari rotasi Shopee Affiliate'
                      : en
                      ? 'Hide'
                      : 'Sembunyikan'}
                  </option>
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {item.value === 'inherit'
                    ? en
                      ? `Effective: ${inheritedStateText} (${inheritedSourceText})`
                      : `Efektif: ${inheritedStateText} (${inheritedSourceText})`
                    : item.value === 'show'
                    ? en
                      ? 'Forced visible on this article'
                      : 'Dipaksa tampil di artikel ini'
                    : item.key === 'affiliate'
                    ? en
                      ? 'Excluded from Shopee Affiliate rotation'
                      : 'Dikecualikan dari rotasi Shopee Affiliate'
                    : en
                    ? 'Forced hidden on this article'
                    : 'Dipaksa tersembunyi di artikel ini'}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Editorial Toolbar */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={handleEditorUndo}
              disabled={!canUndo}
              aria-label={en ? 'Undo last edit (Ctrl+Z)' : 'Urungkan perubahan terakhir (Ctrl+Z)'}
              title={en ? 'Undo (Ctrl+Z)' : 'Undo / Urungkan (Ctrl+Z)'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:pointer-events-none transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Undo</span>
            </button>
            <button
              type="button"
              onClick={handleEditorRedo}
              disabled={!canRedo}
              aria-label={en ? 'Redo last undone edit (Ctrl+Y)' : 'Ulangi perubahan (Ctrl+Y)'}
              title={en ? 'Redo (Ctrl+Y)' : 'Redo / Ulangi (Ctrl+Y)'}
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 disabled:opacity-35 disabled:pointer-events-none transition-colors"
            >
              <Redo2 className="w-4 h-4" />
            </button>

            <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" aria-hidden="true" />

            <button
              type="button"
              onClick={() => wrapSelection('## ', '', en ? 'Subtitle' : 'Subjudul')}
              title="Heading 2"
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Heading2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => wrapSelection('**', '**', en ? 'bold text' : 'teks tebal')}
              title="Bold"
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Bold className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => wrapSelection('*', '*', en ? 'italic text' : 'teks miring')}
              title="Italic"
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Italic className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => wrapSelection('\n```bash\n', '\n```\n', 'echo "Hello DevLog"')}
              title={en ? 'Code Block' : 'Blok Kode'}
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Code2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() =>
                insertAtCursor(
                  en
                    ? '\n| Column 1 | Column 2 |\n| :--- | :--- |\n| Data A | Data B |\n'
                    : '\n| Kolom 1 | Kolom 2 |\n| :--- | :--- |\n| Data A | Data B |\n'
                )
              }
              title={en ? 'Insert Table' : 'Sisipkan Tabel'}
              className="p-2 rounded-md text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800"
            >
              <Table className="w-4 h-4" />
            </button>

            <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" aria-hidden="true" />

            {/* Perapi Format Teks (WhatsApp, Salinan AI, Paragraf) */}
            <button
              type="button"
              onClick={() => handleOpenFormatModal()}
              title={
                en
                  ? 'Format text in the editor or paste messy text from WhatsApp / ChatGPT with live preview'
                  : 'Rapikan teks yang ada di editor atau tempel teks dari WhatsApp / ChatGPT dengan pratinjau hasil'
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <Wand2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{en ? 'Format Text' : 'Rapikan Teks'}</span>
            </button>

            {/* Upload Image WebP */}
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
            >
              <ImagePlus className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" />
              <span>
                {uploadingImage
                  ? en
                    ? 'Compressing WebP...'
                    : 'Mengompres WebP...'
                  : en
                  ? 'WebP Image'
                  : 'Gambar WebP'}
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files) handleImageFiles(e.target.files);
                e.target.value = '';
              }}
            />

            {/* Tombol Gembok (Enkripsi Parsial) */}
            <button
              type="button"
              onClick={handleOpenLockModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-amber-600 text-white hover:bg-amber-500 transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{en ? 'Lock Section (Padlock)' : 'Kunci Bagian (Gembok)'}</span>
            </button>

            {/* Tombol Sisipkan Widget Interaktif (Opsi 1 — Kalkulator / Converter / Excel JS) */}
            <button
              type="button"
              onClick={handleOpenWidgetModal}
              title={
                en
                  ? 'Insert an isolated interactive tool block (calculator, converter, or JS Excel generator) with SEO & AdSense safety'
                  : 'Sisipkan blok alat interaktif terisolasi (kalkulator, converter, atau generator Excel JS) yang aman untuk SEO & AdSense'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-emerald-600 text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{en ? 'Interactive Tool (PoC)' : 'Widget Alat JS (PoC)'}</span>
            </button>

            {/* Tombol Sisipkan Kartu Shopee Affiliate Kontekstual (:::shopee) */}
            <button
              type="button"
              onClick={handleOpenShopeeModal}
              title={
                en
                  ? 'Insert a contextual Shopee Affiliate card at the exact cursor position with per-article angle shifting'
                  : 'Sisipkan kartu Shopee Affiliate tepat di posisi kursor dengan sudut pandang (angle shifting) khusus artikel ini'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-orange-600 text-white hover:bg-orange-500 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Shopee Affiliate</span>
            </button>

            {/* Link ke Tahap 3 — Poles & Sunting Draf Artikel Hasil AI (khusus saat mengedit artikel yang sudah ada) */}
            {isEditing && onOpenStage3Polish && (
              <>
                <span className="h-5 w-px bg-slate-300 dark:bg-slate-700 mx-1" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() =>
                    onOpenStage3Polish({
                      title,
                      contentMd,
                      slug: initialNote?.slug,
                    })
                  }
                  title={
                    en
                      ? 'Stage 3 — Polish & Human-Edit AI Draft (loads this article into Stage 3)'
                      : 'Tahap 3 — Poles & Sunting Draf Artikel Hasil AI (bawa teks artikel ini ke Tahap 3)'
                  }
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>{en ? 'Stage 3 — Polish AI Draft' : 'Tahap 3 — Poles Artikel'}</span>
                </button>
              </>
            )}
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setEditorTab('write')}
              aria-pressed={editorTab === 'write'}
              className={`px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                editorTab === 'write'
                  ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-sm ring-2 ring-blue-300 dark:ring-blue-400/80'
                  : 'bg-blue-600/80 hover:bg-blue-600 text-white/90 opacity-75 hover:opacity-100'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              onClick={() => setEditorTab('preview')}
              aria-pressed={editorTab === 'preview'}
              className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md transition-all ${
                editorTab === 'preview'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm ring-2 ring-emerald-300 dark:ring-emerald-400/80'
                  : 'bg-emerald-700/80 hover:bg-emerald-600 text-white/90 opacity-75 hover:opacity-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{en ? 'Preview' : 'Pratinjau'}</span>
            </button>
          </div>
        </div>

        {/* Auto-detected Smart Paste suggestion bar */}
        {pasteHint && (
          <div className="px-4 py-2.5 bg-blue-50 dark:bg-blue-950/40 border-b border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-blue-900 dark:text-blue-200">
              {pasteHint.source === 'whatsapp'
                ? en
                  ? 'The pasted text looks like WhatsApp chat formatting (*bold*, timestamps/senders).'
                  : 'Teks yang baru ditempel terlihat seperti format chat WhatsApp (*tebal*, jam/pengirim).'
                : pasteHint.source === 'ai'
                  ? en
                    ? 'The pasted text came from an AI assistant / Markdown that can be cleaned up.'
                    : 'Teks yang baru ditempel berasal dari asisten AI / Markdown yang bisa dirapikan.'
                  : en
                  ? 'The pasted text contains messy bullet symbols or extra blank lines.'
                  : 'Teks yang baru ditempel memiliki simbol poin atau baris kosong berlebih.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleConvertLastPaste}
                className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold hover:bg-blue-500"
              >
                {en ? 'Clean Now' : 'Rapikan Langsung'}
              </button>
              <button
                type="button"
                onClick={() => handleOpenFormatModal(pasteHint.rawClip)}
                className="px-2.5 py-1 rounded border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 text-blue-800 dark:text-blue-200 font-medium hover:bg-blue-50"
              >
                {en ? 'Review Changes' : 'Lihat Perubahan'}
              </button>
              <button
                type="button"
                onClick={() => setPasteHint(null)}
                className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                {en ? 'Dismiss' : 'Abaikan'}
              </button>
            </div>
          </div>
        )}

        {/* Live H1 body detection bar */}
        {liveBodyH1Check.hasIssues && (
          <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 min-w-0">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                {en
                  ? `Detected ${liveBodyH1Check.totalH1Count} body H1 heading(s) (# / === / <h1>). Your article title already generates the single H1 — saving automatically converts these to H2 (##) while keeping # inside code blocks untouched.`
                  : `Terdeteksi ${liveBodyH1Check.totalH1Count} heading H1 (# / === / <h1>) di dalam isi artikel. Judul sudah menjadi H1 tunggal — saat disimpan otomatis dirapikan ke H2 (##) tanpa mengubah # di blok kode.`}
              </span>
            </div>
            <button
              type="button"
              onClick={handleQuickFixBodyH1}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              {en ? 'Fix Now (H1 → H2)' : 'Rapikan Sekarang (H1 → H2)'}
            </button>
          </div>
        )}

        {editorTab === 'write' ? (
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files?.length) {
                handleImageFiles(e.dataTransfer.files);
              }
            }}
          >
            <textarea
              ref={textareaRef}
              value={contentMd}
              onChange={(e) => {
                const target = e.target;
                const nativeEvt = e.nativeEvent as InputEvent | undefined;
                const inputType = nativeEvt?.inputType || '';
                const insertedNewline =
                  inputType === 'insertLineBreak' ||
                  inputType === 'insertParagraph' ||
                  (nativeEvt?.data ? nativeEvt.data.includes('\n') : false);
                const discrete =
                  inputType === 'insertFromPaste' ||
                  inputType === 'insertFromDrop' ||
                  inputType === 'deleteByCut';
                commitContentChange(
                  target.value,
                  target.selectionStart ?? target.value.length,
                  target.selectionEnd ?? target.value.length,
                  { discrete, insertedNewline }
                );
              }}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && !e.altKey) {
                  const key = e.key.toLowerCase();
                  if (key === 'z' && !e.shiftKey) {
                    e.preventDefault();
                    handleEditorUndo();
                  } else if ((key === 'z' && e.shiftKey) || (key === 'y' && !e.shiftKey)) {
                    e.preventDefault();
                    handleEditorRedo();
                  }
                }
              }}
              onPaste={handleTextareaPaste}
              rows={18}
              placeholder={
                en
                  ? "Write Markdown notes here... You can paste images directly with Ctrl+V (auto-compressed to WebP), paste from WhatsApp/AI, or select secret text and click 'Lock Section (Padlock)'."
                  : "Tulis catatan Markdown di sini... Anda dapat langsung Ctrl+V gambar (otomatis dikompres ke WebP), paste dari WhatsApp/AI, atau blok teks rahasia lalu klik tombol 'Kunci Bagian (Gembok)'."
              }
              className="w-full p-4 sm:p-5 text-sm font-mono leading-relaxed bg-white dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none resize-y min-h-[380px]"
            />
            {detectedShopeeBlocks.length > 0 && (
              <div className="px-4 py-2.5 border-t border-orange-200/80 dark:border-orange-900/50 bg-orange-50/70 dark:bg-orange-950/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-orange-950 dark:text-orange-100">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>
                      {en
                        ? `${detectedShopeeBlocks.length} Affiliate Block${detectedShopeeBlocks.length > 1 ? 's' : ''} Recognized`
                        : `${detectedShopeeBlocks.length} Blok Afiliasi Terbaca Valid`}
                    </span>
                    <span className="text-[11px] font-normal text-slate-600 dark:text-slate-400">
                      {activeShopeePool.length === 0
                        ? en
                          ? '— Add products in Menu 9 so readers see live cards'
                          : '— Tambah produk di Menu 9 agar kartu tampil ke pembaca'
                        : en
                        ? '— Auto mid-article rotation paused to prevent duplicates'
                        : '— Rotasi tengah otomatis dijeda agar tidak ganda'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditorTab('preview')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-md border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-900 text-orange-800 dark:text-orange-200 hover:bg-orange-100/70 dark:hover:bg-orange-900/40 transition-colors"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>{en ? 'View in Preview' : 'Lihat Kartu di Pratinjau'}</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  {detectedShopeeBlocks.map((blk) => (
                    <div
                      key={`detected-sh-${blk.index}`}
                      className="flex items-start justify-between gap-2 px-2.5 py-1.5 rounded-md border border-orange-200/80 dark:border-orange-900/40 bg-white/90 dark:bg-slate-900/70 text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                          #{blk.index} · {blk.productTitle}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {blk.hookSummary} · CTA: {blk.ctaLabel}
                          {blk.usedFallbackProduct
                            ? en
                              ? ' (ID not found -> auto-match fallback)'
                              : ' (ID tidak ditemukan -> fallback otomatis)'
                            : ''}
                        </div>
                      </div>
                      <span className="shrink-0 px-1.5 py-0.5 rounded bg-orange-100 dark:bg-orange-950/60 text-[10px] font-mono text-orange-800 dark:text-orange-300 uppercase">
                        {blk.variant}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {en
                  ? 'Tip: Drag & drop images or press Ctrl+V for automatic WebP compression'
                  : 'Tip: Tarik & lepas gambar atau tekan Ctrl+V untuk kompresi WebP otomatis'}
              </span>
              <span>
                {en
                  ? `${countLockedBlocks(contentMd)} locked · ${countWidgetBlocks(contentMd)} widgets · ${countShopeeBlocks(contentMd)} affiliate · Est. ${calculateReadingTime(contentMd)} min read`
                  : `${countLockedBlocks(contentMd)} terkunci · ${countWidgetBlocks(contentMd)} widget · ${countShopeeBlocks(contentMd)} afiliasi · Estimasi ${calculateReadingTime(contentMd)} menit baca`}
              </span>
            </div>
          </div>
        ) : (
          <div className="p-5 sm:p-8 bg-white dark:bg-[#0B1120] min-h-[380px]">
            {!contentMd.trim() ? (
              <p className="text-sm text-slate-400">
                {en ? 'No content to preview yet.' : 'Belum ada konten untuk dipratinjau.'}
              </p>
            ) : (
              <div className="space-y-2 max-w-3xl">
                {previewSegments.map((seg, idx) =>
                  seg.type === 'locked' && seg.lockedBlock ? (
                    <LockedBlockCard
                      key={`${seg.lockedBlock.id}-${idx}`}
                      block={seg.lockedBlock}
                      language={language}
                    />
                  ) : seg.type === 'widget' && seg.widgetBlock ? (
                    <InteractiveWidgetCard
                      key={`${seg.widgetBlock.id}-${idx}`}
                      block={seg.widgetBlock}
                      language={language}
                      isDark={isDark}
                    />
                  ) : seg.type === 'shopee' && seg.shopeeBlock ? (
                    (() => {
                      const block = seg.shopeeBlock;
                      const base = resolvePreviewShopeeProduct(block.id);
                      const resolvedItem: ShopeeProductItem = {
                        ...base,
                        title: block.title || base.title,
                        description: block.desc !== undefined ? block.desc : base.description,
                        ctaLabel: block.cta || base.ctaLabel,
                        badge: block.badge !== undefined ? block.badge : base.badge,
                      };
                      const variant =
                        block.mode === 'card' || block.mode === 'link' ? block.mode : undefined;
                      return (
                        <div key={`prev-shopee-${idx}`} className="my-4">
                          <ShopeeAffiliateCard
                            item={resolvedItem}
                            rotator={normalizedShopeeRotator}
                            noteSlug={slug || 'preview-draft'}
                            placement="mid"
                            hookText={block.hook}
                            variantOverride={variant}
                            language={language}
                            previewMode
                          />
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      key={`prev-${idx}`}
                      className="devlog-prose"
                      dangerouslySetInnerHTML={{ __html: renderSafeMarkdownHtml(seg.content) }}
                    />
                  )
                )}
              </div>
            )}
          </div>
        )}

        {/* Auto Counter Bar (Paling Bawah Text Editor — Mengikuti Palet Aktif) */}
        {(() => {
          const shortPct =
            editorTextStats.totalSentences > 0
              ? Math.round((editorTextStats.shortSentences / editorTextStats.totalSentences) * 100)
              : 0;
          const longPct = editorTextStats.totalSentences > 0 ? 100 - shortPct : 0;
          const avgWordsPerPara =
            editorTextStats.paragraphs > 0
              ? Math.round(editorTextStats.words / editorTextStats.paragraphs)
              : 0;

          return (
            <div
              aria-label={en ? 'Text Editor Auto Counter' : 'Auto Counter Text Editor'}
              className="ml-counter-shell px-4 py-3 text-[11px] text-slate-600 dark:text-slate-300 tabular-nums space-y-2.5"
            >
              {/* Micro Header */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ml-counter-live-dot ${
                      editorTextStats.characters > 0 ? 'animate-pulse' : 'opacity-45'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="font-display font-bold uppercase tracking-wider text-[10px] ml-accent-text">
                    {en ? 'Live Auto Counter' : 'Auto Counter Langsung'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500 dark:text-slate-400">
                  {editorTextStats.totalSentences > 0 ? (
                    <span>
                      {en
                        ? `Sentence rhythm: ${shortPct}% short · ${longPct}% long`
                        : `Ritme kalimat: ${shortPct}% pendek · ${longPct}% panjang`}
                    </span>
                  ) : (
                    <span>
                      {en
                        ? 'Metrics update automatically as you type'
                        : 'Statistik terhitung otomatis saat menulis'}
                    </span>
                  )}
                </div>
              </div>

              {/* 6 Palette-Adaptive Live Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 items-stretch">
                {/* 1. Characters */}
                <div
                  title={
                    en
                      ? `${editorTextStats.characters} total characters (${editorTextStats.charactersNoSpaces} without spaces)`
                      : `${editorTextStats.characters} total karakter (${editorTextStats.charactersNoSpaces} tanpa spasi)`
                  }
                  className="ml-counter-card rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="ml-counter-icon">
                      <Type className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-sm font-extrabold ml-counter-value leading-none">
                      {editorTextStats.characters.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {en ? 'Characters' : 'Karakter'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {editorTextStats.charactersNoSpaces.toLocaleString()}{' '}
                      {en ? 'no space' : 'tanpa spasi'}
                    </span>
                  </div>
                </div>

                {/* 2. Words */}
                <div
                  title={en ? 'Total readable words' : 'Total kata terbaca'}
                  className="ml-counter-card ml-counter-card--alt rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="ml-counter-icon ml-counter-icon--alt">
                      <FileText className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white leading-none">
                      {editorTextStats.words.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {en ? 'Words' : 'Kata'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      ~{calculateReadingTime(contentMd)} {en ? 'min read' : 'mnt baca'}
                    </span>
                  </div>
                </div>

                {/* 3. Long Sentences */}
                <div
                  title={
                    en
                      ? `Long sentences (more than ${SHORT_SENTENCE_MAX_WORDS} words)`
                      : `Kalimat panjang (lebih dari ${SHORT_SENTENCE_MAX_WORDS} kata)`
                  }
                  className="ml-counter-card ml-counter-card--alt rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="ml-counter-icon ml-counter-icon--alt">
                      <AlignLeft className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-sm font-extrabold text-slate-900 dark:text-white leading-none">
                      {editorTextStats.longSentences.toLocaleString()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {en ? 'Long Sent.' : 'Klm. Panjang'}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        &gt;{SHORT_SENTENCE_MAX_WORDS}{en ? 'w' : 'k'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full ml-counter-meter-track overflow-hidden">
                      <div
                        className="h-full ml-counter-meter-fill--alt rounded-full transition-all duration-300"
                        style={{ width: `${longPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* 4. Short Sentences */}
                <div
                  title={
                    en
                      ? `Short sentences (${SHORT_SENTENCE_MAX_WORDS} words or fewer)`
                      : `Kalimat pendek (${SHORT_SENTENCE_MAX_WORDS} kata atau kurang)`
                  }
                  className="ml-counter-card rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="ml-counter-icon">
                      <Zap className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-sm font-extrabold ml-counter-value leading-none">
                      {editorTextStats.shortSentences.toLocaleString()}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-baseline justify-between gap-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        {en ? 'Short Sent.' : 'Klm. Pendek'}
                      </span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400">
                        ≤{SHORT_SENTENCE_MAX_WORDS}{en ? 'w' : 'k'}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full ml-counter-meter-track overflow-hidden">
                      <div
                        className="h-full ml-counter-meter-fill rounded-full transition-all duration-300"
                        style={{ width: `${shortPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* 5. Paragraphs */}
                <div
                  title={en ? 'Total paragraphs' : 'Jumlah paragraf'}
                  className="ml-counter-card rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="ml-counter-icon">
                      <Pilcrow className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-sm font-extrabold ml-counter-value leading-none">
                      {editorTextStats.paragraphs.toLocaleString()}
                    </span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {en ? 'Paragraphs' : 'Paragraf'}
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {avgWordsPerPara > 0
                        ? `~${avgWordsPerPara} ${en ? 'w/p' : 'k/prg'}`
                        : en
                        ? '0 w/p'
                        : '0 k/prg'}
                    </span>
                  </div>
                </div>

                {/* 6. a-zA-Z vs non a-zA-Z Ratio */}
                <div
                  title={
                    en
                      ? `ASCII letters a-zA-Z (${editorTextStats.alphaChars}) vs non a-zA-Z characters (${editorTextStats.nonAlphaChars})`
                      : `Huruf a-zA-Z (${editorTextStats.alphaChars}) vs karakter non a-zA-Z (${editorTextStats.nonAlphaChars})`
                  }
                  className="ml-counter-card ml-counter-card--alt rounded-xl px-3 py-2 flex flex-col justify-between gap-1.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="ml-counter-icon ml-counter-icon--alt">
                      <Percent className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-xs font-extrabold ml-counter-value whitespace-nowrap leading-none">
                      {editorTextStats.alphaRatioLabel}
                    </span>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-700 dark:text-slate-200 truncate">
                        a-zA-Z : non
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {editorTextStats.alphaChars}:{editorTextStats.nonAlphaChars}
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full ml-counter-meter-track overflow-hidden">
                      <div
                        className="h-full ml-counter-meter-fill rounded-full transition-all duration-300"
                        style={{ width: `${editorTextStats.alphaPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Modal Sisipkan Blok Gembok (AES-GCM) */}
      {lockModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Encrypt Secret Section (AES-GCM 256-bit)'
                    : 'Enkripsi Bagian Rahasia (AES-GCM 256-bit)'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setLockModalOpen(false)}
                aria-label={en ? 'Close' : 'Tutup'}
              >
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {en
                  ? 'Padlock Card Label / Hint (Shown Publicly)'
                  : 'Label / Petunjuk Kartu Gembok (Tampil Publik)'}
              </label>
              <input
                type="text"
                value={lockHintLabel}
                onChange={(e) => setLockHintLabel(e.target.value)}
                placeholder={en ? 'e.g. Private Notes' : 'Misal: Catatan Pribadi'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {en
                  ? 'Secret Content to Encrypt (Supports Markdown)'
                  : 'Konten Rahasia yang Akan Dienkripsi (Mendukung Markdown)'}
              </label>
              <textarea
                rows={5}
                value={lockPlainText}
                onChange={(e) => setLockPlainText(e.target.value)}
                placeholder={
                  en
                    ? 'Paste API keys, SSH credentials, or private notes here...'
                    : 'Tempel API key, kredensial SSH, atau catatan privat di sini...'
                }
                className="w-full p-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {en
                  ? 'Padlock Password (Min. 4 characters — known only to you)'
                  : 'Password Pembuka Gembok (Minimal 4 karakter — hanya Anda yang tahu)'}
              </label>
              <input
                type="password"
                value={lockPassword}
                onChange={(e) => setLockPassword(e.target.value)}
                placeholder={en ? 'Enter padlock password...' : 'Masukkan password gembok...'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLockModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                {en ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="button"
                disabled={encrypting}
                onClick={handleInsertEncryptedBlock}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-600 text-white hover:bg-amber-500 disabled:opacity-60"
              >
                {encrypting
                  ? en
                    ? 'Encrypting...'
                    : 'Mengenkripsi...'
                  : en
                  ? 'Encrypt & Insert'
                  : 'Enkripsi & Sisipkan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Rapikan Teks (Dengan Pratinjau Sebelum -> Sesudah) */}
      {formatModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Wand2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  <span>
                    {formatScope === 'selection'
                      ? en
                        ? 'Format Selected Text'
                        : 'Rapikan Teks yang Dipilih'
                      : formatScope === 'all'
                        ? en
                          ? 'Format Note Content'
                          : 'Rapikan Isi Catatan'
                        : en
                        ? 'Paste & Format Text'
                        : 'Tempel & Rapikan Teks'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {en
                    ? 'Clean messy text from WhatsApp chats, ChatGPT/Gemini outputs, or documents into neat article Markdown.'
                    : 'Bersihkan teks berantakan dari chat WhatsApp, salinan ChatGPT/Gemini, atau dokumen agar menjadi format artikel yang rapi.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormatModalOpen(false)}
                aria-label={en ? 'Close' : 'Tutup'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pemilih Jenis Pembersihan */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                {(
                  [
                    { id: 'auto', label: en ? 'Auto' : 'Otomatis' },
                    { id: 'whatsapp', label: en ? 'WhatsApp Chat' : 'Chat WhatsApp' },
                    { id: 'ai', label: en ? 'ChatGPT / Gemini Copy' : 'Salinan ChatGPT / Gemini' },
                    { id: 'cleanup', label: en ? 'Paragraphs & Bullets Only' : 'Paragraf & Poin Saja' },
                  ] as const
                ).map((tabItem) => (
                  <button
                    key={tabItem.id}
                    type="button"
                    onClick={() => setFormatMode(tabItem.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                      formatMode === tabItem.id
                        ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tabItem.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePasteFromClipboardIntoModal}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  <span>{en ? 'Paste from Clipboard' : 'Tempel dari Clipboard'}</span>
                </button>
                {formatRawText && (
                  <button
                    type="button"
                    onClick={() => {
                      setFormatRawText('');
                      if (formatScope === 'all') setFormatScope('insert');
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium rounded-lg text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    {en ? 'Clear' : 'Kosongkan'}
                  </button>
                )}
              </div>
            </div>

            {/* Opsi Praktis */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 dark:text-slate-300">
              {(formatMode === 'auto' || formatMode === 'whatsapp') && (
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={stripWaHeaders}
                    onChange={(e) => setStripWaHeaders(e.target.checked)}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span>
                    {en
                      ? 'Strip WhatsApp timestamps & sender names (e.g. [14:20] Alex:)'
                      : 'Hapus jam & nama pengirim WhatsApp (contoh: [14:20] Budi:)'}
                  </span>
                </label>
              )}
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={unwrapLines}
                  onChange={(e) => setUnwrapLines(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  {en
                    ? 'Join broken line wraps (from PDF/email copies)'
                    : 'Gabungkan baris kalimat yang terpotong (salinan PDF/email)'}
                </span>
              </label>
            </div>

            {clipboardNotice && (
              <p className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
                {clipboardNotice}
              </p>
            )}

            {/* Perbandingan Sebelum & Sesudah */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en
                    ? 'Original Text (edit or paste directly here)'
                    : 'Teks Asli (bisa edit atau tempel langsung di sini)'}
                </label>
                <textarea
                  rows={10}
                  value={formatRawText}
                  onChange={(e) => setFormatRawText(e.target.value)}
                  placeholder={
                    en
                      ? 'Paste WhatsApp chat (*bold*, _italic_), ChatGPT/Gemini replies, or messy text here...'
                      : 'Tempel chat WhatsApp (*tebal*, _miring_), jawaban ChatGPT/Gemini, atau teks berantakan di sini...'
                  }
                  className="w-full p-3 text-xs sm:text-sm font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en
                    ? 'Formatted Result (Live Preview)'
                    : 'Hasil Setelah Dirapikan (Pratinjau Langsung)'}
                </label>
                <textarea
                  rows={10}
                  readOnly
                  value={liveFormatResult.output}
                  placeholder={
                    en
                      ? 'Cleaned and formatted text will appear automatically here...'
                      : 'Hasil teks yang sudah rapi akan muncul otomatis di sini...'
                  }
                  className="w-full p-3 text-xs sm:text-sm font-mono leading-relaxed rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
            </div>

            {/* Ringkasan Perubahan Nyata */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {!formatRawText.trim()
                  ? en
                    ? 'Paste or enter text in the left box to preview the cleanup.'
                    : 'Tempel atau isi teks di kotak sebelah kiri untuk melihat hasil perapiannya.'
                  : liveFormatResult.changed
                    ? en
                      ? `Cleaned: ${
                          liveFormatResult.changes.length > 0
                            ? liveFormatResult.changes.join(' · ')
                            : 'Spacing and text formatting'
                        }.`
                      : `Yang dirapikan: ${
                          liveFormatResult.changes.length > 0
                            ? liveFormatResult.changes.join(' · ')
                            : 'Spasi dan format teks'
                        }.`
                    : en
                    ? 'Text already looks neat — no messy formatting needs changing.'
                    : 'Teks sudah terlihat rapi — tidak ada format berantakan yang perlu diubah.'}
              </p>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setFormatModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {en ? 'Cancel' : 'Batal'}
                </button>
                <button
                  type="button"
                  disabled={!liveFormatResult.output.trim()}
                  onClick={handleApplyFormattedText}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-blue-600 hover:opacity-90 disabled:opacity-40"
                >
                  {formatScope === 'selection'
                    ? en
                      ? 'Apply to Selection'
                      : 'Terapkan ke Teks Pilihan'
                    : formatScope === 'all'
                      ? en
                        ? 'Apply to Entire Editor'
                        : 'Terapkan ke Seluruh Editor'
                      : en
                      ? 'Insert into Editor'
                      : 'Sisipkan ke Editor'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Widget Interaktif Terisolasi (Opsi 1 PoC) */}
      {widgetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Cpu className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    {en
                      ? 'Insert Isolated Interactive Widget (Option 1 PoC)'
                      : 'Sisipkan Widget Alat Interaktif Terisolasi (PoC Opsi 1)'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {en
                    ? 'Runs inside a sandboxed iframe with theme sync & zero-CLS auto-height. Excluded from meta snippets, TOC, and mid-article ad splits, while automatically emitting WebApplication JSON-LD.'
                    : 'Berjalan di dalam kotak terisolasi (sandboxed iframe) dengan sinkron tema & tinggi otomatis anti-CLS. Kode JS diabaikan dari cuplikan meta, TOC, dan pemecah iklan tengah artikel, serta otomatis menambahkan Schema WebApplication.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWidgetModalOpen(false)}
                aria-label={en ? 'Close' : 'Tutup'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Pilihan Preset PoC Jenius */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {en
                  ? 'Ready-to-Run Proof of Concept Presets (Zero External CDN):'
                  : 'Preset Proof of Concept Siap Uji (Tanpa CDN Eksternal):'}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {WIDGET_POC_PRESETS.map((preset) => {
                  const active = selectedPocId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleLoadWidgetPreset(preset)}
                      className={`text-left p-3 rounded-xl border transition-colors ${
                        active
                          ? 'border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {en ? preset.labelEn : preset.labelId}
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                        {en ? preset.descriptionEn : preset.descriptionId}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Pengaturan Metadata & Schema Widget */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Widget Header Title' : 'Judul Header Alat'}
                </label>
                <input
                  type="text"
                  value={widgetTitle}
                  onChange={(e) => setWidgetTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Initial Height (px)' : 'Tinggi Awal (px)'}
                </label>
                <input
                  type="number"
                  min={220}
                  max={1600}
                  value={widgetHeight}
                  onChange={(e) => setWidgetHeight(Number(e.target.value) || 520)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Schema.org Category' : 'Kategori Schema.org'}
                </label>
                <select
                  value={widgetSchemaType}
                  onChange={(e) => setWidgetSchemaType(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="UtilitiesApplication">UtilitiesApplication</option>
                  <option value="FinancialProduct">FinancialProduct</option>
                  <option value="BusinessApplication">BusinessApplication</option>
                  <option value="EducationalApplication">EducationalApplication</option>
                </select>
              </div>
            </div>

            {/* Kode HTML + CSS + JS Widget */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {en
                  ? 'Widget Code (HTML + <style> + <script>)'
                  : 'Kode Widget (HTML + <style> + <script>)'}
              </label>
              <textarea
                rows={11}
                value={widgetCode}
                onChange={(e) => setWidgetCode(e.target.value)}
                spellCheck={false}
                className="w-full p-3 text-xs font-mono leading-relaxed rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
            </div>

            {/* Aksi Modal */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const chosen =
                    WIDGET_POC_PRESETS.find((p) => p.id === selectedPocId) || WIDGET_POC_PRESETS[0];
                  handleLoadFullPocSeoArticle(chosen);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {en
                    ? 'Load Full SEO + AdSense PoC Article & Preview'
                    : 'Muat Artikel PoC SEO Lengkap + Buka Pratinjau'}
                </span>
              </button>

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setWidgetModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {en ? 'Cancel' : 'Batal'}
                </button>
                <button
                  type="button"
                  onClick={handleInsertWidgetBlock}
                  className="px-4 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 transition-colors"
                >
                  {en ? 'Insert Widget into Article' : 'Sisipkan Widget ke Artikel'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Sisipkan Kartu Shopee Affiliate Kontekstual (___sh___) */}
      {shopeeModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 shadow-xl space-y-4 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-orange-600 dark:text-orange-400" />
                  <span>
                    {en
                      ? 'Insert Contextual Shopee Affiliate Card (___sh___)'
                      : 'Sisipkan Kartu Shopee Affiliate Kontekstual (___sh___)'}
                  </span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {en
                    ? 'Places an affiliate card at the exact golden spot in your article (for example right before a summary table) with per-article Angle Shifting copywriting. Automatically suppresses duplicate mid-article auto-rotation.'
                    : 'Menempatkan kartu afiliasi tepat di titik emas artikel (misal sebelum tabel ringkasan atau setelah subjudul kunci) dengan copywriting Angle Shifting khusus artikel ini. Slot mid otomatis tidak akan tampil ganda.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShopeeModalOpen(false)}
                aria-label={en ? 'Close' : 'Tutup'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(!normalizedShopeeRotator.enabled || activeShopeePool.length === 0) && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  {activeShopeePool.length === 0
                    ? en
                      ? 'Your Shopee product pool is currently empty. You can still insert a ___sh___ block now, then add products in Menu 9 (Shopee Affiliate).'
                      : 'Pool produk Shopee masih kosong. Anda tetap bisa menyisipkan blok ___sh___ sekarang, lalu tambahkan produk di Menu 9 (Shopee Affiliate).'
                    : en
                    ? 'Master Shopee Affiliate switch in Menu 9 is currently OFF — the block will render in this Editor Preview, and go live automatically once switched ON.'
                    : 'Saklar utama Shopee Affiliate di Menu 9 sedang OFF — kartu tetap bisa dipratinjau di sini, dan otomatis tampil di publik begitu saklar diaktifkan.'}
                </span>
              </div>
            )}

            {/* 0. Pilih Titik Sisip di Artikel (Dropdown Berbasis Bagian / Heading) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {en
                    ? 'Insertion Point in Article (Auto-Detected Sections)'
                    : 'Titik Sisip di Artikel (Deteksi Bagian Otomatis)'}
                </label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {markdownInsertionTargets.length > 0
                    ? en
                      ? `${Math.round(markdownInsertionTargets.length / 2)} headings detected`
                      : `${Math.round(markdownInsertionTargets.length / 2)} subjudul terdeteksi`
                    : en
                    ? 'Cursor placement active'
                    : 'Mode posisi kursor aktif'}
                </span>
              </div>
              <select
                value={shopeeInsertTargetKey}
                onChange={(e) => setShopeeInsertTargetKey(e.target.value)}
                className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                <option value="cursor">
                  {en
                    ? 'At current cursor position in editor'
                    : 'Di posisi kursor saat ini di editor'}
                </option>
                {markdownInsertionTargets.map((target) => (
                  <option key={target.key} value={target.key}>
                    {target.label} ({en ? `line ${target.lineNumber}` : `baris ${target.lineNumber}`})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {selectedShopeeInsertionTarget
                  ? en
                    ? `Will insert cleanly around line ${selectedShopeeInsertionTarget.lineNumber} (${selectedShopeeInsertionTarget.label}) without breaking paragraphs.`
                    : `Akan disisipkan rapi pada baris ${selectedShopeeInsertionTarget.lineNumber} (${selectedShopeeInsertionTarget.label}) tanpa memotong kalimat.`
                  : markdownInsertionTargets.length === 0
                  ? en
                    ? 'Tip: Add ## Subheadings in your article to unlock one-click section placement in this dropdown.'
                    : 'Tips: Tambahkan subjudul (## ...) di artikel agar pilihan "Setelah bagian / Sebelum" muncul otomatis di sini.'
                  : en
                  ? 'Tip: Pick "After section" or "Before" above to place cards right at golden spots (like before a summary or references) without scrolling.'
                  : 'Tips: Pilih "Setelah bagian" atau "Sebelum" di atas untuk langsung menaruh kartu di titik emas (misal sebelum ringkasan atau referensi) tanpa mencari manual.'}
              </p>
            </div>

            {/* 1. Pilih Produk, Gaya Kartu & Format Shortcode */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Target Product from Pool' : 'Pilih Produk dari Pool (Menu 9)'}
                </label>
                <select
                  value={shopeeBlockProductId}
                  onChange={(e) => setShopeeBlockProductId(e.target.value)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">
                    {en
                      ? 'Auto-Match (Highest Score for This Article)'
                      : 'Auto-Match (Pilih Produk Skor Tertinggi Otomatis)'}
                  </option>
                  {activeShopeePool.map((item) => {
                    const idx = normalizedShopeeRotator.items.findIndex((it) => it.id === item.id);
                    const num = item.catalogIndex || idx + 1;
                    return (
                      <option key={item.id} value={item.id}>
                        #{num} — {item.title}
                      </option>
                    );
                  })}
                </select>
                {loadingD1CatalogExtra && (
                  <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    {en ? 'Loading full D1 product catalog...' : 'Memuat katalog produk D1 lengkap...'}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Display Variant' : 'Gaya Tampilan'}
                </label>
                <select
                  value={shopeeBlockMode}
                  onChange={(e) => setShopeeBlockMode(e.target.value as ShopeeRotatorDisplayMode)}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="auto">{en ? 'Follow Global Setting' : 'Ikuti Pengaturan Global'}</option>
                  <option value="card">{en ? 'Full Product Card' : 'Kartu Produk Lengkap'}</option>
                  <option value="link">{en ? 'Compact Native Link Callout' : 'Link Callout Ringan (Native)'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Shortcode Syntax' : 'Format Shortcode'}
                </label>
                <select
                  value={shopeeBlockSyntax}
                  onChange={(e) =>
                    setShopeeBlockSyntax(e.target.value === 'structured' ? 'structured' : 'simple')
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="simple">
                    {en ? 'Easy (___sh___)' : 'Mudah (___sh___)'}
                  </option>
                  <option value="structured">
                    {en ? 'Advanced (:::sh{...}:::)' : 'Lanjutan (:::sh{...}:::)'}
                  </option>
                </select>
              </div>
            </div>

            {/* 2. Generator Angle Shifting (Growth Hack Copywriting) */}
            <div className="rounded-xl border border-orange-200/90 dark:border-orange-900/60 bg-orange-50/70 dark:bg-orange-950/20 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-900 dark:text-orange-200">
                  <Sparkles className="w-4 h-4 text-orange-600 dark:text-orange-400 shrink-0" />
                  <span>
                    {en
                      ? '1-Click Angle Shifting Copywriting Helper'
                      : 'Asisten Angle Shifting 1-Klik (Sesuaikan Sudut Pandang Artikel)'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyShopeeAnglePrompt}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded-lg border border-orange-300 dark:border-orange-700 bg-white dark:bg-slate-950 text-orange-800 dark:text-orange-200 hover:bg-orange-100/70 transition-colors"
                >
                  {shopeePromptCopied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {shopeePromptCopied
                      ? en
                        ? 'AI Prompt Copied!'
                        : 'Prompt AI Tersalin!'
                      : en
                      ? 'Copy AI Angle Prompt'
                      : 'Salin Prompt AI Custom'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {shopeeAnglePresets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setShopeeBlockHook(preset.hook);
                      setShopeeBlockDesc(preset.desc);
                      setShopeeBlockCta(preset.cta);
                      setShopeeBlockBadge(preset.badge);
                    }}
                    className="text-left p-2.5 rounded-lg border border-orange-200/80 dark:border-orange-900/50 bg-white dark:bg-slate-950 hover:border-orange-400 dark:hover:border-orange-600 transition-colors"
                  >
                    <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                      {preset.label}
                    </div>
                    <div className="text-[10px] text-slate-600 dark:text-slate-400 line-clamp-2 mt-0.5">
                      {preset.hook}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Override Kontekstual Khusus Artikel Ini */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en
                    ? 'Contextual Hook / Lead-In Sentence (Optional, max 260 chars)'
                    : 'Kalimat Pengantar / Hook Kontekstual (Opsional, maks 260 karakter)'}
                </label>
                <textarea
                  rows={2}
                  maxLength={260}
                  value={shopeeBlockHook}
                  onChange={(e) => setShopeeBlockHook(e.target.value)}
                  placeholder={
                    shopeeAutoFallbackHook && shopeeAnglePresets[0]?.hook
                      ? en
                        ? `Smart default active: "${shopeeAnglePresets[0].hook}"`
                        : `Default cerdas aktif: "${shopeeAnglePresets[0].hook}"`
                      : en
                      ? 'e.g. Want to practice AI literacy at home during school break? Start with this practical guide:'
                      : 'Misal: Ingin mulai melatih literasi AI di rumah bersama anak selama liburan sekolah? Pelajari panduan praktisnya di sini:'
                  }
                  className="w-full p-2.5 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <label className="mt-1.5 inline-flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={shopeeAutoFallbackHook}
                    onChange={(e) => setShopeeAutoFallbackHook(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 text-orange-600 focus:ring-orange-500"
                  />
                  <span>
                    {en
                      ? 'Smart default: auto-fill contextual topic hook when left empty'
                      : 'Default cerdas: pakai kalimat pengantar bawaan topik jika kolom hook dikosongkan'}
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en
                    ? 'Override Product Title (leave blank for master)'
                    : 'Override Judul Produk (kosong = pakai master)'}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={shopeeBlockTitle}
                  onChange={(e) => setShopeeBlockTitle(e.target.value)}
                  placeholder={selectedShopeeBaseProduct.title}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {en
                      ? 'Override CTA Button (leave blank for master)'
                      : 'Override Teks Tombol CTA (kosong = master)'}
                  </label>
                  <span className="text-[10px] font-mono text-slate-400">
                    {shopeeBlockCta.length}/80
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={shopeeBlockCta}
                  onChange={(e) => setShopeeBlockCta(e.target.value)}
                  placeholder={
                    selectedShopeeBaseProduct.ctaLabel ||
                    normalizedShopeeRotator.defaultCtaLabel ||
                    (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID)
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                  {en ? 'Smart default when empty:' : 'Default aman jika kosong:'}{' '}
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    {selectedShopeeBaseProduct.ctaLabel ||
                      normalizedShopeeRotator.defaultCtaLabel ||
                      (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID)}
                  </span>
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en
                    ? 'Override Short Description (leave blank for master)'
                    : 'Override Deskripsi Singkat (kosong = master)'}
                </label>
                <input
                  type="text"
                  maxLength={400}
                  value={shopeeBlockDesc}
                  onChange={(e) => setShopeeBlockDesc(e.target.value)}
                  placeholder={selectedShopeeBaseProduct.description || (en ? 'Optional benefit summary...' : 'Ringkasan manfaat produk...')}
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en
                    ? 'Override Transparency / Urgency Badge (optional)'
                    : 'Override Label Badge (opsional, maks 32 kar)'}
                </label>
                <input
                  type="text"
                  maxLength={32}
                  value={shopeeBlockBadge}
                  onChange={(e) => setShopeeBlockBadge(e.target.value)}
                  placeholder={
                    selectedShopeeBaseProduct.badge ||
                    normalizedShopeeRotator.defaultTransparencyLabel
                  }
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {/* 4. Pratinjau Kartu Langsung */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {en ? 'Live Card Preview' : 'Pratinjau Tampilan di Artikel'}
              </div>
              <ShopeeAffiliateCard
                item={shopeePreviewResolvedItem}
                rotator={normalizedShopeeRotator}
                noteSlug={slug || 'preview-draft'}
                placement="mid"
                hookText={effectiveShopeeHook}
                variantOverride={
                  shopeeBlockMode === 'card' || shopeeBlockMode === 'link'
                    ? shopeeBlockMode
                    : undefined
                }
                language={language}
                previewMode
              />
            </div>

            {/* 5. Kode yang Dihasilkan & Contekan Ketik Manual ___sh___ */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {en ? 'Generated Shortcode' : 'Kode yang Akan Disisipkan'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {en
                    ? 'Tip: plain ___ alone on a line stays a normal divider.'
                    : 'Catatan: ___ saja di satu baris tetap menjadi garis pemisah biasa.'}
                </span>
              </div>
              <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 overflow-x-auto whitespace-pre-wrap break-words">
                {generatedShopeeMarkup}
              </pre>
              <div className="text-[11px] text-slate-600 dark:text-slate-400 grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                <div>
                  <code className="font-mono text-orange-700 dark:text-orange-300">___sh___</code>{' '}
                  — {en ? 'Auto-pick best matching product' : 'Pilih otomatis produk paling cocok'}
                </div>
                <div>
                  <code className="font-mono text-orange-700 dark:text-orange-300">___sh #1___</code>{' '}
                  — {en ? 'Pick product #1 (or #keyword)' : 'Pilih produk #1 (atau #kata-kunci)'}
                </div>
                <div className="sm:col-span-2">
                  <code className="font-mono text-orange-700 dark:text-orange-300">
                    ___sh #1 | {en ? 'Intro hook sentence...' : 'Kalimat pengantar...'} |{' '}
                    {en ? 'Button text' : 'Teks tombol'}___
                  </code>{' '}
                  — {en ? 'Custom hook & CTA in 1 line' : 'Hook & tombol CTA khusus dalam 1 baris'}
                </div>
              </div>
            </div>

            {/* Aksi Modal */}
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShopeeModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                {en ? 'Cancel' : 'Batal'}
              </button>
              <button
                type="button"
                onClick={handleInsertShopeeBlock}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-orange-600 text-white hover:bg-orange-500 transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>
                  {shopeeBlockSyntax === 'simple'
                    ? en
                      ? 'Insert Affiliate Block (___sh___)'
                      : 'Sisipkan Blok Afiliasi (___sh___)'
                    : en
                    ? 'Insert Affiliate Block (:::sh)'
                    : 'Sisipkan Blok Afiliasi (:::sh)'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
