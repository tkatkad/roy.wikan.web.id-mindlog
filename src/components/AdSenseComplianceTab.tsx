import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleAlert,
  Code2,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  Globe,
  Layers,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  auditAdSenseReadiness,
  buildAdSenseSlotSnippet,
  generateAdsTxt,
  normalizeAdSlotId,
  normalizeManualAdsConfig,
  normalizePublisherId,
  parseAdSenseUnitSnippet,
} from '../lib/adsense';
import { DEFAULT_CONTACT_NOTE_EN, DEFAULT_CONTACT_NOTE_ID, isEnglishLang } from '../lib/i18n';
import type { StorageAdapter } from '../lib/storage/adapter';
import type {
  AdSenseConfig,
  AdSenseManualSlotConfig,
  AdSenseManualSlotsConfig,
  AdSenseSlotFormat,
  AdminSession,
  DevLogConfig,
  Note,
} from '../types/note';
import type { LegalPageId } from './LegalPagesView';

type ManualSlotKey = 'topArticle' | 'midArticle' | 'bottomArticle';

interface AdSenseComplianceTabProps {
  config: DevLogConfig;
  notes: Note[];
  session: AdminSession;
  storage: StorageAdapter;
  onSaveAdsenseConfig: (nextAdsense: AdSenseConfig) => void;
  onOpenLegalPage: (page: LegalPageId) => void;
}

function downloadAdsTxt(content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ads.txt';
  a.click();
  URL.revokeObjectURL(url);
}

