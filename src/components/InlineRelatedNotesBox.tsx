import { ArrowRight, BookOpen } from 'lucide-react';
import { isEnglishLang } from '../lib/i18n';
import { buildNoteHref, isPlainSpaClick } from '../lib/seo';
import type { Note, SiteLanguage } from '../types/note';

interface InlineRelatedNotesBoxProps {
  notes: Note[];
  baseUrl?: string;
  language?: SiteLanguage;
  onOpenNote: (slug: string) => void;
}

export function InlineRelatedNotesBox({
  notes,
  baseUrl,
  language = 'id-ID',
  onOpenNote,
}: InlineRelatedNotesBoxProps) {
  if (notes.length === 0) return null;
  const en = isEnglishLang(language);

  return (
    <aside
      aria-label={en ? 'Read Also' : 'Baca Juga'}
      className="not-prose my-7 rounded-xl border border-slate-200/90 dark:border-slate-800 border-l-4 border-l-[var(--ml-accent)] bg-slate-50/90 dark:bg-slate-900/65 px-4 py-4 sm:px-5 sm:py-4.5 shadow-xs"
    >
      <div className="flex items-center gap-2 text-xs font-display font-bold uppercase tracking-wider ml-accent-text">
        <BookOpen className="w-3.5 h-3.5 shrink-0" />
        <span>{en ? 'Read Also :' : 'Baca Juga :'}</span>
      </div>

      <ul className="mt-3 space-y-2">
        {notes.slice(0, 2).map((item) => (
          <li key={item.slug}>
            <a
              href={buildNoteHref(item.slug, baseUrl)}
              onClick={(e) => {
                if (isPlainSpaClick(e)) {
                  e.preventDefault();
                  onOpenNote(item.slug);
                }
              }}
              className="group flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 dark:border-slate-800/90 bg-white/85 dark:bg-slate-950/60 hover:bg-white dark:hover:bg-slate-950 hover:border-[var(--ml-accent)] px-3.5 py-2.5 transition-all"
            >
              <div className="min-w-0">
                <p className="text-sm sm:text-[15px] font-display font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[var(--ml-accent-text)] transition-colors leading-snug line-clamp-2">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                  {item.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="font-medium">
                      #{tag}
                    </span>
                  ))}
                  {item.tags.length > 0 && <span aria-hidden="true">·</span>}
                  <span>
                    {item.readingTimeMin} {en ? 'min read' : 'menit baca'}
                  </span>
                </p>
              </div>
              <ArrowRight className="w-4 h-4 shrink-0 text-slate-400 group-hover:text-[var(--ml-accent-text)] group-hover:translate-x-0.5 transition-all" />
            </a>
          </li>
        ))}
      </ul>
    </aside>
  );
}
