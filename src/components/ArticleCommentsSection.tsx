import {
  CheckCircle2,
  CornerDownRight,
  Lock,
  MessageSquareText,
  Pin,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_COMMENTS_CONFIG, normalizeCommentsConfig } from '../lib/config';
import { isEnglishLang, normalizeSiteLanguage } from '../lib/i18n';
import { StorageAdapter } from '../lib/storage/adapter';
import type {
  ArticleComment,
  DevLogConfig,
  Note,
  PublicCommentsSettings,
  SiteLanguage,
} from '../types/note';

interface TurnstileApi {
  render: (
    container: HTMLElement,
    params: {
      sitekey: string;
      theme?: 'light' | 'dark' | 'auto';
      callback?: (token: string) => void;
      'expired-callback'?: () => void;
      'error-callback'?: () => void;
    }
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

interface ArticleCommentsSectionProps {
  config: DevLogConfig;
  note: Note;
  isDark?: boolean;
  isAuthenticated?: boolean;
}

let turnstileScriptPromise: Promise<void> | null = null;

function loadTurnstileScriptOnce(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (turnstileScriptPromise) return turnstileScriptPromise;

  turnstileScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-mindlog-turnstile="1"]'
    );
    if (existing) {
      if (window.turnstile) {
        resolve();
        return;
      }
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('TURNSTILE_LOAD_ERROR')), {
        once: true,
      });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.defer = true;
    script.setAttribute('data-mindlog-turnstile', '1');
    script.onload = () => resolve();
    script.onerror = () => {
      turnstileScriptPromise = null;
      reject(new Error('TURNSTILE_LOAD_ERROR'));
    };
    document.head.appendChild(script);
  });

  return turnstileScriptPromise;
}

