import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  FileCode2,
  FileText,
  FileUp,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import type { HeroCoverResolution } from '../lib/heroCoverGenerator';
import {
  IMPORT_JSON_TEMPLATE,
  IMPORT_JSON_TEMPLATE_EN,
  IMPORT_MARKDOWN_TEMPLATE,
  IMPORT_MARKDOWN_TEMPLATE_EN,
  parseAndVerifyImportInputs,
  runStagedImportBatch,
  validateImportFiles,
  type FileValidationIssue,
  type ImportAutoCoverMode,
  type ImportDuplicatePolicy,
  type ImportInputFormat,
  type ImportOptions,
  type ImportSourceInput,
  type ImportStatusPolicy,
  type StagedImportItem,
} from '../lib/noteImporter';
import type { StorageAdapter } from '../lib/storage/adapter';
import type { DevLogConfig, Note, SiteLanguage } from '../types/note';

interface LoadedImportFile {
  id: string;
  name: string;
  size: number;
  text: string;
}

interface NoteImportPanelProps {
  onBack: () => void;
  existingNotes: Note[];
  siteConfig: DevLogConfig['site'];
  defaultAuthor: string;
  language: SiteLanguage;
  isDark: boolean;
  storage: StorageAdapter;
  en: boolean;
  onBatchComplete: (importedNotes: Note[]) => Promise<void> | void;
}

const STAGE_PAGE_SIZE = 15;

