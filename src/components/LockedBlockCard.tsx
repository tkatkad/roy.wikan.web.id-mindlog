import { Check, Copy, Eye, EyeOff, KeyRound, Lock, LockOpen } from 'lucide-react';
import { useState } from 'react';
import { decryptSecretText } from '../lib/crypto';
import { isEnglishLang } from '../lib/i18n';
import { renderSafeMarkdownHtml } from '../lib/markdown';
import type { LockedBlock, SiteLanguage } from '../types/note';

interface LockedBlockCardProps {
  block: LockedBlock;
  language?: SiteLanguage;
}

export function LockedBlockCard({ block, language = 'id-ID' }: LockedBlockCardProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [decryptedText, setDecryptedText] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const en = isEnglishLang(language);
  const rawHint = (block.hint || '').trim();
  const displayHint =
    !rawHint ||
    rawHint === 'Kredensial / Bagian Sensitif' ||
    rawHint === 'Konten Terenkripsi' ||
    rawHint === 'Bagian Terkunci'
      ? en
        ? 'Locked Section'
        : 'Bagian Terkunci'
      : rawHint;

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorMsg(en ? 'Please enter the lock password first.' : 'Masukkan password gembok terlebih dahulu.');
      return;
    }

    setUnlocking(true);
    setErrorMsg(null);
    try {
      const plain = await decryptSecretText(block.payload, password, en);
      setDecryptedText(plain);
      setPassword('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : en
          ? 'Failed to decrypt block.'
          : 'Gagal mendekripsi blok.'
      );
    } finally {
      setUnlocking(false);
    }
  };

  const handleRelock = () => {
    setDecryptedText(null);
    setPassword('');
    setErrorMsg(null);
    setCopied(false);
  };

  const handleCopy = async () => {
    if (!decryptedText) return;
    try {
      await navigator.clipboard.writeText(decryptedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg(
        en
          ? 'Browser blocked automatic copy. Please copy manually.'
          : 'Browser memblokir salin otomatis. Silakan salin manual.'
      );
    }
  };

  if (decryptedText !== null) {
    const safeHtml = renderSafeMarkdownHtml(decryptedText);
    return (
      <section
        aria-label={en ? `Unlocked content: ${displayHint}` : `Konten terbuka: ${displayHint}`}
        className="my-6 rounded-xl border border-emerald-300/80 dark:border-emerald-700/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-emerald-200/70 dark:border-emerald-800/60">
          <div className="flex items-center gap-2.5 min-w-0">
            <LockOpen className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-emerald-950 dark:text-emerald-200 truncate">
                {displayHint}
              </p>
              <p className="text-xs text-emerald-700 dark:text-emerald-400">
                {en ? 'Unlocked in browser' : 'Terbuka sementara di browser'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap min-h-[36px]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (en ? 'Copied' : 'Tersalin') : en ? 'Copy Content' : 'Salin Isi'}</span>
            </button>
            <button
              type="button"
              onClick={handleRelock}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 transition-colors whitespace-nowrap min-h-[36px]"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{en ? 'Lock Again' : 'Kunci Ulang'}</span>
            </button>
          </div>
        </div>

        <div
          className="devlog-prose text-sm"
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      </section>
    );
  }

  return (
    <section
      aria-label={en ? `Locked section: ${displayHint}` : `Bagian terkunci: ${displayHint}`}
      className="my-6 rounded-xl border border-amber-300/80 dark:border-amber-700/60 bg-amber-50/50 dark:bg-amber-950/20 p-5 sm:p-6"
    >
      <div className="flex items-center gap-3 mb-4">
        <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-900/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center shrink-0">
          <Lock className="w-5 h-5 text-amber-700 dark:text-amber-400" />
        </div>
        <div className="min-w-0">
          <h3 className="text-sm font-display font-semibold text-slate-900 dark:text-slate-100">
            {displayHint}
          </h3>
        </div>
      </div>

      <form onSubmit={handleUnlock} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
        <div className="relative flex-1">
          <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={en ? 'Enter lock password...' : 'Masukkan password gembok...'}
            autoComplete="off"
            className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 min-h-[42px]"
          />
          <button
            type="button"
            aria-label={
              showPassword
                ? en
                  ? 'Hide password'
                  : 'Sembunyikan password'
                : en
                ? 'Show password'
                : 'Tampilkan password'
            }
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
          </button>
        </div>

        <button
          type="submit"
          disabled={unlocking}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-amber-600 dark:hover:bg-amber-500 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 min-h-[42px]"
        >
          <LockOpen className="w-4 h-4" />
          <span>
            {unlocking
              ? en
                ? 'Unlocking...'
                : 'Membuka...'
              : en
              ? 'Unlock with Password'
              : 'Buka dengan Password'}
          </span>
        </button>
      </form>

      {errorMsg && (
        <p role="alert" className="mt-2.5 text-xs font-medium text-red-700 dark:text-red-400">
          {errorMsg}
        </p>
      )}
    </section>
  );
}