export function AdSenseComplianceTab({
  config,
  notes,
  session,
  storage,
  onSaveAdsenseConfig,
  onOpenLegalPage,
}: AdSenseComplianceTabProps) {
  const [form, setForm] = useState<AdSenseConfig>(() => ({
    ...config.adsense,
    manualAds: normalizeManualAdsConfig(config.adsense.manualAds),
  }));
  const [copiedAdsTxt, setCopiedAdsTxt] = useState(false);
  const [copiedSlotKey, setCopiedSlotKey] = useState<ManualSlotKey | null>(null);
  const [syncingAdsTxt, setSyncingAdsTxt] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const en = isEnglishLang(config.site.language);

  useEffect(() => {
    setForm({
      ...config.adsense,
      manualAds: normalizeManualAdsConfig(config.adsense.manualAds),
    });
  }, [config.adsense]);

  const manualAds: AdSenseManualSlotsConfig = useMemo(
    () => normalizeManualAdsConfig(form.manualAds),
    [form.manualAds]
  );

  const previewConfig: DevLogConfig = useMemo(
    () => ({ ...config, adsense: { ...form, manualAds } }),
    [config, form, manualAds]
  );

  const auditItems = useMemo(
    () => auditAdSenseReadiness(previewConfig, notes),
    [previewConfig, notes]
  );

  const adsTxtContent = useMemo(
    () => generateAdsTxt(form.publisherId, en),
    [form.publisherId, en]
  );
  const parsedPub = useMemo(() => normalizePublisherId(form.publisherId), [form.publisherId]);

  const passedCount = auditItems.filter((i) => i.status === 'pass').length;

  const updateManualAds = (updater: (prev: AdSenseManualSlotsConfig) => AdSenseManualSlotsConfig) => {
    setForm((prev) => ({
      ...prev,
      manualAds: updater(normalizeManualAdsConfig(prev.manualAds)),
    }));
  };

  const updateManualSlot = (
    key: ManualSlotKey,
    patch: Partial<AdSenseManualSlotConfig>
  ) => {
    updateManualAds((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
  };

  const handleSlotIdOrSnippetChange = (key: ManualSlotKey, rawValue: string) => {
    const trimmed = rawValue.trim();
    // Jika user menempelkan kode HTML <ins>...</ins> AdSense lengkap, ekstrak otomatis
    if (trimmed.includes('<ins') || trimmed.includes('data-ad-slot') || trimmed.includes('pub-')) {
      const parsed = parseAdSenseUnitSnippet(trimmed);
      if (parsed.publisherId && !normalizePublisherId(form.publisherId)) {
        setForm((prev) => ({ ...prev, publisherId: parsed.publisherId || prev.publisherId }));
      }
      if (parsed.slotId) {
        updateManualSlot(key, {
          slotId: parsed.slotId,
          ...(parsed.format ? { format: parsed.format } : {}),
        });
        setFeedback({
          type: 'ok',
          text: en
            ? `Smart Paste extracted Slot ID (${parsed.slotId})${parsed.format ? ` and detected "${parsed.format}" format` : ''}.`
            : `Smart Paste berhasil mengekstrak Slot ID (${parsed.slotId})${parsed.format ? ` serta format "${parsed.format}"` : ''}.`,
        });
        return;
      }
    }

    const digitsOnly = rawValue.replace(/\D/g, '').slice(0, 20);
    updateManualSlot(key, { slotId: digitsOnly });
  };

  const handleCopySlotSnippet = async (key: ManualSlotKey, snippet: string) => {
    await navigator.clipboard.writeText(snippet);
    setCopiedSlotKey(key);
    setTimeout(() => setCopiedSlotKey((cur) => (cur === key ? null : cur)), 2000);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (form.publisherId.trim() && !parsedPub) {
      setFeedback({
        type: 'err',
        text: en
          ? 'Invalid Publisher ID format. Use ca-pub-XXXXXXXXXXXXXXXX (10–20 digits).'
          : 'Format Publisher ID tidak valid. Gunakan format ca-pub-XXXXXXXXXXXXXXXX (10–20 digit angka).',
      });
      return;
    }

    const normalizedManual = normalizeManualAdsConfig(form.manualAds);
    const slotKeys: ManualSlotKey[] = ['topArticle', 'midArticle', 'bottomArticle'];
    for (const key of slotKeys) {
      const s = normalizedManual[key];
      const hasRawSlotInput = Boolean((form.manualAds?.[key]?.slotId || '').trim());
      if (hasRawSlotInput && !normalizeAdSlotId(form.manualAds?.[key]?.slotId || '')) {
        setFeedback({
          type: 'err',
          text: en
            ? `Invalid Slot ID for "${key}". Use 6–20 numeric digits from your AdSense ad unit.`
            : `Format Slot ID untuk "${key}" tidak valid. Gunakan 6–20 digit angka dari unit iklan AdSense Anda.`,
        });
        return;
      }
      if (normalizedManual.enabled && normalizedManual.approvedByAdsense && s.enabled && !s.slotId && !s.customHtml?.trim()) {
        setFeedback({
          type: 'err',
          text: en
            ? `Slot "${key}" is turned ON, so enter its numeric AdSense Slot ID or custom HTML override (or turn it OFF).`
            : `Slot "${key}" diaktifkan, jadi isi Slot ID angka dari AdSense atau custom HTML override (atau matikan slot tersebut).`,
        });
        return;
      }
    }

    onSaveAdsenseConfig({
      ...form,
      publisherId: parsedPub ? parsedPub.caPub : form.publisherId.trim(),
      manualAds: normalizedManual,
    });
    const isD1 = config.storageMode === 'd1' && Boolean(config.d1.workerUrl.trim());
    setFeedback({
      type: 'ok',
      text: isD1
        ? session.d1Token
          ? en
            ? 'AdSense compliance, manual ad slots, & legal page details saved and synced directly to Cloudflare D1 (no public/config.js commit needed).'
            : 'Data kepatuhan AdSense, slot iklan manual, & halaman legal berhasil disimpan dan disinkronkan langsung ke database Cloudflare D1 (tidak perlu update public/config.js).'
          : en
          ? 'AdSense compliance & manual ad settings saved in this browser. Sign in with Worker ADMIN_SECRET on your deployed site to sync automatically to Cloudflare D1.'
          : 'Data kepatuhan AdSense & slot iklan manual disimpan di browser. Login dengan Secret Worker ADMIN_SECRET agar tersinkron otomatis ke database Cloudflare D1.'
        : en
        ? 'AdSense compliance, manual ad slots, & legal page details saved. Copy public/config.js or sign in with GitHub PAT to commit permanently.'
        : 'Data kepatuhan AdSense, slot iklan manual, & halaman legal berhasil disimpan. Jangan lupa salin config.js atau login GitHub PAT untuk deploy permanen.',
    });
  };

  const handleAutofillDefaults = () => {
    const today = new Date().toISOString().split('T')[0];
    setForm((prev) => ({
      ...prev,
      enableCookieNotice: true,
      contactPhone: config.site.footerWhatsapp?.trim() || '+628986886061',
      location: prev.location.trim() || 'Indonesia',
      legalEntityName: `${config.site.title} (${config.site.author})`,
      lastUpdated: today,
      aboutBio: en
        ? `${config.site.title} is a technical notebook, software engineering publication, and open knowledge archive written by ${config.site.author} to help developers and technology learners understand practical system implementations.`
        : `${config.site.title} adalah publikasi catatan teknis, dokumentasi rekayasa perangkat lunak, serta arsip pengetahuan terbuka yang ditulis oleh ${config.site.author} untuk membantu developer dan pembelajar teknologi memahami implementasi sistem secara praktis.`,
      contactNote: en ? DEFAULT_CONTACT_NOTE_EN : DEFAULT_CONTACT_NOTE_ID,
    }));
    setFeedback({
      type: 'ok',
      text: en
        ? 'Default details populated from your site name, author, and footer WhatsApp number. Click Save AdSense Settings to apply.'
        : 'Isian default otomatis telah diisi berdasarkan nama situs, penulis, dan nomor WhatsApp footer Anda. Klik Simpan Pengaturan AdSense untuk menerapkan.',
    });
  };

  const handleCopyAdsTxt = async () => {
    await navigator.clipboard.writeText(adsTxtContent);
    setCopiedAdsTxt(true);
    setTimeout(() => setCopiedAdsTxt(false), 2000);
  };

  const handleCommitAdsTxt = async () => {
    setSyncingAdsTxt(true);
    setFeedback(null);
    try {
      await storage.syncAdsTxtToGitHub(adsTxtContent);
      setFeedback({
        type: 'ok',
        text: en
          ? 'public/ads.txt committed to your GitHub repository.'
          : 'File public/ads.txt berhasil di-commit ke repository GitHub.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : en
            ? 'Failed to commit ads.txt to GitHub.'
            : 'Gagal mengirim ads.txt ke GitHub.',
      });
    } finally {
      setSyncingAdsTxt(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Live AdSense Readiness Audit — Emerald Surface */}
      <section className="rounded-xl border border-emerald-200/90 dark:border-emerald-800/60 bg-emerald-50/80 dark:bg-emerald-950/25 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 mb-4 border-b border-emerald-200/70 dark:border-emerald-800/40">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 ml-accent-text" />
              <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
                {en
                  ? 'Google AdSense Approval Readiness Audit'
                  : 'Audit Prasyarat Persetujuan Google AdSense'}
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {en
                ? 'Live check of site structure, mandatory legal pages, and published article depth.'
                : 'Pemeriksaan langsung dari struktur situs, halaman wajib, dan jumlah artikel publik saat ini.'}
            </p>
          </div>
          <span className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 tabular-nums">
            {passedCount} / {auditItems.length} {en ? 'Checks Passed' : 'Syarat Terpenuhi'}
          </span>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {auditItems.map((item) => (
            <div key={item.id} className="py-3.5 flex items-start gap-3">
              {item.status === 'pass' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : item.status === 'warn' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <CircleAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {item.label}
                  </p>
                  <span
                    className={`text-[11px] font-semibold ${
                      item.status === 'pass'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : item.status === 'warn'
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-red-700 dark:text-red-400'
                    }`}
                  >
                    {item.status === 'pass'
                      ? en
                        ? 'Ready'
                        : 'Siap'
                      : item.status === 'warn'
                      ? en
                        ? 'Needs Attention'
                        : 'Perlu Perhatian'
                      : en
                      ? 'Required'
                      : 'Wajib Dilengkapi'}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {item.detail}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Quick Links to Generated Trust Pages */}
        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mr-1">
            {en ? 'Preview Mandatory Pages:' : 'Pratinjau Halaman Wajib:'}
          </span>
          {(
            [
              { id: 'about' as const, label: en ? 'About Us' : 'Tentang Kami' },
              { id: 'privacy' as const, label: en ? 'Privacy Policy' : 'Kebijakan Privasi' },
              { id: 'terms' as const, label: en ? 'Terms & Conditions' : 'Syarat & Ketentuan' },
              { id: 'disclaimer' as const, label: 'Disclaimer' },
              { id: 'contact' as const, label: en ? 'Contact' : 'Kontak' },
            ]
          ).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpenLegalPage(p.id)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <span>{p.label}</span>
              <ExternalLink className="w-3 h-3 text-slate-400" />
            </button>
          ))}
        </div>
      </section>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`px-4 py-3 rounded-xl border text-xs font-medium ${
            feedback.type === 'err'
              ? 'border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 text-red-800 dark:text-red-300'
              : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Manual + Auto-Populated AdSense & Legal Form — Sky Blue Surface */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-sky-200/90 dark:border-sky-800/60 bg-sky-50/80 dark:bg-sky-950/25 p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-display font-bold text-slate-900 dark:text-white">
              {en
                ? 'AdSense Application & Legal Publisher Identity'
                : 'Data Pengajuan AdSense & Identitas Legal'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {en
                ? 'Default fields are pre-populated; update your active email address and Publisher ID before submitting for review.'
                : 'Seluruh isian dasar sudah otomatis terisi; sesuaikan email aktif dan Publisher ID Anda sebelum mengajukan review.'}
            </p>
          </div>

          <button
            type="button"
            onClick={handleAutofillDefaults}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{en ? 'Refill Smart Defaults' : 'Isi Ulang Default Otomatis'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">
              {en
                ? 'Google AdSense Publisher ID (Optional before signup)'
                : 'Google AdSense Publisher ID (Opsional sebelum daftar)'}
            </label>
            <input
              type="text"
              value={form.publisherId}
              onChange={(e) => setForm((p) => ({ ...p, publisherId: e.target.value }))}
              placeholder="ca-pub-1234567890123456"
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              {en
                ? 'Official Contact Email (Shown on Contact & Privacy)'
                : 'Email Kontak Resmi Pemilik (Tampil di Kontak & Privasi)'}
            </label>
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm((p) => ({ ...p, contactEmail: e.target.value }))}
              placeholder={en ? 'hello@yourdomain.com' : 'halo@domainanda.com'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              {en
                ? 'Official Phone / WhatsApp Number (Defaults from Footer WA)'
                : 'Nomor Telepon / WhatsApp Resmi (Default dari Footer WA)'}
            </label>
            <input
              type="tel"
              value={form.contactPhone}
              onChange={(e) => setForm((p) => ({ ...p, contactPhone: e.target.value }))}
              placeholder={config.site.footerWhatsapp || '+628986886061'}
              className="w-full px-3 py-2 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {en
                ? `Automatically inherits footer WhatsApp (${config.site.footerWhatsapp || '+628986886061'}) if left blank.`
                : `Otomatis mewarisi nomor WhatsApp footer (${config.site.footerWhatsapp || '+628986886061'}) bila dikosongkan.`}
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              {en ? 'Publisher / Legal Entity Name' : 'Nama Pengelola / Entitas Legal'}
            </label>
            <input
              type="text"
              value={form.legalEntityName}
              onChange={(e) => setForm((p) => ({ ...p, legalEntityName: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {en ? 'Location / Country' : 'Lokasi / Negara'}
              </label>
              <input
                type="text"
                value={form.location}
                onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {en ? 'Legal Last-Updated Date' : 'Tanggal Pembaruan Legal'}
              </label>
              <input
                type="date"
                value={form.lastUpdated}
                onChange={(e) => setForm((p) => ({ ...p, lastUpdated: e.target.value }))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">
            {en ? '"About Us" Page Description' : 'Deskripsi Halaman "Tentang Kami"'}
          </label>
          <textarea
            rows={3}
            value={form.aboutBio}
            onChange={(e) => setForm((p) => ({ ...p, aboutBio: e.target.value }))}
            className="w-full p-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">
            {en ? '"Contact Us" Intro Message' : 'Pesan Pengantar Halaman "Kontak"'}
          </label>
          <input
            type="text"
            value={form.contactNote}
            onChange={(e) => setForm((p) => ({ ...p, contactNote: e.target.value }))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">
            {en
              ? 'Additional Privacy Policy Clauses (Optional)'
              : 'Ketentuan Tambahan Kebijakan Privasi (Opsional)'}
          </label>
          <textarea
            rows={2}
            value={form.customPrivacyExtra}
            onChange={(e) => setForm((p) => ({ ...p, customPrivacyExtra: e.target.value }))}
            placeholder={
              en
                ? 'e.g., affiliate disclosures or third-party analytics tools if applicable...'
                : 'Misal: keterangan afiliasi atau layanan analitik tambahan jika ada...'
            }
            className="w-full p-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableVerificationScript}
              onChange={(e) =>
                setForm((p) => ({ ...p, enableVerificationScript: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              {en ? (
                <>
                  <strong>Enable Google AdSense verification script (Auto Ads)</strong> and{' '}
                  <code className="font-mono">google-adsense-account</code> meta tag on indexable public pages (requires valid Publisher ID; automatically disabled in Editor Room &amp; Drafts).
                </>
              ) : (
                <>
                  <strong>Aktifkan injeksi skrip verifikasi Google AdSense (Auto Ads)</strong> dan meta{' '}
                  <code className="font-mono">google-adsense-account</code> di halaman publik (memerlukan Publisher ID valid; otomatis nonaktif di Editor Room &amp; Draft).
                </>
              )}
            </span>
          </label>

          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={form.enableCookieNotice}
              onChange={(e) => setForm((p) => ({ ...p, enableCookieNotice: e.target.checked }))}
              className="mt-0.5 rounded border-slate-300"
            />
            <span>
              {en ? (
                <>
                  <strong>Show privacy cookie consent banner</strong> to new visitors (recommended for GDPR &amp; AdSense personalized ad compliance).
                </>
              ) : (
                <>
                  <strong>Tampilkan banner pemberitahuan cookie privasi</strong> untuk pengunjung baru (disarankan untuk kepatuhan GDPR &amp; iklan personalisasi AdSense).
                </>
              )}
            </span>
          </label>
        </div>

        {/* Strategic Manual AdSense Slots inside Article Body (Default OFF) */}
        <div className="pt-5 border-t border-sky-200/80 dark:border-sky-800/50 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 ml-accent-text" />
                <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Manual In-Article AdSense Slots (Strategic Placements)'
                    : 'Slot Iklan AdSense Manual Strategis di Body Artikel'}
                </h4>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {en
                  ? 'All slots default to OFF and automatically stay disabled until your global Publisher ID is valid and your site is approved by an AdSense reviewer.'
                  : 'Semua slot default-nya OFF dan otomatis tetap nonaktif bila Publisher ID global belum valid atau situs belum disetujui reviewer AdSense.'}
              </p>
            </div>

            {(() => {
              const activeCount = (['topArticle', 'midArticle', 'bottomArticle'] as const).filter(
                (k) => manualAds[k].enabled && Boolean(manualAds[k].slotId || manualAds[k].customHtml?.trim())
              ).length;
              const lockedByPub = !parsedPub;
              const lockedByApproval = parsedPub && !manualAds.approvedByAdsense;
              const masterOff = parsedPub && manualAds.approvedByAdsense && !manualAds.enabled;

              return (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${
                    lockedByPub || lockedByApproval
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                      : masterOff || activeCount === 0
                      ? 'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {lockedByPub
                    ? en
                      ? 'Locked: Invalid Global Publisher ID (OFF)'
                      : 'Terkunci: Publisher ID Belum Valid (OFF)'
                    : lockedByApproval
                    ? en
                      ? 'Locked: Awaiting AdSense Approval (OFF)'
                      : 'Terkunci: Belum Disetujui AdSense (OFF)'
                    : masterOff
                    ? en
                      ? 'Master Switch: OFF'
                      : 'Saklar Utama: OFF'
                    : en
                    ? `Active: ${activeCount}/3 slots`
                    : `Aktif: ${activeCount}/3 slot`}
                </span>
              );
            })()}
          </div>

          <div className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/85 dark:bg-slate-950/70 p-4 space-y-3">
            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={manualAds.approvedByAdsense}
                onChange={(e) =>
                  updateManualAds((prev) => ({
                    ...prev,
                    approvedByAdsense: e.target.checked,
                  }))
                }
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                {en ? (
                  <>
                    <strong>Confirm site &amp; account approved by Google AdSense reviewer</strong>{' '}
                    (keep unchecked during AdSense review so manual ad slots remain OFF and do not trigger blank boxes).
                  </>
                ) : (
                  <>
                    <strong>Konfirmasi situs &amp; akun sudah disetujui reviewer Google AdSense</strong>{' '}
                    (biarkan tidak dicentang selama masa peninjauan AdSense agar slot manual tetap OFF dan tidak menampilkan kotak kosong).
                  </>
                )}
              </span>
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={manualAds.enabled}
                onChange={(e) =>
                  updateManualAds((prev) => ({
                    ...prev,
                    enabled: e.target.checked,
                  }))
                }
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                {en ? (
                  <>
                    <strong>Enable manual article ad slots</strong> on published notes (never shown on Drafts, Legal pages, or Editor Room).
                  </>
                ) : (
                  <>
                    <strong>Aktifkan slot iklan manual artikel</strong> pada catatan Published (tidak pernah tampil di Draft, halaman Legal, atau Editor Room).
                  </>
                )}
              </span>
            </label>

            <p className="text-[11px] text-slate-600 dark:text-slate-400 pt-2 border-t border-slate-200/70 dark:border-slate-800 leading-relaxed">
              {en ? (
                <>
                  <strong>TOC &amp; Ad Viewability Sync:</strong> Current Table of Contents layout is{' '}
                  <code className="font-mono font-semibold">{config.site.articleTocLayout || 'sidebar-right'}</code>{' '}
                  (configurable in Menu <strong>1. Article Layout</strong>). Sticky sidebar &amp; horizontal multi-column modes ensure{' '}
                  <code className="font-mono">topArticle</code> always touches Paragraph 1 directly for peak viewability.
                </>
              ) : (
                <>
                  <strong>Sinkronisasi TOC &amp; Visibilitas Iklan:</strong> Mode Daftar Isi saat ini{' '}
                  <code className="font-mono font-semibold">{config.site.articleTocLayout || 'sidebar-right'}</code>{' '}
                  (dapat diubah di Menu <strong>1. Layout Artikel</strong>). Mode sidebar sticky &amp; horizontal memastikan slot{' '}
                  <code className="font-mono">topArticle</code> langsung menyentuh Paragraf 1 tanpa tertumpuk kotak TOC.
                </>
              )}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {(
              [
                {
                  key: 'topArticle' as const,
                  title: en ? '1. Top of Article (Below Header)' : '1. Awal Artikel (Di Bawah Header)',
                  idealHint: en
                    ? 'Recommended format: Display Responsive (high above-the-fold visibility without shifting title).'
                    : 'Format ideal: Display Responsive (visibilitas tinggi di atas lipatan tanpa menggeser judul).',
                },
                {
                  key: 'midArticle' as const,
                  title: en ? '2. Mid-Article (Between Body Paragraphs)' : '2. Tengah Artikel (Di Antara Paragraf Isi)',
                  idealHint: en
                    ? 'Recommended format: In-Article Native / Fluid (auto-skipped on short posts < 4 blocks or < 120 words; never splits headings).'
                    : 'Format ideal: In-Article Native / Fluid (otomatis dilewati pada artikel pendek < 4 blok / < 120 kata; tidak memotong heading).',
                },
                {
                  key: 'bottomArticle' as const,
                  title: en ? '3. Bottom of Article (Before Share Bar)' : '3. Akhir Artikel (Sebelum Share Bar)',
                  idealHint: en
                    ? 'Recommended format: Display Responsive or Multiplex (captures high intent after reading).'
                    : 'Format ideal: Display Responsive atau Multiplex (menangkap perhatian pembaca setelah selesai membaca).',
                },
              ] as const
            ).map((meta) => {
              const slot = manualAds[meta.key];
              const autoSnippet = buildAdSenseSlotSnippet(form.publisherId, slot);

              return (
                <div
                  key={meta.key}
                  className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-950/75 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h5 className="text-xs font-bold text-slate-900 dark:text-white">
                        {meta.title}
                      </h5>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        {meta.idealHint}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer text-slate-800 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={slot.enabled}
                        onChange={(e) =>
                          updateManualSlot(meta.key, { enabled: e.target.checked })
                        }
                        className="rounded border-slate-300"
                      />
                      <span>{slot.enabled ? (en ? 'Slot ON' : 'Slot ON') : (en ? 'Slot OFF' : 'Slot OFF')}</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                        {en
                          ? 'AdSense Slot ID (or paste full <ins> snippet)'
                          : 'Slot ID AdSense (atau tempel kode <ins> lengkap)'}
                      </label>
                      <input
                        type="text"
                        value={slot.slotId}
                        onChange={(e) => handleSlotIdOrSnippetChange(meta.key, e.target.value)}
                        placeholder="1234567890"
                        className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                        {en ? 'AdSense Unit Format' : 'Format Unit AdSense'}
                      </label>
                      <select
                        value={slot.format}
                        onChange={(e) =>
                          updateManualSlot(meta.key, {
                            format: e.target.value as AdSenseSlotFormat,
                          })
                        }
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="display-responsive">
                          {en
                            ? 'Display Responsive (auto / full-width)'
                            : 'Display Responsive (auto / full-width)'}
                        </option>
                        <option value="in-article">
                          {en
                            ? 'In-Article Native (fluid / in-article)'
                            : 'In-Article Native (fluid / in-article)'}
                        </option>
                        <option value="multiplex">
                          {en
                            ? 'Multiplex Grid (autorelaxed)'
                            : 'Multiplex Grid (autorelaxed)'}
                        </option>
                      </select>
                    </div>
                  </div>

                  <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-2.5">
                    <summary className="cursor-pointer select-none flex items-center justify-between gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <Code2 className="w-3.5 h-3.5 ml-accent-text" />
                        {en
                          ? 'Auto-filled AdSense JS/HTML Snippet & Custom Override'
                          : 'Preview Kode JS/HTML AdSense Otomatis & Override Kustom'}
                      </span>
                    </summary>
                    <div className="mt-2.5 space-y-2.5">
                      <div className="relative">
                        <pre className="p-2.5 text-[11px] font-mono rounded-md bg-slate-900 text-slate-100 overflow-x-auto leading-relaxed">
                          {autoSnippet}
                        </pre>
                        <button
                          type="button"
                          onClick={() => handleCopySlotSnippet(meta.key, autoSnippet)}
                          className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          {copiedSlotKey === meta.key ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>
                            {copiedSlotKey === meta.key
                              ? en
                                ? 'Copied'
                                : 'Tersalin'
                              : en
                              ? 'Copy Auto-Filled Code'
                              : 'Salin Kode Otomatis'}
                          </span>
                        </button>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-400">
                          {en
                            ? 'Optional Custom Unit HTML/JS Override (leave blank to use auto-filled unit above)'
                            : 'Override HTML/JS Khusus Unit Ini (opsional; kosongkan untuk memakai kode otomatis di atas)'}
                        </label>
                        <textarea
                          rows={3}
                          value={slot.customHtml || ''}
                          onChange={(e) =>
                            updateManualSlot(meta.key, {
                              customHtml: e.target.value.slice(0, 4000),
                            })
                          }
                          placeholder="<ins class=&quot;adsbygoogle&quot; ...></ins><script>(adsbygoogle = window.adsbygoogle || []).push({});</script>"
                          className="w-full p-2.5 text-[11px] font-mono rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="px-4 py-2.5 text-xs font-semibold rounded-lg ml-cta-btn min-h-[40px]"
          >
            {en ? 'Save AdSense Settings' : 'Simpan Pengaturan AdSense'}
          </button>
        </div>
      </form>

      {/* ads.txt Generator — Slate Neutral Surface */}
      <section className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-900/85 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-300/80 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-display font-bold text-slate-900 dark:text-white">
              {en ? 'ads.txt File Generator' : 'Generator File'}{' '}
              {!en && <code className="font-mono">ads.txt</code>}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {en ? (
                <>
                  Must be served at root domain (<code className="font-mono">https://yourdomain.com/ads.txt</code>).
                </>
              ) : (
                <>
                  Wajib ditempatkan di root domain (<code className="font-mono">https://domainanda.com/ads.txt</code>).
                </>
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyAdsTxt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedAdsTxt ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAdsTxt ? (en ? 'Copied' : 'Tersalin') : en ? 'Copy' : 'Salin'}</span>
            </button>
            <button
              type="button"
              onClick={() => downloadAdsTxt(adsTxtContent)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg ml-cta-btn"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{en ? 'Download ads.txt' : 'Unduh ads.txt'}</span>
            </button>
            {config.storageMode === 'github' && session.githubToken && (
              <button
                type="button"
                disabled={syncingAdsTxt}
                onClick={handleCommitAdsTxt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Globe className="w-3.5 h-3.5 ml-accent-text" />
                <span>
                  {syncingAdsTxt
                    ? en
                      ? 'Uploading...'
                      : 'Mengunggah...'
                    : en
                    ? 'Commit to GitHub'
                    : 'Commit ke GitHub'}
                </span>
              </button>
            )}
          </div>
        </div>
        <pre className="p-4 text-xs font-mono text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-[#0B1120] overflow-x-auto">
          {adsTxtContent}
        </pre>
      </section>
    </div>
  );
}
