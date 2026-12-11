import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Info,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  MAX_CUSTOM_SNIPPET_CHARS,
  analyzeHtmlSnippet,
  normalizeCustomSnippetsConfig,
} from '../lib/customSnippets';
import { isEnglishLang } from '../lib/i18n';
import type { AdminSession, CustomSnippetsConfig, DevLogConfig } from '../types/note';

interface CustomSnippetsTabProps {
  config: DevLogConfig;
  session: AdminSession;
  onChangeDraft?: (nextSnippets: CustomSnippetsConfig) => void;
  onSaveCustomSnippets: (nextSnippets: CustomSnippetsConfig) => void;
}

interface SnippetPreset {
  id: string;
  label: string;
  target: 'head' | 'body' | 'both';
  headCode?: string;
  bodyCode?: string;
}

function getSnippetPresets(en: boolean): SnippetPreset[] {
  const gscPlaceholder = en ? 'YOUR_GOOGLE_VERIFICATION_CODE' : 'KODE_VERIFIKASI_GOOGLE_ANDA';
  const cfTokenPlaceholder = en ? 'YOUR_CLOUDFLARE_TOKEN' : 'TOKEN_CLOUDFLARE_ANDA';
  return [
    {
      id: 'gsc',
      label: 'Google Search Console',
      target: 'head',
      headCode: `<!-- Google Search Console Verification -->\n<meta name="google-site-verification" content="${gscPlaceholder}" />`,
    },
    {
      id: 'ga4',
      label: 'Google Analytics (GA4)',
      target: 'head',
      headCode: `<!-- Google tag (gtag.js) -->\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>\n<script>\n  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n  gtag('config', 'G-XXXXXXXXXX');\n</script>`,
    },
    {
      id: 'gtm',
      label: 'Google Tag Manager',
      target: 'both',
      headCode: `<!-- Google Tag Manager -->\n<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':\nnew Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],\nj=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=\n'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);\n})(window,document,'script','dataLayer','GTM-XXXXXXX');</script>\n<!-- End Google Tag Manager -->`,
      bodyCode: `<!-- Google Tag Manager (noscript) -->\n<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-XXXXXXX"\nheight="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>\n<!-- End Google Tag Manager (noscript) -->`,
    },
    {
      id: 'adsense',
      label: 'Google AdSense',
      target: 'head',
      headCode: `<!-- Google AdSense -->\n<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-XXXXXXXXXXXXXXXX" crossorigin="anonymous"></script>`,
    },
    {
      id: 'cf-analytics',
      label: 'Cloudflare Web Analytics',
      target: 'body',
      bodyCode: `<!-- Cloudflare Web Analytics -->\n<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${cfTokenPlaceholder}"}'></script>`,
    },
  ];
}

function appendSnippet(existing: string, addition: string): string {
  const cleanExisting = existing.trim();
  const cleanAddition = addition.trim();
  if (!cleanAddition) return existing;
  if (!cleanExisting) return cleanAddition;
  return `${cleanExisting}\n\n${cleanAddition}`;
}

