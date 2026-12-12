import {
  AlertTriangle,
  Bold,
  ClipboardPaste,
  Code2,
  Eye,
  Heading2,
  ImagePlus,
  Italic,
  Lock,
  Redo2,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Sparkles,
  Table,
  Trash2,
  Undo2,
  Wand2,
  X,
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
  calculateReadingTime,
  countLockedBlocks,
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
  cleanAndFormatText,
  detectPasteSource,
  type FormatMode,
  type PasteSourceHint,
} from '../lib/smartPaste';
import type { StorageAdapter } from '../lib/storage/adapter';
import type {
  CoverDisplayMode,
  DevLogConfig,
  Note,
  NoteStatus,
  SiteLanguage,
} from '../types/note';
import { LockedBlockCard } from './LockedBlockCard';

interface NoteEditorProps {
  initialNote?: Note | null;
  defaultAuthor: string;
  language?: SiteLanguage;
  siteConfig?: DevLogConfig['site'];
  isDark?: boolean;
  storage: StorageAdapter;
  existingTags?: string[];
  onSaveSuccess: (saved: Note) => void;
  onCancel: () => void;
  onStateChange?: (state: { saving: boolean; status: NoteStatus }) => void;
  onRegisterSubmit?: (submitFn: (() => void) | null) => void;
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
  isDark = false,
  storage,
  existingTags = [],
  onSaveSuccess,
  onCancel,
  onStateChange,
  onRegisterSubmit,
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
            <div className="px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
              <span>
                {en
                  ? 'Tip: Drag & drop images or press Ctrl+V for automatic WebP compression'
                  : 'Tip: Tarik & lepas gambar atau tekan Ctrl+V untuk kompresi WebP otomatis'}
              </span>
              <span>
                {en
                  ? `${countLockedBlocks(contentMd)} locked blocks · Est. ${calculateReadingTime(contentMd)} min read`
                  : `${countLockedBlocks(contentMd)} blok terkunci · Estimasi ${calculateReadingTime(contentMd)} menit baca`}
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
    </form>
  );
}