export const NoteImportPanel: React.FC<NoteImportPanelProps> = ({
  onBack,
  existingNotes,
  siteConfig,
  defaultAuthor,
  language,
  isDark,
  storage,
  en,
  onBatchComplete,
}) => {
  const canPersistMedia = storage.canPersistMediaPermanently();

  const [inputTab, setInputTab] = useState<'file' | 'paste'>('file');
  const [loadedFiles, setLoadedFiles] = useState<LoadedImportFile[]>([]);
  const [showAllFileChips, setShowAllFileChips] = useState(false);
  const [rejectedFiles, setRejectedFiles] = useState<FileValidationIssue[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [showSchemaHelp, setShowSchemaHelp] = useState(false);

  // Automation & Batch Options
  const [format, setFormat] = useState<ImportInputFormat>('auto');
  const [duplicatePolicy, setDuplicatePolicy] = useState<ImportDuplicatePolicy>('skip');
  const [statusPolicy, setStatusPolicy] = useState<ImportStatusPolicy>('per-item');
  const [autoTitleFormat, setAutoTitleFormat] = useState(true);
  const [autoFormatContent, setAutoFormatContent] = useState(true);
  const [autoFixBodyH1, setAutoFixBodyH1] = useState(true);
  const [autoGenerateTags, setAutoGenerateTags] = useState(true);
  const [autoGenerateSummary, setAutoGenerateSummary] = useState(true);
  const [autoCoverMode, setAutoCoverMode] = useState<ImportAutoCoverMode>(
    canPersistMedia ? 'missing-inline' : 'off'
  );
  const [coverResolution, setCoverResolution] = useState<HeroCoverResolution>(720);
  const [batchChunkSize, setBatchChunkSize] = useState<number>(0);

  // Staged Verification & Execution State
  const [stagedItems, setStagedItems] = useState<StagedImportItem[] | null>(null);
  const [fatalErrors, setFatalErrors] = useState<string[]>([]);
  const [parseFileErrors, setParseFileErrors] = useState<FileValidationIssue[]>([]);
  const [stageFilter, setStageFilter] = useState<'all' | 'valid' | 'invalid'>('all');
  const [stagePage, setStagePage] = useState<number>(1);
  const [expandedUid, setExpandedUid] = useState<string | null>(null);

  const [isRunning, setIsRunning] = useState(false);
  const [runProgress, setRunProgress] = useState({
    processed: 0,
    total: 0,
    succeeded: 0,
    failed: 0,
  });
  const [runNotice, setRunNotice] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const controlSignalRef = useRef<'run' | 'pause' | 'stop'>('run');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasCommittedAnyRef = useRef(false);
  const stageSectionRef = useRef<HTMLDivElement | null>(null);

  const importOptions: ImportOptions = useMemo(
    () => ({
      format,
      duplicatePolicy,
      statusPolicy,
      autoTitleFormat,
      autoFormatContent,
      autoFixBodyH1,
      autoGenerateTags,
      autoGenerateSummary,
      autoCoverMode,
      coverResolution,
      batchChunkSize,
      defaultAuthor: defaultAuthor || siteConfig.author || 'Developer Owner',
      language,
      en,
    }),
    [
      format,
      duplicatePolicy,
      statusPolicy,
      autoTitleFormat,
      autoFormatContent,
      autoFixBodyH1,
      autoGenerateTags,
      autoGenerateSummary,
      autoCoverMode,
      coverResolution,
      batchChunkSize,
      defaultAuthor,
      siteConfig.author,
      language,
      en,
    ]
  );

  const handleBackSafe = () => {
    if (isRunning) return;
    onBack();
  };

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const arr = Array.from(fileList);
    if (arr.length === 0) return;

    const { accepted, rejected } = validateImportFiles(arr, en);
    setRejectedFiles(rejected);

    const readResults: LoadedImportFile[] = [];
    const extraRejections: FileValidationIssue[] = [];

    for (const file of accepted) {
      try {
        const text = await file.text();
        if (!text.trim()) {
          extraRejections.push({
            fileName: file.name,
            reason: en ? 'File contains only whitespace.' : 'Isi file kosong (hanya spasi).',
          });
          continue;
        }
        readResults.push({
          id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2, 7)}`,
          name: file.name,
          size: file.size,
          text,
        });
      } catch {
        extraRejections.push({
          fileName: file.name,
          reason: en
            ? 'Unable to read file as UTF-8 text.'
            : 'Gagal membaca isi file sebagai teks UTF-8.',
        });
      }
    }

    if (extraRejections.length > 0) {
      setRejectedFiles((prev) => [...prev, ...extraRejections]);
    }
    if (readResults.length > 0) {
      setLoadedFiles((prev) => [...prev, ...readResults]);
      setStagedItems(null);
      setRunNotice(null);
      setStagePage(1);
    }
  };

  const handleVerifyAndStage = (customOptions?: ImportOptions) => {
    const opts = customOptions || importOptions;
    const sources: ImportSourceInput[] = [];

    if (inputTab === 'file') {
      for (const f of loadedFiles) {
        sources.push({
          kind: 'file',
          fileName: f.name,
          fileSize: f.size,
          rawText: f.text,
        });
      }
    } else if (pasteText.trim()) {
      sources.push({
        kind: 'text',
        rawText: pasteText,
        sourceName: en ? 'Pasted Input' : 'Teks Input',
      });
    }

    const res = parseAndVerifyImportInputs(sources, existingNotes, siteConfig, opts);
    setFatalErrors(res.fatalErrors);
    setParseFileErrors(res.fileErrors);
    setStagedItems(res.items);
    setStagePage(1);
    setStageFilter(res.summaryStats.invalid > 0 && res.summaryStats.valid === 0 ? 'invalid' : 'all');
    setRunNotice(null);
    setRunProgress({ processed: 0, total: 0, succeeded: 0, failed: 0 });

    window.setTimeout(() => {
      stageSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleLoadSampleTemplate = (kind: 'json' | 'markdown') => {
    setInputTab('paste');
    setFormat(kind);
    setPasteText(
      kind === 'json'
        ? en
          ? IMPORT_JSON_TEMPLATE_EN
          : IMPORT_JSON_TEMPLATE
        : en
        ? IMPORT_MARKDOWN_TEMPLATE_EN
        : IMPORT_MARKDOWN_TEMPLATE
    );
    setStagedItems(null);
    setFatalErrors([]);
    setRunNotice(null);
  };

  const handleDownloadTemplate = (kind: 'json' | 'markdown') => {
    const content =
      kind === 'json'
        ? en
          ? IMPORT_JSON_TEMPLATE_EN
          : IMPORT_JSON_TEMPLATE
        : en
        ? IMPORT_MARKDOWN_TEMPLATE_EN
        : IMPORT_MARKDOWN_TEMPLATE;
    const filename =
      kind === 'json' ? 'mindlog-import-template.json' : 'mindlog-import-template.md';
    const blob = new Blob([content], {
      type: kind === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleToggleSelectItem = (uid: string) => {
    if (isRunning) return;
    setStagedItems((prev) =>
      prev
        ? prev.map((it) =>
            it.uid === uid && it.valid && it.execStatus !== 'success'
              ? { ...it, selected: !it.selected }
              : it
          )
        : prev
    );
  };

  const handleSelectAllValid = (selected: boolean) => {
    if (isRunning) return;
    setStagedItems((prev) =>
      prev
        ? prev.map((it) =>
            it.valid && it.execStatus !== 'success' ? { ...it, selected } : it
          )
        : prev
    );
  };

  const handleExecuteImport = async () => {
    if (!stagedItems || isRunning) return;
    const runnableCount = stagedItems.filter(
      (it) => it.valid && it.selected && (it.execStatus === 'pending' || it.execStatus === 'failed')
    ).length;
    if (runnableCount === 0) return;

    setIsRunning(true);
    setRunNotice(null);
    controlSignalRef.current = 'run';
    setRunProgress({
      processed: 0,
      total: batchChunkSize > 0 ? Math.min(runnableCount, batchChunkSize) : runnableCount,
      succeeded: 0,
      failed: 0,
    });

    const result = await runStagedImportBatch(
      stagedItems,
      importOptions,
      storage,
      siteConfig,
      isDark,
      {
        onItemUpdate: (uid, patch) => {
          setStagedItems((prev) =>
            prev
              ? prev.map((it) => (it.uid === uid ? { ...it, ...patch } : it))
              : prev
          );
        },
        onProgress: (prog) => {
          setRunProgress(prog);
        },
        getControlSignal: () => controlSignalRef.current,
      }
    );

    setIsRunning(false);

    if (result.succeededNotes.length > 0) {
      hasCommittedAnyRef.current = true;
      await onBatchComplete(result.succeededNotes);
    }

    if (result.stoppedByUser) {
      setRunNotice({
        type: 'warning',
        text: en
          ? `Import stopped. ${result.succeededNotes.length} article(s) saved, ${result.remainingPending} left unimported.`
          : `Impor dihentikan. ${result.succeededNotes.length} artikel tersimpan, ${result.remainingPending} tersisa belum diproses.`,
      });
    } else if (result.pausedByUser) {
      setRunNotice({
        type: 'warning',
        text: en
          ? `Import paused. ${result.succeededNotes.length} article(s) saved in this stage, ${result.remainingPending} remaining.`
          : `Impor dijeda. ${result.succeededNotes.length} artikel tersimpan pada tahap ini, ${result.remainingPending} artikel tersisa.`,
      });
    } else if (result.failedCount > 0) {
      setRunNotice({
        type: 'error',
        text: en
          ? `Stage completed with ${result.succeededNotes.length} succeeded and ${result.failedCount} failed. Check the failure reason on red rows below.`
          : `Tahap selesai: ${result.succeededNotes.length} berhasil, ${result.failedCount} gagal. Periksa alasan kegagalan pada baris merah di bawah.`,
      });
    } else if (result.remainingPending > 0) {
      setRunNotice({
        type: 'success',
        text: en
          ? `Stage completed: ${result.succeededNotes.length} article(s) imported! ${result.remainingPending} article(s) remaining in queue — tap import to run the next stage.`
          : `Tahap selesai: ${result.succeededNotes.length} artikel berhasil diimpor! Tersisa ${result.remainingPending} artikel lagi — ketuk tombol impor untuk tahap berikutnya.`,
      });
    } else {
      setRunNotice({
        type: 'success',
        text: en
          ? `All ${result.succeededNotes.length} article(s) imported successfully!`
          : `Seluruh ${result.succeededNotes.length} artikel berhasil diimpor ke database!`,
      });
    }
  };

  const stats = useMemo(() => {
    const list = stagedItems || [];
    const total = list.length;
    const valid = list.filter((i) => i.valid).length;
    const invalid = total - valid;
    const selectedPending = list.filter(
      (i) => i.valid && i.selected && (i.execStatus === 'pending' || i.execStatus === 'failed')
    ).length;
    const succeeded = list.filter((i) => i.execStatus === 'success').length;
    const failedExec = list.filter((i) => i.execStatus === 'failed').length;
    const heroCoverNeeded = list.filter(
      (i) => i.valid && i.selected && i.needsHeroCover && i.execStatus !== 'success'
    ).length;
    const overwriteCount = list.filter((i) => i.valid && i.selected && i.willOverwrite).length;
    return {
      total,
      valid,
      invalid,
      selectedPending,
      succeeded,
      failedExec,
      heroCoverNeeded,
      overwriteCount,
    };
  }, [stagedItems]);

  const filteredItems = useMemo(() => {
    if (!stagedItems) return [];
    if (stageFilter === 'valid') return stagedItems.filter((i) => i.valid);
    if (stageFilter === 'invalid') return stagedItems.filter((i) => !i.valid || i.execStatus === 'failed');
    return stagedItems;
  }, [stagedItems, stageFilter]);

  const totalStagePages = Math.max(1, Math.ceil(filteredItems.length / STAGE_PAGE_SIZE));
  const safeStagePage = Math.min(stagePage, totalStagePages);
  const paginatedItems = useMemo(() => {
    const start = (safeStagePage - 1) * STAGE_PAGE_SIZE;
    return filteredItems.slice(start, start + STAGE_PAGE_SIZE);
  }, [filteredItems, safeStagePage]);

  const hasReadyInput =
    inputTab === 'file' ? loadedFiles.length > 0 : pasteText.trim().length > 0;

  const visibleFileChips = showAllFileChips ? loadedFiles : loadedFiles.slice(0, 8);

  return (
    <section
      aria-labelledby="import-workspace-title"
      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 overflow-hidden"
    >
      {/* Inline Workspace Top Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            disabled={isRunning}
            onClick={handleBackSafe}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white mb-2 py-1 disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{en ? 'Back to Notes List' : 'Kembali ke Daftar Catatan'}</span>
          </button>

          <div className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-[var(--ml-accent-text)] shrink-0" />
            <h2
              id="import-workspace-title"
              className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white leading-snug"
            >
              {en
                ? 'Import Articles (Single & Batch / Staged)'
                : 'Impor Artikel (Satuan & Massal / Staged)'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            {en
              ? 'Import 1 or 100+ JSON or Markdown articles at once with automatic slug, tags, meta description, dates, and Square Hero Cover generation.'
              : 'Impor 1 hingga 100+ artikel JSON atau Markdown sekaligus atau bertahap lengkap dengan auto-judul, slug, tags, meta deskripsi, tanggal, dan Cover Hero Persegi.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowSchemaHelp((v) => !v)}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 w-full sm:w-auto"
        >
          <span>{en ? 'Format Specs & Guide' : 'Panduan Format Impor'}</span>
          {showSchemaHelp ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </button>
      </div>

      {/* Natural-Scroll Inline Body */}
      <div className="p-4 sm:p-6 space-y-5">
        {/* Collapsible Schema / Format Guide */}
        {showSchemaHelp && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-4 text-xs text-slate-700 dark:text-slate-300 space-y-2.5">
            <p className="font-semibold text-slate-900 dark:text-white">
              {en
                ? 'Supported Import Formats & Auto-Populated Article Architecture'
                : 'Format Impor yang Didukung & Piranti Artikel Otomatis'}
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong>JSON (1–100+ artikel):</strong>{' '}
                {en
                  ? 'Supports a single article object {...}, an array [{...}, {...}], or { "articles": [...] } / { "notes": [...] }.'
                  : 'Mendukung 1 objek artikel {...}, array [{...}, {...}], atau { "articles": [...] } / { "notes": [...] }.'}
              </li>
              <li>
                <strong>Markdown / TXT:</strong>{' '}
                {en
                  ? 'Upload 1–100+ .md/.txt files at once, OR paste multiple articles separated by ===ARTICLE=== (or consecutive YAML --- frontmatter headers).'
                  : 'Upload 1–100+ file .md/.txt sekaligus, ATAU tempel banyak artikel dipisahkan baris ===ARTICLE=== (atau blok frontmatter --- berurutan).'}
              </li>
              <li>
                <strong>{en ? 'Required vs Auto-Filled Fields:' : 'Kolom Wajib vs Otomatis:'}</strong>{' '}
                {en
                  ? 'Only "title" (or leading # H1) and "contentMd" ("content"/"body") are required. Missing "slug", "tags", "summary" (SEO meta description), "createdAt", "author", "status", and "Square Hero Cover" are generated automatically.'
                  : 'Hanya "title" (atau # H1 di awal teks) dan "contentMd" ("content"/"body") yang wajib ada. "slug", "tags", "summary" (meta description SEO), "createdAt", "author", "status", dan "Cover Hero Persegi" otomatis dibuat bila dikosongkan.'}
              </li>
            </ul>
            <div className="pt-1 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => handleDownloadTemplate('json')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{en ? 'Download JSON Template' : 'Unduh Template JSON'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadTemplate('markdown')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{en ? 'Download Markdown Template' : 'Unduh Template Markdown'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Input Mode Switcher & Quick Templates */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="grid grid-cols-2 sm:inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-slate-100/70 dark:bg-slate-950 w-full md:w-auto">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                setInputTab('file');
                setStagedItems(null);
                setFatalErrors([]);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] text-xs font-semibold rounded-lg transition-colors ${
                inputTab === 'file'
                  ? 'ml-accent-bg shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileUp className="w-4 h-4 shrink-0" />
              <span className="truncate">{en ? 'Upload Files' : 'Upload File'}</span>
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => {
                setInputTab('paste');
                setStagedItems(null);
                setFatalErrors([]);
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[42px] text-xs font-semibold rounded-lg transition-colors ${
                inputTab === 'paste'
                  ? 'ml-accent-bg shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FileCode2 className="w-4 h-4 shrink-0" />
              <span className="truncate">{en ? 'Paste Textbox' : 'Kotak Teks'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleDownloadTemplate('json')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'JSON Sample' : 'Contoh JSON'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleDownloadTemplate('markdown')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{en ? 'MD Sample' : 'Contoh MD'}</span>
            </button>
          </div>
        </div>

        {/* Input Source Area */}
        {inputTab === 'file' ? (
          <div className="space-y-3">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!isRunning) setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                if (!isRunning && e.dataTransfer.files?.length) {
                  void handleFilesSelected(e.dataTransfer.files);
                }
              }}
              className={`rounded-xl border-2 border-dashed p-5 sm:p-7 text-center transition-colors ${
                isDragging
                  ? 'border-[var(--ml-accent)] bg-slate-100/80 dark:bg-slate-800/70'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".json,.md,.markdown,.txt"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFilesSelected(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <FileUp className="w-8 h-8 mx-auto text-slate-400 mb-2" />
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                {en
                  ? 'Tap to pick or drag .json, .md, .txt files'
                  : 'Pilih atau tarik file .json, .md, atau .txt ke sini'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-xl mx-auto">
                {en
                  ? 'Supports 1 JSON file containing 100 articles OR up to 100+ separate Markdown/text files at once.'
                  : 'Mendukung 1 file JSON berisi 100 artikel sekaligus maupun hingga 100+ file Markdown/teks terpisah.'}
              </p>
              <button
                type="button"
                disabled={isRunning}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] w-full sm:w-auto text-xs font-semibold rounded-lg ml-cta-btn disabled:opacity-40"
              >
                <Upload className="w-4 h-4" />
                <span>{en ? 'Select Files' : 'Pilih File dari Perangkat'}</span>
              </button>
            </div>

            {loadedFiles.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-950/60 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    {en
                      ? `${loadedFiles.length} file(s) ready to verify`
                      : `${loadedFiles.length} file siap diverifikasi`}
                  </span>
                  <div className="flex items-center gap-3">
                    {loadedFiles.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setShowAllFileChips((v) => !v)}
                        className="text-xs font-medium text-[var(--ml-accent-text)] hover:underline"
                      >
                        {showAllFileChips
                          ? en
                            ? 'Show fewer'
                            : 'Ringkas'
                          : en
                          ? `Show all (${loadedFiles.length})`
                          : `Lihat semua (${loadedFiles.length})`}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => {
                        setLoadedFiles([]);
                        setRejectedFiles([]);
                        setStagedItems(null);
                      }}
                      className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline disabled:opacity-40"
                    >
                      {en ? 'Clear all' : 'Kosongkan'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {visibleFileChips.map((f) => (
                    <div
                      key={f.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 max-w-full"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate font-mono max-w-[160px] sm:max-w-[220px]">
                        {f.name}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        ({Math.max(1, Math.round(f.size / 1024))} KB)
                      </span>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => {
                          setLoadedFiles((prev) => prev.filter((item) => item.id !== f.id));
                          setStagedItems(null);
                        }}
                        className="text-slate-400 hover:text-red-500 p-0.5 ml-0.5 shrink-0"
                        aria-label={en ? `Remove ${f.name}` : `Hapus ${f.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(rejectedFiles.length > 0 || parseFileErrors.length > 0) && (
              <div className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/80 dark:bg-red-950/30 p-3.5 space-y-1.5">
                <p className="text-xs font-bold text-red-800 dark:text-red-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    {en
                      ? 'Rejected Files & Reasons:'
                      : 'File yang Tidak Dapat Diproses & Alasannya:'}
                  </span>
                </p>
                <ul className="space-y-1.5 text-xs text-red-700 dark:text-red-300">
                  {[...rejectedFiles, ...parseFileErrors].map((rf, i) => (
                    <li key={`${rf.fileName}-${i}`} className="break-words">
                      <span className="font-mono font-semibold">{rf.fileName}: </span>
                      <span>{rf.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="batch-paste-textarea"
                className="text-xs font-semibold text-slate-700 dark:text-slate-200 leading-snug"
              >
                {en
                  ? 'Paste JSON array / object or Markdown text (use ===ARTICLE=== between multiple Markdown articles)'
                  : 'Tempel JSON array / objek atau teks Markdown (gunakan ===ARTICLE=== di antara banyak artikel Markdown)'}
              </label>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleLoadSampleTemplate('json')}
                  className="text-xs font-semibold text-[var(--ml-accent-text)] hover:underline py-1"
                >
                  {en ? 'Insert JSON Example' : 'Isi Contoh JSON'}
                </button>
                <span className="text-slate-300 dark:text-slate-700">|</span>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => handleLoadSampleTemplate('markdown')}
                  className="text-xs font-semibold text-[var(--ml-accent-text)] hover:underline py-1"
                >
                  {en ? 'Insert MD Example' : 'Isi Contoh MD'}
                </button>
              </div>
            </div>
            <textarea
              id="batch-paste-textarea"
              rows={8}
              disabled={isRunning}
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                setStagedItems(null);
                setFatalErrors([]);
              }}
              placeholder={
                en
                  ? '[\n  {\n    "title": "My First Imported Article",\n    "contentMd": "## Section 1\\n\\nWrite markdown body here..."\n  }\n]'
                  : '[\n  {\n    "title": "Artikel Impor Pertama",\n    "contentMd": "## Pembuka\\n\\nTulis isi artikel Markdown di sini..."\n  }\n]'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 p-3.5 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
            />
          </div>
        )}

        {/* Automation & Staged Pipeline Controls */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wide">
            <Sparkles className="w-4 h-4 text-[var(--ml-accent-text)] shrink-0" />
            <span>
              {en
                ? 'Article Enrichment, Duplicate Rules & Cover Automation'
                : 'Otomasi Piranti Artikel, Duplikat Slug & Cover Hero'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {en ? 'Input Format' : 'Format Input'}
              </span>
              <select
                disabled={isRunning}
                value={format}
                onChange={(e) => {
                  setFormat(e.target.value as ImportInputFormat);
                  setStagedItems(null);
                }}
                className="w-full px-3 py-2 min-h-[42px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="auto">{en ? 'Auto-Detect' : 'Deteksi Otomatis'}</option>
                <option value="json">JSON</option>
                <option value="markdown">Markdown / Text</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {en ? 'If Slug Exists' : 'Jika Slug Sudah Ada'}
              </span>
              <select
                disabled={isRunning}
                value={duplicatePolicy}
                onChange={(e) => {
                  setDuplicatePolicy(e.target.value as ImportDuplicatePolicy);
                  setStagedItems(null);
                }}
                className="w-full px-3 py-2 min-h-[42px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="skip">{en ? 'Reject / Skip Duplicate' : 'Tolak / Lewati Duplikat'}</option>
                <option value="rename">{en ? 'Auto-Rename (-2, -3)' : 'Ubah Otomatis (-2, -3)'}</option>
                <option value="overwrite">{en ? 'Overwrite Existing' : 'Timpa Artikel Lama'}</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {en ? 'Article Status' : 'Status Terbit'}
              </span>
              <select
                disabled={isRunning}
                value={statusPolicy}
                onChange={(e) => {
                  setStatusPolicy(e.target.value as ImportStatusPolicy);
                  setStagedItems(null);
                }}
                className="w-full px-3 py-2 min-h-[42px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="per-item">
                  {en ? 'Use Item Value (Default: Published)' : 'Ikuti Data (Default: Terbit)'}
                </option>
                <option value="published">{en ? 'Force All Published' : 'Semua Langsung Terbit'}</option>
                <option value="draft">{en ? 'Force All Draft' : 'Semua Simpan Draft'}</option>
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                {en ? 'Batch Stage Mode' : 'Mode Eksekusi Staged'}
              </span>
              <select
                disabled={isRunning}
                value={String(batchChunkSize)}
                onChange={(e) => setBatchChunkSize(Number(e.target.value))}
                className="w-full px-3 py-2 min-h-[42px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
              >
                <option value="0">{en ? 'All Valid (Sequential)' : 'Semua Sekaligus (Berurutan)'}</option>
                <option value="10">{en ? 'Staged: 10 per step' : 'Bertahap: 10 per tahap'}</option>
                <option value="25">{en ? 'Staged: 25 per step' : 'Bertahap: 25 per tahap'}</option>
                <option value="50">{en ? 'Staged: 50 per step' : 'Bertahap: 50 per tahap'}</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-slate-700 dark:text-slate-300">
              <label className="inline-flex items-center gap-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={autoTitleFormat}
                  onChange={(e) => {
                    setAutoTitleFormat(e.target.checked);
                    setStagedItems(null);
                  }}
                  className="w-4 h-4 rounded border-slate-300 shrink-0"
                />
                <span>{en ? 'Auto-format Title' : 'Auto Format Judul'}</span>
              </label>

              <label className="inline-flex items-center gap-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={autoFormatContent}
                  onChange={(e) => {
                    setAutoFormatContent(e.target.checked);
                    setStagedItems(null);
                  }}
                  className="w-4 h-4 rounded border-slate-300 shrink-0"
                />
                <span>{en ? 'Auto-clean Body' : 'Auto Rapikan Teks'}</span>
              </label>

              <label className="inline-flex items-center gap-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={autoGenerateTags}
                  onChange={(e) => {
                    setAutoGenerateTags(e.target.checked);
                    setStagedItems(null);
                  }}
                  className="w-4 h-4 rounded border-slate-300 shrink-0"
                />
                <span>{en ? 'Auto Tags (if empty)' : 'Auto Tags (bila kosong)'}</span>
              </label>

              <label className="inline-flex items-center gap-2 py-1 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={autoGenerateSummary}
                  onChange={(e) => {
                    setAutoGenerateSummary(e.target.checked);
                    setStagedItems(null);
                  }}
                  className="w-4 h-4 rounded border-slate-300 shrink-0"
                />
                <span>{en ? 'Auto Meta Description' : 'Auto Meta Deskripsi'}</span>
              </label>

              <label className="inline-flex items-center gap-2 py-1 cursor-pointer sm:col-span-2">
                <input
                  type="checkbox"
                  disabled={isRunning}
                  checked={autoFixBodyH1}
                  onChange={(e) => {
                    setAutoFixBodyH1(e.target.checked);
                    setStagedItems(null);
                  }}
                  className="w-4 h-4 rounded border-slate-300 shrink-0"
                />
                <span>
                  {en
                    ? 'Auto-fix H1 / single # in body (SEO)'
                    : 'Auto Hapus/Ubah H1 (# / <h1>) di Isi (SEO)'}
                </span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 shrink-0">
                <ImageIcon className="w-3.5 h-3.5 text-[var(--ml-accent-text)]" />
                <span>{en ? 'Square Hero Cover:' : 'Cover Hero Persegi:'}</span>
              </span>
              <div className="flex flex-wrap items-center gap-2 flex-1">
                <select
                  disabled={isRunning}
                  value={autoCoverMode}
                  onChange={(e) => {
                    setAutoCoverMode(e.target.value as ImportAutoCoverMode);
                    setStagedItems(null);
                  }}
                  className="flex-1 min-w-[180px] px-2.5 py-2 min-h-[40px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                >
                  <option value="missing-inline">
                    {en ? 'Auto if no cover & no inline image' : 'Auto jika tanpa cover & gambar isi'}
                  </option>
                  <option value="all-missing">
                    {en ? 'Auto for all missing coverImage' : 'Auto untuk semua tanpa coverImage'}
                  </option>
                  <option value="off">{en ? 'Off (No auto cover)' : 'Nonaktif'}</option>
                </select>

                {autoCoverMode !== 'off' && (
                  <select
                    disabled={isRunning}
                    value={String(coverResolution)}
                    onChange={(e) => setCoverResolution(Number(e.target.value) as HeroCoverResolution)}
                    className="px-2.5 py-2 min-h-[40px] text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                  >
                    <option value="540">540×540</option>
                    <option value="720">720×720</option>
                    <option value="1080">1080×1080</option>
                  </select>
                )}
              </div>
            </div>
          </div>

          {!canPersistMedia && autoCoverMode !== 'off' && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {en
                  ? 'You are currently in Local Browser Preview mode (~5 MB localStorage quota). Keep auto Hero covers to small batches or disable auto-cover before importing 50–100 articles locally.'
                  : 'Anda sedang berada di mode Preview Browser Lokal (kuota localStorage ~5 MB). Disarankan mengimpor bertahap atau menonaktifkan auto-cover Hero saat mengimpor 50–100 artikel secara lokal.'}
              </span>
            </p>
          )}

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
              {en
                ? `Active Hero Theme: "${siteConfig.heroStyle}" · Font: "${siteConfig.heroFont}" · Author: "${defaultAuthor || siteConfig.author}"`
                : `Tema Hero Aktif: "${siteConfig.heroStyle}" · Font: "${siteConfig.heroFont}" · Penulis: "${defaultAuthor || siteConfig.author}"`}
            </p>

            <button
              type="button"
              disabled={!hasReadyInput || isRunning}
              onClick={() => handleVerifyAndStage()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] w-full sm:w-auto text-xs font-semibold rounded-lg ml-cta-btn disabled:opacity-40 shrink-0"
            >
              <Layers className="w-4 h-4" />
              <span>
                {stagedItems
                  ? en
                    ? 'Re-Verify Data'
                    : 'Verifikasi Ulang Data'
                  : en
                  ? 'Verify & Stage Articles'
                  : 'Verifikasi & Siapkan Antrean'}
              </span>
            </button>
          </div>
        </div>

        {/* Fatal Parse Errors */}
        {fatalErrors.length > 0 && (
          <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/35 p-4 space-y-1.5">
            <p className="text-xs font-bold text-red-800 dark:text-red-300 flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {en
                  ? 'Input Could Not Be Processed:'
                  : 'Input Tidak Dapat Diproses — Alasan Penolakan:'}
              </span>
            </p>
            <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300 space-y-1 break-words">
              {fatalErrors.map((err, idx) => (
                <li key={idx}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Staged Verification Table & Execution Log */}
        {stagedItems && stagedItems.length > 0 && (
          <div ref={stageSectionRef} className="space-y-4 scroll-mt-24">
            {/* Summary Stats Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-950/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {en ? 'Detected' : 'Terdeteksi'}
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {stats.total}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 p-3 bg-emerald-50/60 dark:bg-emerald-950/20">
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  {en ? 'Valid & Ready' : 'Valid & Siap'}
                </div>
                <div className="text-lg font-bold text-emerald-800 dark:text-emerald-300 tabular-nums">
                  {stats.valid}
                </div>
              </div>
              <div className="rounded-xl border border-red-200 dark:border-red-900/60 p-3 bg-red-50/60 dark:bg-red-950/20">
                <div className="text-[11px] text-red-700 dark:text-red-400">
                  {en ? 'Rejected' : 'Ditolak'}
                </div>
                <div className="text-lg font-bold text-red-800 dark:text-red-300 tabular-nums">
                  {stats.invalid}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 bg-white dark:bg-slate-950/60">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {en ? 'Imported / Overwrite' : 'Tersimpan / Timpa'}
                </div>
                <div className="text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                  {stats.succeeded}{' '}
                  <span className="text-xs font-normal text-slate-500">
                    / {stats.overwriteCount} {en ? 'overwrite' : 'timpa'}
                  </span>
                </div>
              </div>
            </div>

            {/* Progress Bar during / after run */}
            {(isRunning || runProgress.total > 0) && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-slate-50 dark:bg-slate-950/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 tabular-nums">
                  <span>
                    {isRunning
                      ? en
                        ? `Processing stage (${runProgress.processed} / ${runProgress.total})...`
                        : `Memproses antrean (${runProgress.processed} / ${runProgress.total})...`
                      : en
                      ? `Stage processed: ${runProgress.processed} / ${runProgress.total}`
                      : `Tahap selesai: ${runProgress.processed} / ${runProgress.total}`}
                  </span>
                  <span>
                    {en
                      ? `${runProgress.succeeded} ok · ${runProgress.failed} failed`
                      : `${runProgress.succeeded} berhasil · ${runProgress.failed} gagal`}
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full ml-accent-bg transition-all duration-200"
                    style={{
                      width: `${
                        runProgress.total > 0
                          ? Math.round((runProgress.processed / runProgress.total) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            )}

            {runNotice && (
              <div
                className={`rounded-xl border p-3.5 text-xs font-medium flex items-start gap-2 ${
                  runNotice.type === 'success'
                    ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                    : runNotice.type === 'warning'
                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                    : 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-900 dark:text-red-200'
                }`}
              >
                {runNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                )}
                <span>{runNotice.text}</span>
              </div>
            )}

            {/* Filter & Bulk Selection Bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="grid grid-cols-3 sm:inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-1 bg-white dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => {
                    setStageFilter('all');
                    setStagePage(1);
                  }}
                  className={`px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg ${
                    stageFilter === 'all'
                      ? 'ml-accent-bg'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {en ? `All (${stats.total})` : `Semua (${stats.total})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStageFilter('valid');
                    setStagePage(1);
                  }}
                  className={`px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg ${
                    stageFilter === 'valid'
                      ? 'ml-accent-bg'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {en ? `Valid (${stats.valid})` : `Valid (${stats.valid})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStageFilter('invalid');
                    setStagePage(1);
                  }}
                  className={`px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg ${
                    stageFilter === 'invalid'
                      ? 'ml-accent-bg'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {en
                    ? `Rejected (${stats.invalid + stats.failedExec})`
                    : `Ditolak (${stats.invalid + stats.failedExec})`}
                </button>
              </div>

              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  disabled={isRunning || stats.valid === 0}
                  onClick={() => handleSelectAllValid(true)}
                  className="font-semibold text-[var(--ml-accent-text)] hover:underline py-1 disabled:opacity-40"
                >
                  {en ? 'Select all valid' : 'Pilih semua valid'}
                </button>
                <span className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  disabled={isRunning || stats.valid === 0}
                  onClick={() => handleSelectAllValid(false)}
                  className="font-medium text-slate-500 hover:underline py-1 disabled:opacity-40"
                >
                  {en ? 'Deselect all' : 'Batal pilih'}
                </button>
              </div>
            </div>

            {/* Natural-Flow Responsive Staging Cards (No Cramped Nested Scrollbox) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-200 dark:divide-slate-800 bg-white dark:bg-slate-950/50">
              {paginatedItems.map((item) => {
                const isExpanded = expandedUid === item.uid;
                return (
                  <div key={item.uid} className="p-3.5 sm:p-4 text-xs space-y-2">
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        disabled={!item.valid || isRunning || item.execStatus === 'success'}
                        checked={item.selected}
                        onChange={() => handleToggleSelectItem(item.uid)}
                        className="mt-0.5 w-5 h-5 rounded border-slate-300 shrink-0 cursor-pointer"
                        aria-label={item.note.title}
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                          <span className="font-mono text-[11px] text-slate-400">
                            #{item.index}
                          </span>
                          <span className="font-display font-semibold text-sm text-slate-900 dark:text-slate-100 break-words">
                            {item.note.title}
                          </span>

                          {/* Execution or Validation Status */}
                          {item.execStatus === 'success' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3 h-3" />
                              {item.execMessage || (en ? 'Imported' : 'Berhasil')}
                            </span>
                          ) : item.execStatus === 'running' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 font-semibold text-[11px]">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              {item.execMessage}
                            </span>
                          ) : item.execStatus === 'failed' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 font-semibold text-[11px]">
                              <AlertCircle className="w-3 h-3" />
                              {en ? 'Save Failed' : 'Gagal Simpan'}
                            </span>
                          ) : !item.valid ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 dark:bg-red-950/60 text-red-800 dark:text-red-300 font-semibold text-[11px]">
                              <AlertCircle className="w-3 h-3" />
                              {en ? 'Rejected' : 'Ditolak'}
                            </span>
                          ) : item.willOverwrite ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-semibold text-[11px]">
                              <AlertTriangle className="w-3 h-3" />
                              {en ? 'Will Overwrite' : 'Timpa Lama'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 font-semibold text-[11px]">
                              {en ? 'Ready' : 'Siap Impor'}
                            </span>
                          )}
                        </div>

                        {/* Metadata Row */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 break-all sm:break-words">
                          <span className="font-mono">/{item.note.slug}</span>
                          <span>
                            {item.note.status === 'published'
                              ? en
                                ? 'Published'
                                : 'Terbit'
                              : 'Draft'}
                          </span>
                          <span>{item.note.author}</span>
                          <span>
                            {item.note.tags.length > 0
                              ? item.note.tags.map((t) => `#${t}`).join(' ')
                              : en
                              ? 'no tags'
                              : 'tanpa tag'}
                          </span>
                          <span>
                            {item.note.readingTimeMin} {en ? 'min' : 'mnt'}
                          </span>
                          {item.needsHeroCover && (
                            <span className="text-[var(--ml-accent-text)] font-medium">
                              + {en ? `Hero Cover ${coverResolution}px` : `Cover Hero ${coverResolution}px`}
                            </span>
                          )}
                          <span className="text-slate-400">({item.sourceName})</span>
                        </div>

                        {/* Validation Errors (Rejection Reasons) */}
                        {item.errors.length > 0 && (
                          <ul className="mt-2 space-y-1 text-[11px] text-red-700 dark:text-red-300 bg-red-50/80 dark:bg-red-950/30 rounded-lg px-3 py-2 break-words">
                            {item.errors.map((errMsg, eIdx) => (
                              <li key={eIdx} className="flex items-start gap-1.5">
                                <span className="font-bold">•</span>
                                <span>{errMsg}</span>
                              </li>
                            ))}
                          </ul>
                        )}

                        {/* Runtime API Save Error */}
                        {item.execStatus === 'failed' && item.execMessage && (
                          <div className="mt-2 text-[11px] text-red-700 dark:text-red-300 bg-red-50/80 dark:bg-red-950/30 rounded-lg px-3 py-2 break-words">
                            <strong>{en ? 'Server/Storage Error: ' : 'Alasan Gagal Simpan: '}</strong>
                            {item.execMessage}
                          </div>
                        )}

                        {/* Warnings */}
                        {item.warnings.length > 0 && (
                          <ul className="mt-1.5 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300 break-words">
                            {item.warnings.map((wMsg, wIdx) => (
                              <li key={wIdx}>⚠ {wMsg}</li>
                            ))}
                          </ul>
                        )}

                        {/* Expanded Preview */}
                        {isExpanded && (
                          <div className="mt-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                            <div className="break-words">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {en ? 'Meta Summary: ' : 'Ringkasan SEO: '}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                {item.note.summary || '—'}
                              </span>
                            </div>
                            <div className="break-words">
                              <span className="font-semibold text-slate-700 dark:text-slate-200">
                                {en ? 'Auto-Applied: ' : 'Otomasi Aktif: '}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400">
                                {[
                                  item.autoApplied.titleExtracted && 'H1 Title',
                                  item.autoApplied.titleFormatted && 'Title Format',
                                  item.autoApplied.contentFormatted && 'Smart Paste',
                                  item.autoApplied.bodyH1Removed && 'H1 Removed',
                                  item.autoApplied.bodyH1DemotedCount > 0 &&
                                    `H1→H2 (${item.autoApplied.bodyH1DemotedCount})`,
                                  item.autoApplied.slugAuto && 'Auto-Slug',
                                  item.autoApplied.slugRenamed && 'Slug-Renamed',
                                  item.autoApplied.tagsAuto && 'Auto-Tags',
                                  item.autoApplied.summaryAuto && 'Auto-Meta',
                                  item.autoApplied.dateAuto && 'Auto-Date',
                                  item.autoApplied.authorAuto && 'Auto-Author',
                                  item.needsHeroCover && 'Auto-HeroCover',
                                ]
                                  .filter(Boolean)
                                  .join(', ') || (en ? 'Explicit metadata' : 'Metadata eksplisit')}
                              </span>
                            </div>
                            <pre className="whitespace-pre-wrap break-words font-mono text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200 dark:border-slate-800">
                              {item.note.contentMd.slice(0, 600)}
                              {item.note.contentMd.length > 600 ? '\n…' : ''}
                            </pre>
                          </div>
                        )}

                        <div className="mt-2">
                          <button
                            type="button"
                            onClick={() => setExpandedUid(isExpanded ? null : item.uid)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>{en ? 'Hide Preview' : 'Tutup Pratinjau'}</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>{en ? 'Preview Body & SEO' : 'Pratinjau Isi & SEO'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination for 100-item Staging List */}
            {totalStagePages > 1 && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1 text-xs text-slate-600 dark:text-slate-400">
                <span className="tabular-nums">
                  {en
                    ? `Page ${safeStagePage} of ${totalStagePages} (${filteredItems.length} items)`
                    : `Halaman ${safeStagePage} dari ${totalStagePages} (${filteredItems.length} artikel)`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safeStagePage <= 1}
                    onClick={() => setStagePage((p) => Math.max(1, p - 1))}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{en ? 'Previous' : 'Sebelumnya'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={safeStagePage >= totalStagePages}
                    onClick={() => setStagePage((p) => Math.min(totalStagePages, p + 1))}
                    className="inline-flex items-center gap-1 px-3 py-2 min-h-[38px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-40"
                  >
                    <span>{en ? 'Next' : 'Berikutnya'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Sticky-Safe Action Footer (Smartphone-Friendly) */}
      <div className="px-4 sm:px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-400">
          {stagedItems ? (
            stats.selectedPending > 0 ? (
              <span>
                {en
                  ? `${stats.selectedPending} selected article(s) queued (${stats.heroCoverNeeded} auto Hero cover).`
                  : `${stats.selectedPending} artikel siap diimpor (${stats.heroCoverNeeded} auto Cover Hero).`}
              </span>
            ) : (
              <span>
                {en
                  ? 'Review verification results above or select valid articles.'
                  : 'Tinjau hasil verifikasi di atas atau pilih artikel yang valid.'}
              </span>
            )
          ) : (
            <span>
              {en
                ? 'Step 1: Add files/text → Step 2: Verify → Step 3: Import.'
                : 'Langkah 1: Pilih file/teks → Langkah 2: Verifikasi → Langkah 3: Impor.'}
            </span>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
          {isRunning ? (
            <>
              <button
                type="button"
                onClick={() => {
                  controlSignalRef.current = 'pause';
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200"
              >
                <Pause className="w-4 h-4" />
                <span>{en ? 'Pause' : 'Jeda'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  controlSignalRef.current = 'stop';
                }}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold rounded-lg border border-red-300 dark:border-red-700 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200"
              >
                <Square className="w-4 h-4" />
                <span>{en ? 'Stop' : 'Hentikan'}</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleBackSafe}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  {hasCommittedAnyRef.current
                    ? en
                      ? 'Done & Back to Notes'
                      : 'Selesai & Kembali'
                    : en
                    ? 'Back to Notes'
                    : 'Kembali'}
                </span>
              </button>

              {stagedItems && stats.selectedPending > 0 && (
                <button
                  type="button"
                  onClick={() => void handleExecuteImport()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-xs font-semibold rounded-lg ml-cta-btn"
                >
                  {stats.failedExec > 0 ? (
                    <RefreshCw className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  <span>
                    {batchChunkSize > 0 && stats.selectedPending > batchChunkSize
                      ? en
                        ? `Import Next ${batchChunkSize} (${stats.selectedPending} left)`
                        : `Impor Tahap ${batchChunkSize} (${stats.selectedPending} tersisa)`
                      : en
                      ? `Import ${stats.selectedPending} Article(s)`
                      : `Impor ${stats.selectedPending} Artikel`}
                  </span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