export function CustomSnippetsTab({
  config,
  session,
  onChangeDraft,
  onSaveCustomSnippets,
}: CustomSnippetsTabProps) {
  const en = isEnglishLang(config.site.language);
  const [form, setForm] = useState<CustomSnippetsConfig>(() =>
    normalizeCustomSnippetsConfig(config.site.customSnippets)
  );
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setForm(normalizeCustomSnippetsConfig(config.site.customSnippets));
  }, [config.site.customSnippets]);

  const updateForm = (updater: (prev: CustomSnippetsConfig) => CustomSnippetsConfig) => {
    setForm((prev) => {
      const next = normalizeCustomSnippetsConfig(updater(prev));
      onChangeDraft?.(next);
      return next;
    });
  };

  const headAnalysis = useMemo(
    () => analyzeHtmlSnippet(form.headHtml, 'head', en),
    [form.headHtml, en]
  );
  const bodyAnalysis = useMemo(
    () => analyzeHtmlSnippet(form.bodyHtml, 'body', en),
    [form.bodyHtml, en]
  );

  const handleInsertPreset = (preset: SnippetPreset) => {
    setFeedback(null);
    updateForm((prev) => ({
      ...prev,
      enabled: true,
      headHtml: preset.headCode
        ? appendSnippet(prev.headHtml, preset.headCode).slice(0, MAX_CUSTOM_SNIPPET_CHARS)
        : prev.headHtml,
      bodyHtml: preset.bodyCode
        ? appendSnippet(prev.bodyHtml, preset.bodyCode).slice(0, MAX_CUSTOM_SNIPPET_CHARS)
        : prev.bodyHtml,
    }));
    setFeedback({
      type: 'ok',
      text: en
        ? `Inserted "${preset.label}" template. Replace placeholder IDs (e.g. G-XXXXXXXXXX) and click Save Snippets.`
        : `Template "${preset.label}" ditambahkan. Ganti ID placeholder (misal G-XXXXXXXXXX) lalu klik Simpan Snippet.`,
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (form.headHtml.length > MAX_CUSTOM_SNIPPET_CHARS || form.bodyHtml.length > MAX_CUSTOM_SNIPPET_CHARS) {
      setFeedback({
        type: 'err',
        text: en
          ? `Each snippet slot is limited to ${MAX_CUSTOM_SNIPPET_CHARS.toLocaleString()} characters.`
          : `Setiap slot snippet dibatasi maksimal ${MAX_CUSTOM_SNIPPET_CHARS.toLocaleString()} karakter.`,
      });
      return;
    }

    const normalized = normalizeCustomSnippetsConfig(form);
    onSaveCustomSnippets(normalized);

    const isD1 = config.storageMode === 'd1' && Boolean(config.d1.workerUrl.trim());
    setFeedback({
      type: 'ok',
      text: isD1
        ? session.d1Token
          ? en
            ? 'Custom head & body snippets saved and synced to Cloudflare D1.'
            : 'Snippet kustom <head> & <body> berhasil disimpan dan disinkronkan ke Cloudflare D1.'
          : en
          ? 'Custom snippets saved in this browser. Log in with Worker ADMIN_SECRET on your deployed site to sync to D1.'
          : 'Snippet kustom tersimpan di browser ini. Login dengan Worker ADMIN_SECRET agar tersinkron ke Cloudflare D1.'
        : en
        ? 'Custom snippets saved. Commit or copy public/config.js (and run npm run build for static HTML output).'
        : 'Snippet kustom berhasil disimpan. Simpan/salin public/config.js (dan jalankan build untuk output HTML statis).',
    });
  };

  return (
    <div className="space-y-5">
      {/* Intro & Security Notice */}
      <section className="rounded-xl border border-fuchsia-200/90 dark:border-fuchsia-800/60 bg-fuchsia-50/80 dark:bg-fuchsia-950/25 px-5 py-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-fuchsia-600 text-white dark:bg-fuchsia-400 dark:text-slate-950 shadow-xs shrink-0">
              <Code2 className="w-4 h-4" />
            </span>
            <h3 className="text-lg sm:text-xl font-display font-extrabold tracking-tight text-fuchsia-950 dark:text-fuchsia-50 leading-snug">
              {en
                ? '8. Custom Scripts & HTML Snippets (<head> / <body>)'
                : '8. Custom Script JS & Snippet HTML (<head> / <body>)'}
            </h3>
          </div>
          <span
            className={`text-[11px] font-semibold px-2.5 py-1 rounded-md border ${
              form.enabled
                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-slate-600 dark:text-slate-400'
            }`}
          >
            {form.enabled
              ? en
                ? 'Injection Active'
                : 'Injeksi Aktif'
              : en
              ? 'Inactive'
              : 'Nonaktif'}
          </span>
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {en
            ? 'Paste raw HTML or JavaScript snippets from third-party services such as Google Analytics (GA4), Google Search Console meta verification, Google Tag Manager, Google AdSense, Meta Pixel, or chat widgets.'
            : 'Tempelkan snippet HTML atau JavaScript sederhana dari pihak ke-3 seperti Google Analytics (GA4), tag verifikasi Google Search Console, Google Tag Manager, AdSense, Pixel, atau widget eksternal.'}
        </p>
        <div className="flex items-start gap-2 rounded-lg border border-amber-300/80 dark:border-amber-800/60 bg-amber-50/90 dark:bg-amber-950/35 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            {en
              ? 'Advanced feature: Only paste scripts from trusted providers. Keep "Public pages only" enabled so third-party scripts never execute inside Editor Room (/admin).'
              : 'Fitur Advanced: Hanya tempelkan kode dari layanan terpercaya. Biarkan opsi "Khusus halaman publik" aktif agar skrip pihak ke-3 tidak berjalan di dalam Editor Room (/admin).'}
          </span>
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
            feedback.type === 'err'
              ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {feedback.type === 'err' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Toggles + Quick Presets */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-5 space-y-4">
          <div className="space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) =>
                  updateForm((p) => ({ ...p, enabled: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>
                  {en
                    ? 'Enable custom <head> & <body> snippet injection'
                    : 'Aktifkan injeksi snippet kustom <head> & <body>'}
                </strong>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {en
                    ? 'Runs automatically in live browser view, Cloudflare Pages Edge HTML, and static SEO builds.'
                    : 'Berjalan otomatis di browser pengunjung, Edge HTML Cloudflare Pages, serta build HTML statis.'}
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.publicOnly}
                onChange={(e) =>
                  updateForm((p) => ({ ...p, publicOnly: e.target.checked }))
                }
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                <strong>
                  {en
                    ? 'Public pages only (exclude Editor Room /admin) — Recommended'
                    : 'Khusus halaman publik (nonaktif di Editor Room /admin) — Disarankan'}
                </strong>
                <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  {en
                    ? 'Prevents analytics pageviews from counting admin sessions and isolates third-party scripts from your dashboard.'
                    : 'Mencegah hit admin terhitung di analitik dan melindungi dashboard admin dari skrip pihak ke-3.'}
                </span>
              </span>
            </label>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              {en ? 'Quick Template Presets (Click to Insert):' : 'Template Cepat (Klik untuk Sisipkan):'}
            </p>
            <div className="flex flex-wrap gap-2">
              {getSnippetPresets(en).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleInsertPreset(preset)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-fuchsia-600 dark:text-fuchsia-400" />
                  <span>{preset.label}</span>
                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                    {preset.target === 'both'
                      ? '<head>+<body>'
                      : `<${preset.target}>`}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Slot 1: <head> */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label
                htmlFor="custom-head-snippet"
                className="block text-sm font-display font-bold text-slate-900 dark:text-white"
              >
                {en ? 'Custom <head> HTML / JS' : 'Snippet Kustom di dalam <head>'}
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {en
                  ? 'Ideal for <meta> verification (Search Console), Google Analytics (gtag.js), GTM head script, AdSense, or custom <link>/<style>.'
                  : 'Cocok untuk tag verifikasi <meta> (Search Console), Google Analytics (gtag.js), skrip head GTM, AdSense, atau <link>/<style>.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {form.headHtml.length.toLocaleString()} / {MAX_CUSTOM_SNIPPET_CHARS.toLocaleString()}
              </span>
              {form.headHtml.trim() && (
                <button
                  type="button"
                  onClick={() => updateForm((p) => ({ ...p, headHtml: '' }))}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{en ? 'Clear' : 'Kosongkan'}</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            id="custom-head-snippet"
            rows={8}
            spellCheck={false}
            maxLength={MAX_CUSTOM_SNIPPET_CHARS}
            value={form.headHtml}
            onChange={(e) =>
              updateForm((p) => ({ ...p, headHtml: e.target.value }))
            }
            placeholder={
              en
                ? `<!-- Example: Google Search Console & Google Analytics -->\n<meta name="google-site-verification" content="..." />\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>`
                : `<!-- Contoh: Google Search Console & Google Analytics -->\n<meta name="google-site-verification" content="..." />\n<script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>`
            }
            className="w-full p-3.5 text-xs font-mono leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
              <Info className="w-3.5 h-3.5 shrink-0" />
              {headAnalysis.totalElements === 0 ? (
                <span>{en ? 'No tags entered yet.' : 'Belum ada tag yang diisi.'}</span>
              ) : (
                <span className="font-mono">
                  {en ? 'Detected:' : 'Terdeteksi:'}{' '}
                  {[
                    headAnalysis.metas > 0 ? `${headAnalysis.metas} <meta>` : '',
                    headAnalysis.scripts > 0 ? `${headAnalysis.scripts} <script>` : '',
                    headAnalysis.links > 0 ? `${headAnalysis.links} <link>` : '',
                    headAnalysis.styles > 0 ? `${headAnalysis.styles} <style>` : '',
                    headAnalysis.noscripts > 0 ? `${headAnalysis.noscripts} <noscript>` : '',
                    headAnalysis.others > 0 ? `${headAnalysis.others} other` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
          </div>

          {headAnalysis.warnings.length > 0 && (
            <div className="space-y-1">
              {headAnalysis.warnings.map((w, idx) => (
                <p
                  key={idx}
                  className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}
        </section>

        {/* Slot 2: <body> */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/75 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label
                htmlFor="custom-body-snippet"
                className="block text-sm font-display font-bold text-slate-900 dark:text-white"
              >
                {en ? 'Custom <body> HTML / JS (Before </body>)' : 'Snippet Kustom di dalam <body> (Sebelum </body>)'}
              </label>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                {en
                  ? 'Ideal for GTM <noscript> fallback, Cloudflare Web Analytics beacon, live chat widgets, or deferred footer scripts.'
                  : 'Cocok untuk <noscript> GTM, Cloudflare Web Analytics, widget chat, atau skrip footer tambahan.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                {form.bodyHtml.length.toLocaleString()} / {MAX_CUSTOM_SNIPPET_CHARS.toLocaleString()}
              </span>
              {form.bodyHtml.trim() && (
                <button
                  type="button"
                  onClick={() => updateForm((p) => ({ ...p, bodyHtml: '' }))}
                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>{en ? 'Clear' : 'Kosongkan'}</span>
                </button>
              )}
            </div>
          </div>

          <textarea
            id="custom-body-snippet"
            rows={7}
            spellCheck={false}
            maxLength={MAX_CUSTOM_SNIPPET_CHARS}
            value={form.bodyHtml}
            onChange={(e) =>
              updateForm((p) => ({ ...p, bodyHtml: e.target.value }))
            }
            placeholder={
              en
                ? `<!-- Example: GTM noscript or footer analytics script -->\n<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "..."}'></script>`
                : `<!-- Contoh: GTM noscript atau script footer -->\n<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "..."}'></script>`
            }
            className="w-full p-3.5 text-xs font-mono leading-relaxed rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--ml-accent)]"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-400">
              <Info className="w-3.5 h-3.5 shrink-0" />
              {bodyAnalysis.totalElements === 0 ? (
                <span>{en ? 'No tags entered yet.' : 'Belum ada tag yang diisi.'}</span>
              ) : (
                <span className="font-mono">
                  {en ? 'Detected:' : 'Terdeteksi:'}{' '}
                  {[
                    bodyAnalysis.scripts > 0 ? `${bodyAnalysis.scripts} <script>` : '',
                    bodyAnalysis.noscripts > 0 ? `${bodyAnalysis.noscripts} <noscript>` : '',
                    bodyAnalysis.metas > 0 ? `${bodyAnalysis.metas} <meta>` : '',
                    bodyAnalysis.links > 0 ? `${bodyAnalysis.links} <link>` : '',
                    bodyAnalysis.styles > 0 ? `${bodyAnalysis.styles} <style>` : '',
                    bodyAnalysis.others > 0 ? `${bodyAnalysis.others} element` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              )}
            </div>
          </div>

          {bodyAnalysis.warnings.length > 0 && (
            <div className="space-y-1">
              {bodyAnalysis.warnings.map((w, idx) => (
                <p
                  key={idx}
                  className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </p>
              ))}
            </div>
          )}
        </section>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2.5 text-xs font-semibold rounded-lg ml-cta-btn min-h-[40px]"
          >
            {en ? 'Save Custom Snippets' : 'Simpan Pengaturan Snippet'}
          </button>
        </div>
      </form>
    </div>
  );
}
