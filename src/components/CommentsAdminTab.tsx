import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CornerDownRight,
  ExternalLink,
  Lock,
  MessageSquareText,
  Pin,
  PinOff,
  RefreshCw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_COMMENTS_CONFIG, normalizeCommentsConfig } from '../lib/config';
import { normalizeSiteLanguage } from '../lib/i18n';
import type { StorageAdapter } from '../lib/storage/adapter';
import type {
  AdminArticleComment,
  AdminSession,
  CommentModerationMode,
  CommentStatus,
  CommentsConfig,
  DevLogConfig,
  Note,
} from '../types/note';

interface CommentsAdminTabProps {
  config: DevLogConfig;
  cfgDraft: DevLogConfig;
  session: AdminSession;
  notes: Note[];
  storage: StorageAdapter;
  en: boolean;
  onUpdateCommentsDraft: (nextComments: CommentsConfig, syncImmediately?: boolean) => Promise<void> | void;
  onOpenNotePublic: (slug: string) => void;
}

export function CommentsAdminTab({
  config,
  cfgDraft,
  session,
  notes,
  storage,
  en,
  onUpdateCommentsDraft,
  onOpenNotePublic,
}: CommentsAdminTabProps) {
  const [subTab, setSubTab] = useState<'queue' | 'settings'>('queue');
  const [statusFilter, setStatusFilter] = useState<CommentStatus | 'all'>('pending');
  const [slugFilter, setSlugFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [items, setItems] = useState<AdminArticleComment[]>([]);
  const [counts, setCounts] = useState({ pending: 0, approved: 0, spam: 0, total: 0 });
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [purgingSpam, setPurgingSpam] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);

  const commentsCfg = useMemo(
    () => normalizeCommentsConfig(cfgDraft.comments || DEFAULT_COMMENTS_CONFIG),
    [cfgDraft.comments]
  );

  const [numInputs, setNumInputs] = useState({
    minChars: String(commentsCfg.minChars),
    minWords: String(commentsCfg.minWords),
    maxChars: String(commentsCfg.maxChars),
    maxCommentsPerHour: String(commentsCfg.maxCommentsPerHour),
  });

  useEffect(() => {
    setNumInputs({
      minChars: String(commentsCfg.minChars),
      minWords: String(commentsCfg.minWords),
      maxChars: String(commentsCfg.maxChars),
      maxCommentsPerHour: String(commentsCfg.maxCommentsPerHour),
    });
  }, [
    commentsCfg.minChars,
    commentsCfg.minWords,
    commentsCfg.maxChars,
    commentsCfg.maxCommentsPerHour,
  ]);

  const publishedNotes = useMemo(
    () => notes.filter((n) => n.status === 'published'),
    [notes]
  );

  const isD1LiveReady =
    config.storageMode === 'd1' &&
    Boolean(config.d1.workerUrl.trim()) &&
    Boolean(session.d1Token);

  const loadQueue = useCallback(async () => {
    if (!isD1LiveReady) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await storage.listAdminComments({
        status: statusFilter,
        slug: slugFilter || undefined,
        q: searchQuery.trim() || undefined,
        limit: 80,
      });
      setItems(res.items);
      setCounts(res.counts);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to load comments queue.'
          : 'Gagal memuat antrean komentar.'
      );
    } finally {
      setLoading(false);
    }
  }, [en, isD1LiveReady, searchQuery, slugFilter, statusFilter, storage]);

  useEffect(() => {
    if (subTab === 'queue' && isD1LiveReady) {
      void loadQueue();
    }
  }, [loadQueue, subTab, isD1LiveReady]);

  const handleAction = async (
    action: 'approve' | 'spam' | 'pin' | 'unpin' | 'delete',
    comment: AdminArticleComment
  ) => {
    if (!isD1LiveReady) return;
    setBusyId(comment.id);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await storage.moderateAdminComment(action, comment.id);
      setConfirmDeleteId(null);
      setStatusMsg(
        action === 'approve'
          ? en
            ? 'Comment approved and Edge cache refreshed.'
            : 'Komentar disetujui dan cache artikel diperbarui.'
          : action === 'spam'
          ? en
            ? 'Comment moved to spam & hidden from public view.'
            : 'Komentar ditandai spam dan disembunyikan dari publik.'
          : action === 'pin'
          ? en
            ? 'Comment pinned to top.'
            : 'Komentar disematkan di urutan teratas.'
          : action === 'unpin'
          ? en
            ? 'Comment unpinned.'
            : 'Sematan komentar dilepas.'
          : en
          ? 'Comment permanently deleted.'
          : 'Komentar dihapus permanen.'
      );
      await loadQueue();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Moderation action failed.'
          : 'Aksi moderasi gagal dijalankan.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePurgeOldSpam = async () => {
    if (!isD1LiveReady) return;
    setPurgingSpam(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await storage.moderateAdminComment('purge-spam');
      setStatusMsg(
        en
          ? `Deleted ${res.deleted ?? 0} spam comments older than 30 days.`
          : `Membersihkan ${res.deleted ?? 0} komentar spam berusia > 30 hari.`
      );
      await loadQueue();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to purge old spam.'
          : 'Gagal membersihkan spam lama.'
      );
    } finally {
      setPurgingSpam(false);
    }
  };

  const handleSendAdminReply = async (parentComment: AdminArticleComment) => {
    const clean = replyText.trim();
    if (clean.length < 2) return;
    setSendingReply(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await storage.replyAdminComment({
        parentId: parentComment.id,
        content: clean,
        authorName: cfgDraft.site.author || cfgDraft.site.title || (en ? 'Author' : 'Penulis'),
      });
      setReplyOpenId(null);
      setReplyText('');
      setStatusMsg(
        en
          ? 'Admin reply published and parent comment approved.'
          : 'Balasan admin diterbitkan dan komentar induk disetujui.'
      );
      await loadQueue();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to publish admin reply.'
          : 'Gagal mengirim balasan admin.'
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleToggleEmergencyFreeze = async () => {
    const nextMode: CommentModerationMode =
      commentsCfg.moderationMode === 'frozen' ? 'strict-pending' : 'frozen';
    setSavingSettings(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await onUpdateCommentsDraft({ ...commentsCfg, moderationMode: nextMode }, true);
      setStatusMsg(
        nextMode === 'frozen'
          ? en
            ? 'Emergency Freeze enabled: comment submissions paused.'
            : 'Mode Beku Darurat aktif: pengiriman komentar baru dijeda sementara.'
          : en
          ? 'Comments reopened in Strict Moderation mode.'
          : 'Kolom komentar dibuka kembali dalam Mode Moderasi Ketat.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveSettingsForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const committed = normalizeCommentsConfig({
      ...commentsCfg,
      minChars: Number(numInputs.minChars),
      minWords: Number(numInputs.minWords),
      maxChars: Number(numInputs.maxChars),
      maxCommentsPerHour: Number(numInputs.maxCommentsPerHour),
      turnstileSiteKey: commentsCfg.turnstileSiteKey.trim(),
    });
    try {
      await onUpdateCommentsDraft(committed, true);
      setStatusMsg(
        en
          ? 'Comment policy, SEO filter, and Turnstile settings saved.'
          : 'Pengaturan moderasi, filter SEO, dan Turnstile berhasil disimpan.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to save comment settings.'
          : 'Gagal menyimpan pengaturan komentar.'
      );
    } finally {
      setSavingSettings(false);
    }
  };

  const patchDraft = (patch: Partial<CommentsConfig>) => {
    void onUpdateCommentsDraft(normalizeCommentsConfig({ ...commentsCfg, ...patch }), false);
  };

  const toggleLockedSlug = (slug: string) => {
    const exists = commentsCfg.lockedSlugs.includes(slug);
    const nextSlugs = exists
      ? commentsCfg.lockedSlugs.filter((s) => s !== slug)
      : [...commentsCfg.lockedSlugs, slug];
    patchDraft({ lockedSlugs: nextSlugs });
  };

  const formatDate = (iso: string) => {
    try {
      return new Date(iso).toLocaleString(normalizeSiteLanguage(config.site.language), {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso.slice(0, 16);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header + Emergency Freeze */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <MessageSquareText className="w-5 h-5 ml-accent-text shrink-0" />
            <h2 className="text-base sm:text-lg font-display font-bold text-slate-900 dark:text-white">
              {en
                ? 'Reader Comments, SEO Quality Gate & AdSense Safety'
                : 'Manajemen Komentar, Filter Nilai SEO & Keamanan AdSense'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            {en
              ? 'Zero-value fluff, links, and AdSense-unsafe keywords are automatically rejected before touching D1. Clean discussions appear in Edge SSR & Schema.org for Googlebot.'
              : 'Komentar basa-basi tanpa nilai SEO, tautan terselubung, dan kata berisiko AdSense otomatis dibuang sebelum disimpan ke D1. Komentar terbit langsung terbaca Googlebot.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex rounded-xl p-1 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setSubTab('queue')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                subTab === 'queue'
                  ? 'ml-cta-btn shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en ? 'Moderation Queue' : 'Antrean Moderasi'}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('settings')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                subTab === 'settings'
                  ? 'ml-cta-btn shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {en ? 'Rules & Turnstile' : 'Aturan & Turnstile'}
            </button>
          </div>

          <button
            type="button"
            disabled={savingSettings}
            onClick={handleToggleEmergencyFreeze}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-xl border transition-colors min-h-[38px] ${
              commentsCfg.moderationMode === 'frozen'
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                : 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
            }`}
          >
            {commentsCfg.moderationMode === 'frozen' ? (
              <Unlock className="w-3.5 h-3.5" />
            ) : (
              <Lock className="w-3.5 h-3.5" />
            )}
            <span>
              {commentsCfg.moderationMode === 'frozen'
                ? en
                  ? 'Unfreeze Comments'
                  : 'Buka Beku Darurat'
                : en
                ? 'Emergency Freeze'
                : 'Bekukan Sementara'}
            </span>
          </button>
        </div>
      </div>

      {commentsCfg.moderationMode === 'frozen' && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/90 dark:bg-amber-950/35 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            {en
              ? 'Emergency Read-Only Mode is active. Visitors can still read approved comments, while new submissions are blocked.'
              : 'Mode Baca-Saja Darurat sedang aktif. Pengunjung tetap dapat membaca komentar terbit, namun pengiriman baru ditutup sementara.'}
          </span>
        </div>
      )}

      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/35 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/35 px-4 py-3 text-xs text-rose-700 dark:text-rose-200 flex items-center gap-2"
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KPI Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {[
          {
            key: 'pending' as const,
            label: en ? 'Pending Review' : 'Menunggu Tinjauan',
            value: counts.pending,
          },
          {
            key: 'approved' as const,
            label: en ? 'Published (Googlebot)' : 'Terbit (Googlebot)',
            value: counts.approved,
          },
          {
            key: 'spam' as const,
            label: en ? 'Hidden / Spam' : 'Spam / Disembunyikan',
            value: counts.spam,
          },
          {
            key: 'all' as const,
            label: en ? 'Total Stored' : 'Total Tersimpan',
            value: counts.total,
          },
        ].map((metric) => {
          const active = statusFilter === metric.key && subTab === 'queue';
          return (
            <button
              key={metric.key}
              type="button"
              onClick={() => {
                setStatusFilter(metric.key);
                setSubTab('queue');
              }}
              className={`text-left p-4 rounded-xl border transition-colors ${
                active
                  ? 'border-[var(--ml-accent)] bg-white dark:bg-slate-900 ring-1 ring-[var(--ml-accent)]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {metric.label}
              </span>
              <span className="mt-1.5 block text-2xl font-display font-bold text-slate-900 dark:text-white tabular-nums">
                {metric.value}
              </span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: MODERATION QUEUE */}
      {subTab === 'queue' && (
        <div className="space-y-4">
          {!isD1LiveReady ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-6 space-y-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 ml-accent-text shrink-0 mt-0.5" />
                <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  <p className="text-sm font-display font-bold text-slate-900 dark:text-white">
                    {en
                      ? 'Connect Cloudflare D1 + Worker Admin Token to Moderate Live Comments'
                      : 'Masuk dengan Cloudflare D1 + Token Admin untuk Moderasi Komentar Live'}
                  </p>
                  <p>
                    {en
                      ? 'You can still configure all SEO Value Gate & Turnstile rules in the "Rules & Turnstile" tab right now. Live comment storage & Turnstile server verification activate once Storage Mode is set to Cloudflare D1 and you sign in using ADMIN_SECRET.'
                      : 'Anda tetap dapat mengatur seluruh aturan Filter SEO & Turnstile di tab "Aturan & Turnstile" sekarang. Penyimpanan komentar dan verifikasi server aktif saat Mode Penyimpanan berada di Cloudflare D1 dan Anda login dengan ADMIN_SECRET.'}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Filter Bar */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      en
                        ? 'Search author, comment text, or article slug...'
                        : 'Cari nama pembaca, isi komentar, atau slug artikel...'
                    }
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60"
                  />
                </div>

                <select
                  value={slugFilter}
                  onChange={(e) => setSlugFilter(e.target.value)}
                  className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 max-w-full md:max-w-[240px]"
                >
                  <option value="">{en ? 'All Articles' : 'Semua Artikel'}</option>
                  {publishedNotes.map((n) => (
                    <option key={n.slug} value={n.slug}>
                      {n.title}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void loadQueue()}
                    disabled={loading}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>{en ? 'Refresh' : 'Segarkan'}</span>
                  </button>

                  {statusFilter === 'spam' && counts.spam > 0 && (
                    <button
                      type="button"
                      onClick={handlePurgeOldSpam}
                      disabled={purgingSpam}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{en ? 'Purge Spam > 30d' : 'Bersihkan Spam > 30 Hari'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Queue List */}
              {loading && items.length === 0 ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 animate-pulse bg-white dark:bg-slate-900/50"
                    >
                      <div className="h-4 w-48 bg-slate-200 dark:bg-slate-800 rounded mb-3" />
                      <div className="h-3 w-full bg-slate-100 dark:bg-slate-800/70 rounded mb-2" />
                      <div className="h-3 w-2/3 bg-slate-100 dark:bg-slate-800/70 rounded" />
                    </div>
                  ))}
                </div>
              ) : items.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  {en
                    ? 'No comments found for this filter.'
                    : 'Tidak ada komentar pada filter status ini.'}
                </div>
              ) : (
                <div className="space-y-3">
                  {items.map((item) => {
                    const isBusy = busyId === item.id;
                    const isDeletingConfirm = confirmDeleteId === item.id;
                    const isReplyingHere = replyOpenId === item.id;
                    return (
                      <article
                        key={item.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="font-bold text-slate-900 dark:text-white">
                                {item.authorName}
                              </span>
                              {item.authorRole === 'admin' && (
                                <span className="font-semibold ml-accent-text">
                                  · {en ? 'Admin Reply' : 'Balasan Admin'}
                                </span>
                              )}
                              <span className="text-slate-400">·</span>
                              <button
                                type="button"
                                onClick={() => onOpenNotePublic(item.articleSlug)}
                                className="inline-flex items-center gap-1 font-medium ml-accent-text hover:underline"
                              >
                                <span className="truncate max-w-[260px] sm:max-w-[380px]">
                                  {item.articleTitle || item.articleSlug}
                                </span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                              <span>{formatDate(item.createdAt)}</span>
                              <span>
                                Status:{' '}
                                <strong className="text-slate-700 dark:text-slate-200">
                                  {item.status === 'approved'
                                    ? en
                                      ? 'Approved'
                                      : 'Terbit'
                                    : item.status === 'spam'
                                    ? 'Spam'
                                    : en
                                    ? 'Pending'
                                    : 'Menunggu'}
                                </strong>
                              </span>
                              {item.isPinned && (
                                <span className="inline-flex items-center gap-1 ml-accent-text font-semibold">
                                  <Pin className="w-3 h-3" />
                                  <span>{en ? 'Pinned' : 'Disematkan'}</span>
                                </span>
                              )}
                              {item.flagReason && (
                                <span className="text-amber-700 dark:text-amber-300 font-medium">
                                  Flag: {item.flagReason}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words bg-slate-50/70 dark:bg-slate-950/50 rounded-lg p-3 border border-slate-100 dark:border-slate-800/80">
                          {item.content}
                        </p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {item.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAction('approve', item)}
                              className="ml-cta-btn inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{en ? 'Approve & Publish' : 'Setujui & Terbitkan'}</span>
                            </button>
                          )}

                          {item.status !== 'spam' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAction('spam', item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                            >
                              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                              <span>{en ? 'Hide / Spam' : 'Tandai Spam'}</span>
                            </button>
                          )}

                          {!item.parentId && item.status === 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAction(item.isPinned ? 'unpin' : 'pin', item)
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                            >
                              {item.isPinned ? (
                                <>
                                  <PinOff className="w-3.5 h-3.5" />
                                  <span>{en ? 'Unpin' : 'Lepas Sematan'}</span>
                                </>
                              ) : (
                                <>
                                  <Pin className="w-3.5 h-3.5" />
                                  <span>{en ? 'Pin Top' : 'Sematkan'}</span>
                                </>
                              )}
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setReplyOpenId(isReplyingHere ? null : item.id);
                              setReplyText('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <CornerDownRight className="w-3.5 h-3.5" />
                            <span>{en ? 'Reply as Author' : 'Balas sebagai Penulis'}</span>
                          </button>

                          {!isDeletingConfirm ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(item.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 ml-auto"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>{en ? 'Delete' : 'Hapus'}</span>
                            </button>
                          ) : (
                            <div className="inline-flex items-center gap-1.5 ml-auto">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAction('delete', item)}
                                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-700 text-white"
                              >
                                {en ? 'Confirm Delete' : 'Yakin Hapus'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
                              >
                                {en ? 'Cancel' : 'Batal'}
                              </button>
                            </div>
                          )}
                        </div>

                        {isReplyingHere && (
                          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                            <textarea
                              rows={3}
                              value={replyText}
                              onChange={(e) => setReplyText(e.target.value)}
                              placeholder={
                                en
                                  ? 'Write an official author reply (auto-approves parent comment)...'
                                  : 'Tulis balasan resmi penulis (otomatis menyetujui komentar induk)...'
                              }
                              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyOpenId(null);
                                  setReplyText('');
                                }}
                                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700"
                              >
                                {en ? 'Cancel' : 'Batal'}
                              </button>
                              <button
                                type="button"
                                disabled={sendingReply || replyText.trim().length < 2}
                                onClick={() => handleSendAdminReply(item)}
                                className="ml-cta-btn px-3.5 py-1.5 text-xs font-semibold rounded-lg disabled:opacity-50"
                              >
                                {sendingReply
                                  ? en
                                    ? 'Publishing...'
                                    : 'Menerbitkan...'
                                  : en
                                  ? 'Publish Author Reply'
                                  : 'Terbitkan Balasan'}
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 2: SETTINGS & TURNSTILE */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettingsForm} className="space-y-6">
          {/* Enable & Moderation Mode */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Moderation Mode & AdSense Review Guard'
                    : 'Mode Moderasi & Perlindungan Review AdSense'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {en
                    ? 'Control whether new comments require manual review before Googlebot and visitors see them.'
                    : 'Atur apakah komentar baru wajib disetujui Admin dulu sebelum tampil ke pembaca & Googlebot.'}
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentsCfg.enabled}
                  onChange={(e) => patchDraft({ enabled: e.target.checked })}
                  className="rounded border-slate-300 text-[var(--ml-accent)] focus:ring-[var(--ml-accent)]"
                />
                <span>{en ? 'Enable Comments' : 'Aktifkan Komentar'}</span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {[
                {
                  id: 'strict-pending' as const,
                  title: en
                    ? 'Strict Moderation (Recommended)'
                    : 'Moderasi Ketat (Direkomendasikan)',
                  desc: en
                    ? 'Safest for Google AdSense review. Clean comments enter Pending until approved manually.'
                    : 'Paling aman untuk review AdSense & SEO. Komentar bersih masuk antrean Pending sampai Anda setujui.',
                },
                {
                  id: 'auto-clean' as const,
                  title: en
                    ? 'Auto-Publish Clean Comments'
                    : 'Otomatis Terbit Jika 100% Bersih',
                  desc: en
                    ? 'Auto-publishes comments passing Turnstile, SEO Value Gate, and zero-link checks.'
                    : 'Komentar yang lolos Turnstile, Filter Nilai SEO, & bebas kata watchlist langsung terbit otomatis.',
                },
                {
                  id: 'frozen' as const,
                  title: en ? 'Read-Only Freeze' : 'Beku Sementara (Baca-Saja)',
                  desc: en
                    ? 'Keeps existing approved comments visible and pauses all new submissions.'
                    : 'Komentar lama tetap terlihat oleh Googlebot & pembaca, pengiriman baru ditutup sementara.',
                },
              ].map((opt) => {
                const selected = commentsCfg.moderationMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => patchDraft({ moderationMode: opt.id })}
                    className={`text-left p-4 rounded-xl border transition-all ${
                      selected
                        ? 'border-[var(--ml-accent)] ring-2 ring-[var(--ml-accent)]/25 bg-slate-50/90 dark:bg-slate-800/70'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-display font-bold text-slate-900 dark:text-white">
                        {opt.title}
                      </span>
                      {selected && <CheckCircle2 className="w-4 h-4 ml-accent-text shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {opt.desc}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* SEO Value Gate & Turnstile */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-5 space-y-5">
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              {en
                ? 'On-Page SEO Quality Gate & Bot Defense'
                : 'Filter Kualitas SEO On-Page & Pertahanan Anti-Bot'}
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Min Characters' : 'Minimal Karakter'}
                </label>
                <input
                  type="number"
                  min={20}
                  max={200}
                  value={numInputs.minChars}
                  onChange={(e) =>
                    setNumInputs((prev) => ({ ...prev, minChars: e.target.value }))
                  }
                  onBlur={() => patchDraft({ minChars: Number(numInputs.minChars) })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Min Words' : 'Minimal Kata'}
                </label>
                <input
                  type="number"
                  min={3}
                  max={30}
                  value={numInputs.minWords}
                  onChange={(e) =>
                    setNumInputs((prev) => ({ ...prev, minWords: e.target.value }))
                  }
                  onBlur={() => patchDraft({ minWords: Number(numInputs.minWords) })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Max Characters' : 'Maksimal Karakter'}
                </label>
                <input
                  type="number"
                  min={200}
                  max={2500}
                  value={numInputs.maxChars}
                  onChange={(e) =>
                    setNumInputs((prev) => ({ ...prev, maxChars: e.target.value }))
                  }
                  onBlur={() => patchDraft({ maxChars: Number(numInputs.maxChars) })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {en ? 'Max / Hour / IP' : 'Batas / Jam / IP'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={numInputs.maxCommentsPerHour}
                  onChange={(e) =>
                    setNumInputs((prev) => ({ ...prev, maxCommentsPerHour: e.target.value }))
                  }
                  onBlur={() =>
                    patchDraft({ maxCommentsPerHour: Number(numInputs.maxCommentsPerHour) })
                  }
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentsCfg.strictSeoValueFilter}
                  onChange={(e) => patchDraft({ strictSeoValueFilter: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span className="text-xs leading-relaxed">
                  <strong className="block text-slate-900 dark:text-white">
                    {en
                      ? 'Auto-Discard Low-Value SEO Fluff'
                      : 'Buang Otomatis Komentar Tanpa Nilai SEO'}
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    {en
                      ? 'Rejects generic praise ("nice post", "mantap gan"), shouting caps, and gibberish before saving.'
                      : 'Menolak komentar basa-basi kosong ("mantap gan", "pertamax"), capslock, & teks acak sebelum masuk DB.'}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentsCfg.blockAllLinksAndContacts}
                  onChange={(e) => patchDraft({ blockAllLinksAndContacts: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span className="text-xs leading-relaxed">
                  <strong className="block text-slate-900 dark:text-white">
                    {en
                      ? 'Block Links, [dot] Domains & Phone/WA'
                      : 'Blokir Semua Tautan, Domain & Nomor WA'}
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    {en
                      ? 'Protects link equity and blocks spammy URLs, domain obfuscation, and promotional phone numbers.'
                      : 'Melindungi link equity artikel dari backlink spam, trik [dot], & promosi nomor telepon.'}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentsCfg.includeInJsonLd}
                  onChange={(e) => patchDraft({ includeInJsonLd: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span className="text-xs leading-relaxed">
                  <strong className="block text-slate-900 dark:text-white">
                    {en
                      ? 'Embed Approved Comments in Schema.org JSON-LD'
                      : 'Sertakan di Schema.org TechArticle & SSR Googlebot'}
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    {en
                      ? 'Adds Comment nodes & commentCount so Googlebot indexes verified discussions cleanly.'
                      : 'Menambahkan Comment nodes & commentCount agar diskusi terbit memperkuat relevansi topik artikel.'}
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={commentsCfg.requireTurnstile}
                  onChange={(e) => patchDraft({ requireTurnstile: e.target.checked })}
                  className="mt-0.5 rounded border-slate-300"
                />
                <span className="text-xs leading-relaxed">
                  <strong className="block text-slate-900 dark:text-white">
                    {en
                      ? 'Require Cloudflare Turnstile (Lazy Loaded)'
                      : 'Wajibkan Cloudflare Turnstile (Lazy Load)'}
                  </strong>
                  <span className="text-slate-500 dark:text-slate-400">
                    {en
                      ? 'Script only loads when a reader clicks "Write a Comment" (0ms impact on initial LCP).'
                      : 'Skrip hanya dimuat saat pembaca menekan "Tulis Komentar" (0ms dampak ke Core Web Vitals awal).'}
                  </span>
                </span>
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en
                    ? 'Cloudflare Turnstile Site Key (Public)'
                    : 'Cloudflare Turnstile Site Key (Publik)'}
                </label>
                <input
                  type="text"
                  value={commentsCfg.turnstileSiteKey}
                  onChange={(e) => patchDraft({ turnstileSiteKey: e.target.value.trim() })}
                  placeholder="0x4AAAAAAA..."
                  className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {en
                    ? 'Safe to expose in frontend. Save the matching TURNSTILE_SECRET_KEY inside Cloudflare Worker Secrets.'
                    : 'Aman disimpan di sini. Pasangkan dengan TURNSTILE_SECRET_KEY di menu Variables & Secrets pada Cloudflare Worker Anda.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {en
                    ? 'Custom Blocked Keywords (Comma or Newline Separated)'
                    : 'Daftar Kata Terlarang Tambahan (Pisahkan Koma/Baris)'}
                </label>
                <textarea
                  rows={2}
                  value={commentsCfg.customBlockedWords}
                  onChange={(e) => patchDraft({ customBlockedWords: e.target.value })}
                  placeholder={en ? 'promo, casino, keyword...' : 'kata1, kata2, ...'}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60"
                />
              </div>
            </div>

            {publishedNotes.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {en
                    ? 'Lock Comments on Specific Articles (Optional)'
                    : 'Kunci Komentar per Artikel Tertentu (Opsional)'}
                </p>
                <div className="max-h-40 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                  {publishedNotes.map((n) => {
                    const locked = commentsCfg.lockedSlugs.includes(n.slug);
                    return (
                      <label
                        key={n.slug}
                        className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white dark:hover:bg-slate-900 text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={locked}
                          onChange={() => toggleLockedSlug(n.slug)}
                          className="rounded border-slate-300"
                        />
                        <span className="truncate text-slate-700 dark:text-slate-200">
                          {n.title}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                disabled={savingSettings}
                className="ml-cta-btn inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-xl disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                <span>
                  {savingSettings
                    ? en
                      ? 'Saving...'
                      : 'Menyimpan...'
                    : en
                    ? 'Save Comment Settings'
                    : 'Simpan Pengaturan Komentar'}
                </span>
              </button>
            </div>
          </section>
        </form>
      )}
    </div>
  );
}