function formatCommentDate(iso: string, language: SiteLanguage): string {
  try {
    return new Date(iso).toLocaleDateString(normalizeSiteLanguage(language), {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export function ArticleCommentsSection({
  config,
  note,
  isDark,
  isAuthenticated,
}: ArticleCommentsSectionProps) {
  const en = isEnglishLang(config.site.language);
  const localCommentsCfg = useMemo(
    () => normalizeCommentsConfig(config.comments || DEFAULT_COMMENTS_CONFIG),
    [config.comments]
  );

  const preloadedForNote = useMemo(() => {
    if (typeof window === 'undefined') return null;
    const pre = window.__DEVLOG_INITIAL_COMMENTS__;
    if (pre && pre.slug === note.slug) return pre;
    return null;
  }, [note.slug]);

  const [comments, setComments] = useState<ArticleComment[]>(
    () => preloadedForNote?.comments || []
  );
  const [totalCount, setTotalCount] = useState<number>(
    () => preloadedForNote?.totalCount || 0
  );
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<{ createdAt: string; id: string } | null>(null);
  const [publicSettings, setPublicSettings] = useState<PublicCommentsSettings | null>(
    () => preloadedForNote?.settings || null
  );
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [composerOpen, setComposerOpen] = useState(false);
  const [replyTarget, setReplyTarget] = useState<ArticleComment | null>(null);
  const [authorName, setAuthorName] = useState('');
  const [content, setContent] = useState('');
  const [honeypotWebsite, setHoneypotWebsite] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileError, setTurnstileError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);

  const turnstileContainerRef = useRef<HTMLDivElement | null>(null);
  const turnstileWidgetIdRef = useRef<string | null>(null);

  const isD1BackendReady =
    config.storageMode === 'd1' && Boolean(config.d1.workerUrl.trim());

  const effectiveSettings = useMemo(() => {
    const lockedFromLocal = localCommentsCfg.lockedSlugs.includes(note.slug);
    return {
      enabled: publicSettings ? publicSettings.enabled : localCommentsCfg.enabled,
      moderationMode: publicSettings
        ? publicSettings.moderationMode
        : localCommentsCfg.moderationMode,
      minChars: publicSettings ? publicSettings.minChars : localCommentsCfg.minChars,
      minWords: publicSettings ? publicSettings.minWords : localCommentsCfg.minWords,
      maxChars: publicSettings ? publicSettings.maxChars : localCommentsCfg.maxChars,
      requireTurnstile: publicSettings
        ? publicSettings.requireTurnstile
        : localCommentsCfg.requireTurnstile,
      turnstileSiteKey:
        publicSettings?.turnstileSiteKey || localCommentsCfg.turnstileSiteKey || '',
      turnstileServerConfigured: publicSettings?.turnstileServerConfigured ?? false,
      isArticleLocked: publicSettings ? publicSettings.isArticleLocked : lockedFromLocal,
    };
  }, [localCommentsCfg, note.slug, publicSettings]);

  const fetchInitialComments = useCallback(async () => {
    if (!isD1BackendReady) return;
    setLoading(true);
    try {
      const adapter = new StorageAdapter(config);
      const data = await adapter.listPublicComments(note.slug, { limit: 15 });
      setComments(data.comments || []);
      setTotalCount(Number(data.totalCount || 0));
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor || null);
      if (data.settings) setPublicSettings(data.settings);
    } catch {
      // Pertahankan SSR preload jika refresh gagal sementara
    } finally {
      setLoading(false);
    }
  }, [config, isD1BackendReady, note.slug]);

  useEffect(() => {
    const pre =
      typeof window !== 'undefined' &&
      window.__DEVLOG_INITIAL_COMMENTS__ &&
      window.__DEVLOG_INITIAL_COMMENTS__.slug === note.slug
        ? window.__DEVLOG_INITIAL_COMMENTS__
        : null;
    setComments(pre?.comments || []);
    setTotalCount(pre?.totalCount || 0);
    setHasMore(false);
    setNextCursor(null);
    setPublicSettings(pre?.settings || null);
    setComposerOpen(false);
    setReplyTarget(null);
    setSubmitError(null);
    setSubmitNotice(null);
    setTurnstileToken('');

    void fetchInitialComments();
  }, [fetchInitialComments, note.slug]);

  const handleLoadMore = async () => {
    if (!isD1BackendReady || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const adapter = new StorageAdapter(config);
      const data = await adapter.listPublicComments(note.slug, {
        limit: 15,
        cursorCreatedAt: nextCursor.createdAt,
        cursorId: nextCursor.id,
      });
      setComments((prev) => {
        const existingIds = new Set(prev.map((c) => c.id));
        const incoming = (data.comments || []).filter((c) => !existingIds.has(c.id));
        return [...prev, ...incoming];
      });
      setHasMore(Boolean(data.hasMore));
      setNextCursor(data.nextCursor || null);
    } catch {
      // ignore load more transient errors
    } finally {
      setLoadingMore(false);
    }
  };

  // Lazy-load Cloudflare Turnstile hanya saat formulir dibuka pembaca (0ms dampak LCP/INP awal)
  const needsTurnstileWidget =
    composerOpen &&
    effectiveSettings.requireTurnstile &&
    Boolean(effectiveSettings.turnstileSiteKey.trim());

  useEffect(() => {
    if (!needsTurnstileWidget) {
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
      return;
    }

    let cancelled = false;
    setTurnstileError('');
    setTurnstileReady(false);
    setTurnstileToken('');

    loadTurnstileScriptOnce()
      .then(() => {
        if (cancelled || !turnstileContainerRef.current || !window.turnstile) return;
        if (turnstileWidgetIdRef.current) {
          try {
            window.turnstile.remove(turnstileWidgetIdRef.current);
          } catch {
            // ignore
          }
          turnstileWidgetIdRef.current = null;
        }
        const widgetId = window.turnstile.render(turnstileContainerRef.current, {
          sitekey: effectiveSettings.turnstileSiteKey,
          theme: isDark ? 'dark' : 'light',
          callback: (tok: string) => {
            if (!cancelled) {
              setTurnstileToken(tok);
              setTurnstileReady(true);
              setTurnstileError('');
            }
          },
          'expired-callback': () => {
            if (!cancelled) setTurnstileToken('');
          },
          'error-callback': () => {
            if (!cancelled) {
              setTurnstileToken('');
              setTurnstileError(
                en
                  ? 'Security verification failed to load. Please refresh or retry.'
                  : 'Verifikasi anti-bot gagal dimuat. Silakan coba ulang.'
              );
            }
          },
        });
        turnstileWidgetIdRef.current = widgetId;
        setTurnstileReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setTurnstileError(
            en
              ? 'Could not load Cloudflare Turnstile script.'
              : 'Gagal memuat skrip keamanan Cloudflare Turnstile.'
          );
        }
      });

    return () => {
      cancelled = true;
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(turnstileWidgetIdRef.current);
        } catch {
          // ignore
        }
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [effectiveSettings.turnstileSiteKey, en, isDark, needsTurnstileWidget]);

  const { rootComments, repliesByParent } = useMemo(() => {
    const roots: ArticleComment[] = [];
    const repliesMap = new Map<string, ArticleComment[]>();
    for (const c of comments) {
      if (!c.parentId) {
        roots.push(c);
      } else {
        const list = repliesMap.get(c.parentId) || [];
        list.push(c);
        repliesMap.set(c.parentId, list);
      }
    }
    return { rootComments: roots, repliesByParent: repliesMap };
  }, [comments]);

  const wordCount = useMemo(() => {
    const trimmed = content.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }, [content]);

  const charCount = content.trim().length;
  const isReadOnly =
    effectiveSettings.moderationMode === 'frozen' || effectiveSettings.isArticleLocked;

  const openComposer = (targetParent: ArticleComment | null = null) => {
    setReplyTarget(targetParent);
    setComposerOpen(true);
    setSubmitError(null);
    setSubmitNotice(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setSubmitNotice(null);

    const cleanAuthor = authorName.trim();
    const cleanBody = content.trim();
    if (cleanAuthor.length < 2) {
      setSubmitError(
        en
          ? 'Please enter a display name (at least 2 characters).'
          : 'Masukkan nama tampilan minimal 2 karakter.'
      );
      return;
    }
    if (cleanBody.length < effectiveSettings.minChars) {
      setSubmitError(
        en
          ? `Comment must be at least ${effectiveSettings.minChars} characters to add value to the discussion.`
          : `Komentar minimal ${effectiveSettings.minChars} karakter agar diskusi bermanfaat bagi pembaca.`
      );
      return;
    }
    if (wordCount < effectiveSettings.minWords) {
      setSubmitError(
        en
          ? `Please write at least ${effectiveSettings.minWords} meaningful words.`
          : `Tuliskan minimal ${effectiveSettings.minWords} kata yang relevan dengan topik artikel.`
      );
      return;
    }
    if (needsTurnstileWidget && !turnstileToken) {
      setSubmitError(
        en
          ? 'Please complete the human verification check before submitting.'
          : 'Selesaikan verifikasi anti-bot Turnstile terlebih dahulu sebelum mengirim.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const adapter = new StorageAdapter(config);
      const res = await adapter.submitPublicComment({
        articleSlug: note.slug,
        parentId: replyTarget ? replyTarget.id : null,
        authorName: cleanAuthor,
        content: cleanBody,
        turnstileToken: turnstileToken || undefined,
        website: honeypotWebsite,
      });

      setSubmitNotice(res.message);
      setContent('');
      setReplyTarget(null);
      setComposerOpen(false);
      setTurnstileToken('');

      if (res.status === 'approved' && res.comment) {
        setComments((prev) => [res.comment!, ...prev]);
        setTotalCount((n) => n + 1);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to submit comment.'
          : 'Gagal mengirim komentar.'
      );
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.reset(turnstileWidgetIdRef.current);
          setTurnstileToken('');
        } catch {
          // ignore
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (note.status !== 'published' || !effectiveSettings.enabled) {
    return null;
  }

  if (!isD1BackendReady) {
    if (!isAuthenticated) return null;
    return (
      <section
        id="comments"
        className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800"
      >
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 p-5 text-xs text-slate-600 dark:text-slate-300 flex items-start gap-3">
          <MessageSquareText className="w-4 h-4 shrink-0 mt-0.5 ml-accent-text" />
          <div>
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              {en
                ? 'Reader Comments Require Cloudflare D1 + Worker'
                : 'Kolom Komentar Membutuhkan Mode Cloudflare D1 + Worker'}
            </p>
            <p className="mt-1 leading-relaxed">
              {en
                ? 'Switch storage mode to Cloudflare D1 in Editor Room → Settings to enable server-filtered guest comments and Turnstile protection.'
                : 'Aktifkan penyimpanan Cloudflare D1 di Editor Room → Pengaturan untuk mengaktifkan komentar pembaca berfilter SEO & anti-spam Cloudflare.'}
            </p>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      id="comments"
      aria-labelledby="comments-heading"
      className="mt-12 pt-8 border-t border-slate-200 dark:border-slate-800"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2
            id="comments-heading"
            className="text-lg sm:text-xl font-display font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <MessageSquareText className="w-5 h-5 ml-accent-text shrink-0" />
            <span>
              {en ? 'Reader Discussion' : 'Diskusi Pembaca'}
              <span className="ml-2 text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                ({totalCount})
              </span>
            </span>
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {en
              ? 'Substantive technical questions and insights are reviewed to keep the article helpful for every reader.'
              : 'Tulis pertanyaan teknis, pengalaman, atau catatan tambahan yang relevan dengan artikel ini.'}
          </p>
        </div>

        {!isReadOnly && !composerOpen && (
          <button
            type="button"
            onClick={() => openComposer(null)}
            className="ml-cta-btn inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold shadow-sm"
          >
            <MessageSquareText className="w-4 h-4" />
            <span>{en ? 'Write a Comment' : 'Tulis Komentar'}</span>
          </button>
        )}
      </div>

      {isReadOnly && (
        <div className="mb-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 shrink-0 text-slate-500" />
          <span>
            {en
              ? 'Comments are temporarily closed for this article.'
              : 'Kolom komentar untuk artikel ini sedang dalam mode baca-saja.'}
          </span>
        </div>
      )}

      {submitNotice && (
        <div className="mb-5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          <span>{submitNotice}</span>
        </div>
      )}

      {composerOpen && !isReadOnly && (
        <form
          onSubmit={handleSubmit}
          className="mb-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 flex items-center gap-2">
              {replyTarget ? (
                <>
                  <CornerDownRight className="w-4 h-4 ml-accent-text" />
                  <span>
                    {en
                      ? `Replying to ${replyTarget.authorName}`
                      : `Membalas komentar ${replyTarget.authorName}`}
                  </span>
                </>
              ) : (
                <span>{en ? 'Contribute to the discussion' : 'Tambahkan Tanggapan'}</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setComposerOpen(false);
                setReplyTarget(null);
                setSubmitError(null);
              }}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1 rounded-lg"
            >
              {en ? 'Cancel' : 'Batal'}
            </button>
          </div>

          {/* Honeypot tersembunyi untuk menyaring bot otomatis */}
          <div className="sr-only" aria-hidden="true">
            <label>
              Website
              <input
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                value={honeypotWebsite}
                onChange={(e) => setHoneypotWebsite(e.target.value)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {en ? 'Display Name' : 'Nama Pembaca'}
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={40}
                value={authorName}
                onChange={(e) => setAuthorName(e.target.value)}
                placeholder={en ? 'Your name (2–40 chars)' : 'Nama Anda (2–40 karakter)'}
                className="w-full px-3 py-2 text-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
              />
            </div>
            <div className="flex items-end">
              <div className="w-full rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/70 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 shrink-0 ml-accent-text" />
                <span>
                  {en
                    ? 'Plain text only. Links, scripts, and empty one-liners are automatically rejected.'
                    : 'Teks biasa saja. Tautan, HTML, dan komentar basa-basi kosong otomatis ditolak.'}
                </span>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {en ? 'Your Comment' : 'Isi Komentar'}
              </label>
              <span
                className={`text-[11px] tabular-nums ${
                  charCount >= effectiveSettings.minChars &&
                  wordCount >= effectiveSettings.minWords
                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {wordCount}/{effectiveSettings.minWords}+ {en ? 'words' : 'kata'} · {charCount}/
                {effectiveSettings.maxChars} {en ? 'chars' : 'karakter'}
              </span>
            </div>
            <textarea
              required
              rows={4}
              maxLength={effectiveSettings.maxChars}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={
                en
                  ? `Share a specific question, experience, or insight (min. ${effectiveSettings.minChars} chars & ${effectiveSettings.minWords} words)...`
                  : `Tuliskan pertanyaan spesifik, pengalaman praktik, atau catatan teknis (min. ${effectiveSettings.minChars} karakter & ${effectiveSettings.minWords} kata)...`
              }
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
            />
          </div>

          {needsTurnstileWidget && (
            <div className="space-y-1.5">
              <div ref={turnstileContainerRef} className="min-h-[65px]" />
              {!turnstileReady && !turnstileError && (
                <p className="text-[11px] text-slate-500">
                  {en
                    ? 'Loading Cloudflare Turnstile verification...'
                    : 'Memuat verifikasi keamanan Cloudflare Turnstile...'}
                </p>
              )}
              {turnstileError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">{turnstileError}</p>
              )}
            </div>
          )}

          {submitError && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {submitError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {effectiveSettings.moderationMode === 'strict-pending'
                ? en
                  ? 'New comments appear after moderator review.'
                  : 'Komentar baru akan tampil setelah ditinjau pengelola.'
                : en
                ? 'Verified clean comments publish immediately.'
                : 'Komentar yang lolos filter kualitas & keamanan langsung terbit.'}
            </p>
            <button
              type="submit"
              disabled={submitting || (needsTurnstileWidget && !turnstileToken)}
              className="ml-cta-btn inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? en
                    ? 'Submitting...'
                    : 'Mengirim...'
                  : en
                  ? 'Post Comment'
                  : 'Kirim Komentar'}
              </span>
            </button>
          </div>
        </form>
      )}

      {loading && comments.length === 0 ? (
        <div className="space-y-3">
          {[1, 2].map((idx) => (
            <div
              key={idx}
              className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 animate-pulse"
            >
              <div className="h-3.5 w-36 bg-slate-200 dark:bg-slate-800 rounded mb-2.5" />
              <div className="h-3 w-full bg-slate-100 dark:bg-slate-800/70 rounded mb-1.5" />
              <div className="h-3 w-4/5 bg-slate-100 dark:bg-slate-800/70 rounded" />
            </div>
          ))}
        </div>
      ) : rootComments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {en
            ? 'No approved comments yet. Be the first to ask a thoughtful question or share an insight.'
            : 'Belum ada komentar tampil pada artikel ini. Jadilah yang pertama membagikan pertanyaan atau pengalaman teknis Anda.'}
        </div>
      ) : (
        <div className="space-y-4">
          {rootComments.map((comment) => {
            const childReplies = repliesByParent.get(comment.id) || [];
            return (
              <article
                key={comment.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 p-4 sm:p-5"
              >
                <header className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {comment.authorName}
                    </span>
                    {comment.authorRole === 'admin' && (
                      <span className="font-semibold ml-accent-text">
                        · {en ? 'Author' : 'Penulis'}
                      </span>
                    )}
                    {comment.isPinned && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium ml-accent-text">
                        <Pin className="w-3 h-3" />
                        <span>{en ? 'Pinned' : 'Disematkan'}</span>
                      </span>
                    )}
                  </div>
                  <time
                    dateTime={comment.createdAt}
                    className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
                  >
                    {formatCommentDate(comment.createdAt, config.site.language)}
                  </time>
                </header>

                <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words">
                  {comment.content}
                </p>

                {!isReadOnly && (
                  <div className="mt-3">
                    <button
                      type="button"
                      onClick={() => openComposer(comment)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 inline-flex items-center gap-1.5"
                    >
                      <CornerDownRight className="w-3.5 h-3.5" />
                      <span>{en ? 'Reply' : 'Balas'}</span>
                    </button>
                  </div>
                )}

                {childReplies.length > 0 && (
                  <div className="mt-4 pl-4 sm:pl-5 border-l-2 border-slate-200 dark:border-slate-800 space-y-3">
                    {childReplies.map((reply) => (
                      <div key={reply.id} className="pt-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-2 text-xs">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {reply.authorName}
                            </span>
                            {reply.authorRole === 'admin' && (
                              <span className="font-semibold ml-accent-text">
                                · {en ? 'Author' : 'Penulis'}
                              </span>
                            )}
                          </div>
                          <time
                            dateTime={reply.createdAt}
                            className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums"
                          >
                            {formatCommentDate(reply.createdAt, config.site.language)}
                          </time>
                        </div>
                        <p className="text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-line break-words">
                          {reply.content}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}

          {hasMore && (
            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors disabled:opacity-50"
              >
                {loadingMore
                  ? en
                    ? 'Loading...'
                    : 'Memuat...'
                  : en
                  ? 'Load more comments'
                  : 'Muat komentar lainnya'}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
