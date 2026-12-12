import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CircleAlert,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCheck2,
  Globe,
  Image as ImageIcon,
  Layers,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  HERO_PROMO_SLOT_COUNT,
  MAX_HERO_PROMO_HTML_CHARS,
  auditAdSenseReadiness,
  buildAdSenseSlotSnippet,
  generateAdsTxt,
  getActiveHeroPromoSlots,
  normalizeAdSlotId,
  normalizeHeroArticleAdConfig,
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
  HeroArticleAdConfig,
  HeroArticleAdMode,
  HeroArticleAdRotationOrder,
  HeroPromoSlot,
  Note,
} from '../types/note';
import { HeroCustomPromoEmbed } from './HeroArticleAdBox';
import type { LegalPageId } from './LegalPagesView';

type ManualSlotKey = 'topArticle' | 'midArticle' | 'bottomArticle';

interface AdSenseComplianceTabProps {
  config: DevLogConfig;
  notes: Note[];
  session: AdminSession;
  storage: StorageAdapter;
  onChangeDraft?: (nextAdsense: AdSenseConfig) => void;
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
  onChangeDraft,
  onSaveAdsenseConfig,
  onOpenLegalPage,
}: AdSenseComplianceTabProps) {
  const [form, setForm] = useState<AdSenseConfig>(() => ({
    ...config.adsense,
    manualAds: normalizeManualAdsConfig(config.adsense.manualAds),
    heroArticleAd: normalizeHeroArticleAdConfig(config.adsense.heroArticleAd),
  }));
  const [copiedAdsTxt, setCopiedAdsTxt] = useState(false);
  const [copiedSlotKey, setCopiedSlotKey] = useState<ManualSlotKey | null>(null);
  const [copiedHeroSnippet, setCopiedHeroSnippet] = useState(false);
  const [activeHeroSlotIdx, setActiveHeroSlotIdx] = useState(0);
  const [showHeroPromoPreview, setShowHeroPromoPreview] = useState(false);
  const [syncingAdsTxt, setSyncingAdsTxt] = useState(false);
  const [d1WorkerMissingHeroAd, setD1WorkerMissingHeroAd] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const onChangeDraftRef = useRef(onChangeDraft);
  onChangeDraftRef.current = onChangeDraft;

  const en = isEnglishLang(config.site.language);

  useEffect(() => {
    setForm({
      ...config.adsense,
      manualAds: normalizeManualAdsConfig(config.adsense.manualAds),
      heroArticleAd: normalizeHeroArticleAdConfig(config.adsense.heroArticleAd),
    });
  }, [config.adsense]);

  useEffect(() => {
    if (config.storageMode !== 'd1' || !config.d1.workerUrl.trim()) {
      setD1WorkerMissingHeroAd(false);
      return;
    }
    let cancelled = false;
    storage.loadRemoteConfig().then((remote) => {
      if (cancelled || !remote?.config?.adsense) return;
      const hasField = Object.prototype.hasOwnProperty.call(
        remote.config.adsense,
        'heroArticleAd'
      );
      setD1WorkerMissingHeroAd(!hasField);
    });
    return () => {
      cancelled = true;
    };
  }, [config.storageMode, config.d1.workerUrl, config.adsense, storage]);

  const updateForm = useCallback((updater: (prev: AdSenseConfig) => AdSenseConfig) => {
    setForm((prev) => {
      const next = updater(prev);
      queueMicrotask(() => onChangeDraftRef.current?.(next));
      return next;
    });
  }, []);

  const manualAds: AdSenseManualSlotsConfig = useMemo(
    () => normalizeManualAdsConfig(form.manualAds),
    [form.manualAds]
  );

  const heroArticleAd: HeroArticleAdConfig = useMemo(
    () => normalizeHeroArticleAdConfig(form.heroArticleAd),
    [form.heroArticleAd]
  );

  const previewConfig: DevLogConfig = useMemo(
    () => ({ ...config, adsense: { ...form, manualAds, heroArticleAd } }),
    [config, form, manualAds, heroArticleAd]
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
    updateForm((prev) => ({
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
        updateForm((prev) => ({ ...prev, publisherId: parsed.publisherId || prev.publisherId }));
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

  const updateHeroArticleAd = (patch: Partial<HeroArticleAdConfig>) => {
    updateForm((prev) => ({
      ...prev,
      heroArticleAd: normalizeHeroArticleAdConfig({
        ...normalizeHeroArticleAdConfig(prev.heroArticleAd),
        ...patch,
      }),
    }));
  };

  const updateHeroPromoSlot = (slotIndex: number, patch: Partial<HeroPromoSlot>) => {
    updateForm((prev) => {
      const current = normalizeHeroArticleAdConfig(prev.heroArticleAd);
      const nextSlots = (current.customSlots || []).map((slot, idx) =>
        idx === slotIndex ? { ...slot, ...patch } : slot
      );
      return {
        ...prev,
        heroArticleAd: normalizeHeroArticleAdConfig({
          ...current,
          customSlots: nextSlots,
        }),
      };
    });
  };

  const handleHeroSlotIdOrSnippetChange = (rawValue: string) => {
    const trimmed = rawValue.trim();
    if (trimmed.includes('<ins') || trimmed.includes('data-ad-slot') || trimmed.includes('pub-')) {
      const parsed = parseAdSenseUnitSnippet(trimmed);
      if (parsed.publisherId && !normalizePublisherId(form.publisherId)) {
        updateForm((prev) => ({ ...prev, publisherId: parsed.publisherId || prev.publisherId }));
      }
      if (parsed.slotId) {
        updateHeroArticleAd({
          slotId: parsed.slotId,
          ...(parsed.format ? { format: parsed.format } : {}),
        });
        setFeedback({
          type: 'ok',
          text: en
            ? `Smart Paste extracted Hero AdSense Slot ID (${parsed.slotId})${parsed.format ? ` and detected "${parsed.format}" format` : ''}.`
            : `Smart Paste berhasil mengekstrak Slot ID Hero AdSense (${parsed.slotId})${parsed.format ? ` serta format "${parsed.format}"` : ''}.`,
        });
        return;
      }
    }
    const digitsOnly = rawValue.replace(/\D/g, '').slice(0, 20);
    updateHeroArticleAd({ slotId: digitsOnly });
  };

  const handleCopyHeroSnippet = async (snippet: string) => {
    await navigator.clipboard.writeText(snippet);
    setCopiedHeroSnippet(true);
    setTimeout(() => setCopiedHeroSnippet(false), 2000);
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

    const normalizedHeroAd = normalizeHeroArticleAdConfig(form.heroArticleAd);
    const rawHeroSlot = (form.heroArticleAd?.slotId || '').trim();
    if (rawHeroSlot && !normalizeAdSlotId(rawHeroSlot)) {
      setFeedback({
        type: 'err',
        text: en
          ? 'Invalid Hero Slot ID. Use 6–20 numeric digits from your AdSense ad unit.'
          : 'Format Slot ID Hero AdSense tidak valid. Gunakan 6–20 digit angka dari unit iklan AdSense Anda.',
      });
      return;
    }
    if (normalizedHeroAd.enabled && normalizedHeroAd.mode === 'off') {
      setFeedback({
        type: 'err',
        text: en
          ? 'Select a Hero Ad/Promo display mode (AdSense, Custom Admin Promo, or Rotated Both), or turn the Hero replacement toggle OFF.'
          : 'Pilih mode tampilan Kotak Iklan Hero (AdSense, Promo Kustom Admin, atau Rotasi Keduanya), atau matikan toggle pengganti Hero Cover.',
      });
      return;
    }
    const activeCustomSlots = getActiveHeroPromoSlots(normalizedHeroAd);
    if (
      normalizedHeroAd.enabled &&
      normalizedHeroAd.mode === 'custom' &&
      activeCustomSlots.length === 0
    ) {
      setFeedback({
        type: 'err',
        text: en
          ? 'Hero Custom Promo mode is active, so enable at least 1 of the 10 promo slots and fill in its HTML/CSS/JS/image code.'
          : 'Mode Promo Kustom Admin aktif, silakan aktifkan minimal 1 dari 10 slot promo dan isi kode HTML/CSS/JS/gambar klikable-nya.',
      });
      return;
    }
    if (
      normalizedHeroAd.enabled &&
      normalizedHeroAd.mode === 'rotated-both' &&
      activeCustomSlots.length === 0 &&
      !normalizedHeroAd.slotId
    ) {
      setFeedback({
        type: 'err',
        text: en
          ? 'Rotated Both mode requires at least 1 enabled promo slot or an AdSense Slot ID.'
          : 'Mode Rotasi Keduanya memerlukan minimal 1 slot promo aktif atau Slot ID AdSense.',
      });
      return;
    }

    const trimmedHeroAd: HeroArticleAdConfig = {
      ...normalizedHeroAd,
      customLabel: normalizedHeroAd.customLabel?.trim() || '',
      customSlots: (normalizedHeroAd.customSlots || []).map((s) => ({
        ...s,
        name: s.name.trim(),
        label: s.label.trim(),
      })),
    };

    onSaveAdsenseConfig({
      ...form,
      publisherId: parsedPub ? parsedPub.caPub : form.publisherId.trim(),
      manualAds: normalizedManual,
      heroArticleAd: trimmedHeroAd,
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
    updateForm((prev) => ({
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
              onChange={(e) => updateForm((p) => ({ ...p, publisherId: e.target.value }))}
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
              onChange={(e) => updateForm((p) => ({ ...p, contactEmail: e.target.value }))}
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
              onChange={(e) => updateForm((p) => ({ ...p, contactPhone: e.target.value }))}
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
              onChange={(e) => updateForm((p) => ({ ...p, legalEntityName: e.target.value }))}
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
                onChange={(e) => updateForm((p) => ({ ...p, location: e.target.value }))}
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
                onChange={(e) => updateForm((p) => ({ ...p, lastUpdated: e.target.value }))}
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
            onChange={(e) => updateForm((p) => ({ ...p, aboutBio: e.target.value }))}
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
            onChange={(e) => updateForm((p) => ({ ...p, contactNote: e.target.value }))}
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
            onChange={(e) => updateForm((p) => ({ ...p, customPrivacyExtra: e.target.value }))}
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
                updateForm((p) => ({ ...p, enableVerificationScript: e.target.checked }))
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
              onChange={(e) => updateForm((p) => ({ ...p, enableCookieNotice: e.target.checked }))}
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

        {/* Hero Auto-Cover Replacement Slot (AdSense / Custom Admin Promo / Rotated Both) */}
        <div className="pt-5 border-t border-sky-200/80 dark:border-sky-800/50 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 ml-accent-text" />
                <h4 className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  {en
                    ? 'Hero Cover Ad / Promo Box (Replaces Auto-Generated Title Cover Only)'
                    : 'Kotak Iklan / Promo Pengganti Hero Cover Otomatis'}
                </h4>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                {en
                  ? 'Swaps the auto-generated square typographic Hero cover above the H1 with AdSense, an Admin Custom Promo (clickable img/HTML/CSS/JS), or both rotated per view. Real featured photos, feed thumbnails, and og:image stay untouched.'
                  : 'Mengganti gambar Hero Cover otomatis (yang hanya berisi gaya teks judul di atas H1) menjadi kotak iklan AdSense, Promo Kustom Admin (img klikable / HTML / CSS / JS), atau rotasi bergantian keduanya. Foto featured image asli, thumbnail beranda, dan og:image tetap utuh.'}
              </p>
            </div>

            {(() => {
              const activeSlots = getActiveHeroPromoSlots(heroArticleAd);
              const hasCustom = activeSlots.length > 0;
              const hasAdsenseReady =
                Boolean(parsedPub) &&
                manualAds.approvedByAdsense &&
                Boolean(normalizeAdSlotId(heroArticleAd.slotId));

              let badgeTone =
                'border-slate-300 dark:border-slate-700 bg-white/80 dark:bg-slate-900 text-slate-600 dark:text-slate-300';
              let badgeLabel = en ? 'OFF' : 'Nonaktif';

              if (heroArticleAd.enabled && heroArticleAd.mode !== 'off') {
                if (heroArticleAd.mode === 'custom') {
                  if (hasCustom) {
                    badgeTone =
                      'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
                    badgeLabel = en
                      ? `${activeSlots.length}/${HERO_PROMO_SLOT_COUNT} Promo Slots Active`
                      : `${activeSlots.length}/${HERO_PROMO_SLOT_COUNT} Slot Promo Aktif`;
                  } else {
                    badgeTone =
                      'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300';
                    badgeLabel = en ? 'Enable >= 1 Promo Slot' : 'Aktifkan >= 1 Slot Promo';
                  }
                } else if (heroArticleAd.mode === 'adsense') {
                  if (hasAdsenseReady) {
                    badgeTone =
                      'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
                    badgeLabel = en ? 'AdSense Active' : 'AdSense Aktif';
                  } else {
                    badgeTone =
                      'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300';
                    badgeLabel = !parsedPub
                      ? en
                        ? 'Waiting Publisher ID'
                        : 'Menunggu Publisher ID'
                      : !manualAds.approvedByAdsense
                      ? en
                        ? 'Waiting AdSense Approval'
                        : 'Menunggu Approval AdSense'
                      : en
                      ? 'Needs Slot ID'
                      : 'Isi Slot ID';
                  }
                } else if (heroArticleAd.mode === 'rotated-both') {
                  if (hasAdsenseReady && hasCustom) {
                    badgeTone =
                      'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300';
                    badgeLabel = en
                      ? `Rotating ${activeSlots.length} Promo + 1 AdSense`
                      : `Rotasi ${activeSlots.length} Promo + 1 AdSense`;
                  } else if (hasCustom) {
                    badgeTone =
                      'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300';
                    badgeLabel = en
                      ? `${activeSlots.length} Promo Live (AdSense Pending)`
                      : `${activeSlots.length} Promo Aktif (AdSense Menunggu)`;
                  } else if (hasAdsenseReady) {
                    badgeTone =
                      'border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300';
                    badgeLabel = en
                      ? 'AdSense Live (Add Promo Slots to Rotate)'
                      : 'AdSense Aktif (Isi Slot Promo untuk Rotasi)';
                  } else {
                    badgeTone =
                      'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300';
                    badgeLabel = en ? 'Needs Promo or AdSense' : 'Lengkapi Promo / AdSense';
                  }
                }
              }

              return (
                <span
                  className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg border ${badgeTone}`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{badgeLabel}</span>
                </span>
              );
            })()}
          </div>

          {d1WorkerMissingHeroAd && heroArticleAd.enabled && heroArticleAd.mode !== 'off' && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700/80 bg-amber-50/90 dark:bg-amber-950/35 px-3.5 py-3 text-xs text-amber-950 dark:text-amber-100 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-bold">
                  {en
                    ? 'Cloudflare D1 Worker needs redeploy to serve Hero Promo Slots publicly'
                    : 'Cloudflare Worker D1 perlu di-deploy ulang agar Promo Hero tampil ke publik'}
                </p>
                <p>
                  {en ? (
                    <>
                      Your live Worker (<code className="font-mono">{config.d1.workerUrl}</code>) does not store{' '}
                      <code className="font-mono">heroArticleAd</code> yet because it is still running an older{' '}
                      <code className="font-mono">worker.js</code>. Deploy the updated{' '}
                      <code className="font-mono">worker.js</code> from this workspace to Cloudflare Workers, then click{' '}
                      <strong>Save AdSense Settings</strong> below.
                    </>
                  ) : (
                    <>
                      Worker D1 aktif Anda (<code className="font-mono">{config.d1.workerUrl}</code>) saat ini masih
                      menjalankan <code className="font-mono">worker.js</code> versi lama sehingga belum menyimpan{' '}
                      <code className="font-mono">heroArticleAd</code>. Deploy ulang file{' '}
                      <code className="font-mono">worker.js</code> terbaru di proyek ini ke Cloudflare Workers, lalu klik{' '}
                      <strong>Simpan Pengaturan AdSense</strong> di bawah agar tampil di situs produksi.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-950/75 p-4 space-y-4">
            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={heroArticleAd.enabled}
                onChange={(e) => {
                  const nextChecked = e.target.checked;
                  updateHeroArticleAd({
                    enabled: nextChecked,
                    mode:
                      nextChecked && heroArticleAd.mode === 'off'
                        ? 'custom'
                        : heroArticleAd.mode,
                  });
                }}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                {en ? (
                  <>
                    <strong>Replace auto-generated Hero Cover on published articles</strong> with up to 10 rotating custom promo banners/cards + 1 AdSense slot (automatically skips Drafts and articles with real photos).
                  </>
                ) : (
                  <>
                    <strong>Ganti Hero Cover hasil auto-generate di halaman artikel Published</strong> dengan rotasi hingga 10 slot banner/kartu promo kustom + 1 slot AdSense (otomatis dilewati pada Draft maupun artikel dengan foto featured image asli).
                  </>
                )}
              </span>
            </label>

            {/* Mode & Rotation Order Selector */}
            <div className="space-y-3">
              <div>
                <span className="block text-[11px] font-semibold mb-1.5 text-slate-700 dark:text-slate-300">
                  {en ? 'Hero Slot Display Mode' : 'Mode Tampilan Kotak Pengganti Hero Cover'}
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {(
                    [
                      {
                        id: 'off' as HeroArticleAdMode,
                        title: en ? 'Off (Show Hero Cover)' : 'Nonaktif (Tampil Cover Hero)',
                        desc: en
                          ? 'Keep showing the generated typographic Hero poster.'
                          : 'Tetap tampilkan poster gambar Hero seperti biasa.',
                      },
                      {
                        id: 'adsense' as HeroArticleAdMode,
                        title: 'AdSense Only',
                        desc: en
                          ? '1 Google AdSense unit (active after Publisher ID & approval).'
                          : '1 unit AdSense saja (aktif setelah Publisher ID & disetujui).',
                      },
                      {
                        id: 'custom' as HeroArticleAdMode,
                        title: en ? '10 Custom Promo Slots' : '10 Slot Promo Admin',
                        desc: en
                          ? 'Rotate up to 10 clickable banners / HTML+CSS+JS cards (active now).'
                          : 'Rotasi hingga 10 banner klikable / kartu HTML+CSS+JS (aktif langsung).',
                      },
                      {
                        id: 'rotated-both' as HeroArticleAdMode,
                        title: en ? 'Rotated (10 Promo + 1 AdSense)' : 'Rotasi (10 Promo + 1 AdSense)',
                        desc: en
                          ? 'Rotates all active custom slots plus AdSense across visits.'
                          : 'Merotasi semua slot promo aktif bersama 1 slot AdSense.',
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = heroArticleAd.mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateHeroArticleAd({
                            mode: opt.id,
                            enabled: opt.id === 'off' ? false : true,
                          })
                        }
                        aria-pressed={selected}
                        className={`text-left p-2.5 rounded-lg border transition-colors ${
                          selected
                            ? 'border-blue-600 bg-blue-50/90 dark:border-blue-500 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {opt.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                          {opt.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {(heroArticleAd.mode === 'custom' || heroArticleAd.mode === 'rotated-both') && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      {en ? 'Rotation Order:' : 'Urutan Rotasi:'}
                    </span>
                    <div className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900">
                      {(
                        [
                          {
                            id: 'sequential' as HeroArticleAdRotationOrder,
                            label: en ? 'Sequential (1 → 10 → AdSense)' : 'Berurutan (1 → 10 → AdSense)',
                          },
                          {
                            id: 'random' as HeroArticleAdRotationOrder,
                            label: en ? 'Random per Visit' : 'Acak per Kunjungan',
                          },
                        ] as const
                      ).map((orderOpt) => {
                        const isOrderActive =
                          (heroArticleAd.rotationOrder || 'sequential') === orderOpt.id;
                        return (
                          <button
                            key={orderOpt.id}
                            type="button"
                            onClick={() => updateHeroArticleAd({ rotationOrder: orderOpt.id })}
                            aria-pressed={isOrderActive}
                            className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                              isOrderActive
                                ? 'bg-slate-900 text-white dark:bg-blue-600'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                            }`}
                          >
                            {orderOpt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(() => {
                    const activePromoNums = getActiveHeroPromoSlots(heroArticleAd).map(
                      (s) => `#${s.id}`
                    );
                    const hasAdInQueue =
                      heroArticleAd.mode === 'rotated-both' &&
                      Boolean(parsedPub) &&
                      manualAds.approvedByAdsense &&
                      Boolean(normalizeAdSlotId(heroArticleAd.slotId));
                    const queueItems = [
                      ...activePromoNums,
                      ...(hasAdInQueue ? ['AdSense'] : []),
                    ];
                    return (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {queueItems.length > 0
                          ? en
                            ? `Active queue (${queueItems.length}): ${queueItems.join(' · ')}`
                            : `Antrean aktif (${queueItems.length}): ${queueItems.join(' · ')}`
                          : en
                          ? 'No active items in rotation queue yet.'
                          : 'Belum ada slot aktif di antrean rotasi.'}
                      </p>
                    );
                  })()}
                </div>
              )}
            </div>

            {/* AdSense Config for Hero Cover (1 AdSense Slot) */}
            {(heroArticleAd.mode === 'adsense' || heroArticleAd.mode === 'rotated-both') && (
              <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900 dark:text-white">
                    {en
                      ? 'AdSense Slot (+1 Unit in Hero Rotation)'
                      : 'Slot AdSense (+1 Unit di Antrean Rotasi Hero)'}
                  </p>
                  {(!parsedPub || !manualAds.approvedByAdsense) && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                      {en
                        ? 'Requires valid Publisher ID & AdSense approval checkbox above before going live.'
                        : 'Memerlukan Publisher ID valid & centang persetujuan AdSense di atas sebelum tayang.'}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                      {en
                        ? 'Hero AdSense Slot ID (or paste <ins> code)'
                        : 'Slot ID AdSense Hero (atau tempel kode <ins>)'}
                    </label>
                    <input
                      type="text"
                      value={heroArticleAd.slotId}
                      onChange={(e) => handleHeroSlotIdOrSnippetChange(e.target.value)}
                      placeholder="1234567890"
                      className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                      {en ? 'Hero AdSense Format (Recommended: Display Responsive)' : 'Format Unit AdSense Hero (Disarankan: Display Responsive)'}
                    </label>
                    <select
                      value={heroArticleAd.format}
                      onChange={(e) =>
                        updateHeroArticleAd({ format: e.target.value as AdSenseSlotFormat })
                      }
                      className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="display-responsive">
                        Display Responsive (auto / full-width)
                      </option>
                      <option value="in-article">In-Article Native (fluid / in-article)</option>
                      <option value="multiplex">Multiplex Grid (autorelaxed)</option>
                    </select>
                  </div>
                </div>

                <details className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 p-2.5">
                  <summary className="cursor-pointer select-none inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    <Code2 className="w-3.5 h-3.5 ml-accent-text" />
                    <span>
                      {en
                        ? 'Preview Auto-Filled Hero AdSense Snippet'
                        : 'Preview Kode AdSense Otomatis untuk Kotak Hero'}
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2">
                    <pre className="p-2.5 text-[11px] font-mono rounded-md bg-slate-900 text-slate-100 overflow-x-auto leading-relaxed">
                      {buildAdSenseSlotSnippet(form.publisherId, {
                        slotId: heroArticleAd.slotId,
                        format: heroArticleAd.format,
                      })}
                    </pre>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopyHeroSnippet(
                          buildAdSenseSlotSnippet(form.publisherId, {
                            slotId: heroArticleAd.slotId,
                            format: heroArticleAd.format,
                          })
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {copiedHeroSnippet ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>
                        {copiedHeroSnippet
                          ? en
                            ? 'Copied'
                            : 'Tersalin'
                          : en
                          ? 'Copy Snippet'
                          : 'Salin Kode'}
                      </span>
                    </button>
                  </div>
                </details>
              </div>
            )}

            {/* 10 Custom Admin Promo Slots (Clickable Img / HTML+CSS+JS Cards) */}
            {(heroArticleAd.mode === 'custom' || heroArticleAd.mode === 'rotated-both') && (() => {
              const allSlots = heroArticleAd.customSlots || [];
              const safeIdx = Math.min(Math.max(0, activeHeroSlotIdx), Math.max(0, allSlots.length - 1));
              const currentSlot = allSlots[safeIdx];
              if (!currentSlot) return null;

              return (
                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {en
                          ? '10 Custom Admin Promo Slots (Banner Image / HTML+CSS+JS Card)'
                          : '10 Slot Banner / Kartu Promo Admin (Gambar Klikable / HTML+CSS+JS)'}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {en
                          ? 'Select Slot #1–#10 below, turn ON the slots you want in rotation, and customize each banner or promo card independently.'
                          : 'Pilih Slot #1–#10 di bawah, aktifkan slot yang ingin ikut di-rotate, lalu isi masing-masing dengan banner gambar atau kartu promo.'}
                      </p>
                    </div>
                  </div>

                  {/* Global Fallback Micro-Label */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                        {en
                          ? 'Default Promo Micro-Label (if slot label is blank)'
                          : 'Label Kecil Default Kotak Promo (jika label slot kosong)'}
                      </label>
                      <input
                        type="text"
                        value={heroArticleAd.customLabel || ''}
                        onChange={(e) =>
                          updateHeroArticleAd({ customLabel: e.target.value.slice(0, 40) })
                        }
                        placeholder={en ? 'Sponsored Promo' : 'Info & Promo'}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    </div>
                  </div>

                  {/* 10 Slot Selector Grid */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                    {allSlots.map((slot, idx) => {
                      const isSelected = idx === safeIdx;
                      const isLive = slot.enabled && Boolean(slot.html.trim());
                      const isHalfReady = slot.enabled && !slot.html.trim();
                      return (
                        <button
                          key={slot.id}
                          type="button"
                          onClick={() => setActiveHeroSlotIdx(idx)}
                          aria-pressed={isSelected}
                          className={`flex items-center justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-left transition-colors ${
                            isSelected
                              ? 'border-blue-600 bg-blue-50 dark:border-blue-500 dark:bg-blue-950/45 text-blue-950 dark:text-blue-100'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <span className="block text-[11px] font-bold truncate">
                              #{slot.id}{' '}
                              {slot.name.trim()
                                ? `· ${slot.name.trim()}`
                                : en
                                ? 'Promo'
                                : 'Slot'}
                            </span>
                            <span className="block text-[10px] text-slate-400 dark:text-slate-500 truncate">
                              {isLive
                                ? en
                                  ? 'Active'
                                  : 'Aktif'
                                : isHalfReady
                                ? en
                                  ? 'Empty'
                                  : 'Kosong'
                                : en
                                ? 'OFF'
                                : 'Mati'}
                            </span>
                          </div>
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isLive
                                ? 'bg-emerald-500'
                                : isHalfReady
                                ? 'bg-amber-400'
                                : 'bg-slate-300 dark:bg-slate-700'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Slot Editor Box */}
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200/80 dark:border-slate-800">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentSlot.enabled}
                          onChange={(e) =>
                            updateHeroPromoSlot(safeIdx, { enabled: e.target.checked })
                          }
                          className="rounded border-slate-300"
                        />
                        <span>
                          {en
                            ? `Enable Promo Slot #${currentSlot.id} in Rotation`
                            : `Aktifkan Slot Promo #${currentSlot.id} dalam Rotasi`}
                        </span>
                      </label>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            updateHeroPromoSlot(safeIdx, {
                              enabled: true,
                              name: currentSlot.name || `Banner #${currentSlot.id}`,
                              html: `<a href="https://domainanda.com/promo-${currentSlot.id}" target="_blank" rel="noopener noreferrer sponsored" style="display:block;max-width:728px;margin:0 auto;">\n  <img src="https://placehold.co/728x160/0f172a/ffffff?text=Banner+Promo+Slot+${currentSlot.id}" alt="Promo ${currentSlot.id}" style="width:100%;height:auto;border-radius:12px;" />\n</a>`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>{en ? 'Clickable Banner' : 'Banner Klikable'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateHeroPromoSlot(safeIdx, {
                              enabled: true,
                              name: currentSlot.name || `Kartu Promo #${currentSlot.id}`,
                              html: `<style>\n  .ml-promo-${currentSlot.id}{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-radius:12px;background:linear-gradient(135deg,#0f172a,#1e3a8a);color:#fff;text-align:left;max-width:760px;margin:0 auto;}\n  .ml-promo-${currentSlot.id}-cta{padding:8px 14px;border-radius:8px;background:#f59e0b;color:#111827;font-weight:700;font-size:12px;text-decoration:none;white-space:nowrap;}\n</style>\n<div class="ml-promo-${currentSlot.id}">\n  <div>\n    <div style="font-size:14px;font-weight:700;">Penawaran Spesial Slot #${currentSlot.id}</div>\n    <div style="font-size:12px;opacity:.88;margin-top:2px;">E-Book, template proyek, atau layanan pilihan langsung dari penulis.</div>\n  </div>\n  <a class="ml-promo-${currentSlot.id}-cta" href="https://domainanda.com/produk-${currentSlot.id}" target="_blank" rel="noopener noreferrer sponsored">Lihat Detail →</a>\n</div>`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Code2 className="w-3 h-3" />
                          <span>{en ? 'HTML+CSS Card' : 'Kartu HTML+CSS'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateHeroPromoSlot(safeIdx, {
                              enabled: true,
                              name: currentSlot.name || `Promo JS #${currentSlot.id}`,
                              html: `<style>\n  .ml-promo-js-${currentSlot.id}{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-radius:12px;background:linear-gradient(135deg,#064e3b,#047857);color:#fff;text-align:left;max-width:760px;margin:0 auto;}\n  .ml-promo-js-${currentSlot.id}-btn{padding:8px 14px;border-radius:8px;background:#fde047;color:#0f172a;font-weight:700;font-size:12px;border:none;cursor:pointer;}\n</style>\n<div class="ml-promo-js-${currentSlot.id}">\n  <div>\n    <div style="font-size:14px;font-weight:700;">Kode Kupon Diskon Slot #${currentSlot.id}</div>\n    <div style="font-size:12px;opacity:.9;margin-top:2px;">Klik tombol untuk menyalin kode promo: <strong id="ml-code-${currentSlot.id}">MINDLOG25</strong></div>\n  </div>\n  <button type="button" class="ml-promo-js-${currentSlot.id}-btn" onclick="(function(b){navigator.clipboard&&navigator.clipboard.writeText('MINDLOG25');b.textContent='Kode Disalin ✓';setTimeout(function(){b.textContent='Salin & Kunjungi'},2000);})(this);window.open('https://domainanda.com/promo','_blank','noopener');">Salin &amp; Kunjungi</button>\n</div>`,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>{en ? 'Interactive JS Card' : 'Kartu JS Interaktif'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                          {en
                            ? `Slot #${currentSlot.id} Internal Name (Admin only)`
                            : `Nama Internal Slot #${currentSlot.id} (Hanya tampil di admin)`}
                        </label>
                        <input
                          type="text"
                          value={currentSlot.name}
                          onChange={(e) =>
                            updateHeroPromoSlot(safeIdx, { name: e.target.value.slice(0, 60) })
                          }
                          placeholder={
                            en ? `e.g. Affiliate Banner #${currentSlot.id}` : `Misal: Banner Produk #${currentSlot.id}`
                          }
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-slate-700 dark:text-slate-300">
                          {en
                            ? `Slot #${currentSlot.id} Micro-Label Override (Optional)`
                            : `Label Kecil Khusus Slot #${currentSlot.id} (Opsional)`}
                        </label>
                        <input
                          type="text"
                          value={currentSlot.label}
                          onChange={(e) =>
                            updateHeroPromoSlot(safeIdx, { label: e.target.value.slice(0, 40) })
                          }
                          placeholder={heroArticleAd.customLabel?.trim() || (en ? 'Sponsored Promo' : 'Info & Promo')}
                          className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                          {en
                            ? `Slot #${currentSlot.id} HTML / CSS / JS / Clickable Image Code`
                            : `Kode HTML / CSS / JS / Gambar Klikable Slot #${currentSlot.id}`}
                        </label>
                        <div className="flex items-center gap-3">
                          {currentSlot.html.trim() && (
                            <button
                              type="button"
                              onClick={() =>
                                updateHeroPromoSlot(safeIdx, { enabled: false, html: '', name: '', label: '' })
                              }
                              className="text-[11px] font-medium text-red-600 dark:text-red-400 hover:underline"
                            >
                              {en ? 'Clear Slot' : 'Kosongkan Slot'}
                            </button>
                          )}
                          <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                            {currentSlot.html.length}/{MAX_HERO_PROMO_HTML_CHARS}
                          </span>
                        </div>
                      </div>
                      <textarea
                        rows={5}
                        value={currentSlot.html}
                        onChange={(e) => {
                          const nextHtml = e.target.value.slice(0, MAX_HERO_PROMO_HTML_CHARS);
                          updateHeroPromoSlot(safeIdx, {
                            html: nextHtml,
                            enabled: !currentSlot.html.trim() && nextHtml.trim() ? true : currentSlot.enabled,
                          });
                        }}
                        placeholder={'<a href="https://..." target="_blank" rel="noopener noreferrer sponsored">\n  <img src="https://.../banner.webp" alt="Promo" />\n</a>'}
                        className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 leading-relaxed"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setShowHeroPromoPreview((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3.5 h-3.5 ml-accent-text" />
                        <span>
                          {showHeroPromoPreview
                            ? en
                              ? `Hide Preview (Slot #${currentSlot.id})`
                              : `Tutup Pratinjau (Slot #${currentSlot.id})`
                            : en
                            ? `Live Preview (Slot #${currentSlot.id})`
                            : `Pratinjau Langsung (Slot #${currentSlot.id})`}
                        </span>
                      </button>
                    </div>

                    {showHeroPromoPreview && (
                      <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-4 text-center">
                        <p className="text-[10px] uppercase tracking-widest font-semibold text-slate-400 dark:text-slate-500 mb-2">
                          {currentSlot.label.trim() ||
                            heroArticleAd.customLabel?.trim() ||
                            (en ? 'Sponsored Promo' : 'Info & Promo')}
                        </p>
                        {currentSlot.html.trim() ? (
                          <HeroCustomPromoEmbed
                            html={currentSlot.html}
                            renderKey={`admin-preview-${currentSlot.id}-${currentSlot.html.length}`}
                          />
                        ) : (
                          <p className="text-xs text-slate-400 py-3">
                            {en
                              ? `Slot #${currentSlot.id} is empty. Enter HTML/CSS/JS or click a preset above to preview.`
                              : `Slot #${currentSlot.id} masih kosong. Isi kode atau klik salah satu contoh di atas untuk pratinjau.`}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}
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
