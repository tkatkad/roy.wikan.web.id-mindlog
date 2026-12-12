import { useEffect, useMemo, useRef } from 'react';
import {
  normalizeAdSlotId,
  normalizePublisherId,
  resolveHeroArticleAd,
} from '../lib/adsense';
import { isEnglishLang } from '../lib/i18n';
import type { DevLogConfig, HeroPromoSlot, Note } from '../types/note';

interface HeroArticleAdBoxProps {
  config: DevLogConfig;
  note: Pick<Note, 'slug' | 'status' | 'coverImage' | 'coverDisplayMode' | 'contentMd' | 'coverSource'>;
}

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

const HERO_AD_ROTATION_KEY = 'mindlog_hero_ad_rotation_turn';

type HeroPoolCandidate =
  | { kind: 'adsense' }
  | { kind: 'custom'; slot: HeroPromoSlot };

function pickHeroCandidate(
  noteSlug: string,
  candidates: HeroPoolCandidate[],
  rotationOrder: 'sequential' | 'random'
): HeroPoolCandidate | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  if (rotationOrder === 'random') {
    const idx = Math.floor(Math.random() * candidates.length);
    return candidates[idx] || candidates[0];
  }

  if (typeof window === 'undefined') return candidates[0];
  try {
    const raw = window.sessionStorage.getItem(HERO_AD_ROTATION_KEY);
    const currentTurn = Number.parseInt(raw || '0', 10);
    const safeTurn = Number.isFinite(currentTurn) && currentTurn >= 0 ? currentTurn : 0;
    const chosen = candidates[safeTurn % candidates.length];
    window.sessionStorage.setItem(HERO_AD_ROTATION_KEY, String((safeTurn + 1) % 100000));
    return chosen || candidates[0];
  } catch {
    const slugParity = noteSlug.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    return candidates[slugParity % candidates.length] || candidates[0];
  }
}

export function HeroCustomPromoEmbed({
  html,
  renderKey,
}: {
  html: string;
  renderKey: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    container.innerHTML = '';
    const trimmed = html.trim();
    if (!trimmed) return;

    const tpl = document.createElement('template');
    tpl.innerHTML = trimmed;

    for (const node of Array.from(tpl.content.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) {
        if ((node.textContent || '').trim()) {
          container.appendChild(document.createTextNode(node.textContent || ''));
        }
        continue;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) continue;
      const el = node as Element;
      if (el.tagName.toLowerCase() === 'script') {
        const script = document.createElement('script');
        for (const attr of Array.from(el.attributes)) {
          script.setAttribute(attr.name, attr.value);
        }
        script.textContent = el.textContent || '';
        container.appendChild(script);
      } else {
        container.appendChild(el.cloneNode(true));
      }
    }
  }, [html, renderKey]);

  return (
    <div
      ref={containerRef}
      data-no-lightbox="true"
      className="w-full flex flex-col items-center justify-center [&_a]:inline-block [&_a]:max-w-full [&_img]:max-w-full [&_img]:max-h-[260px] [&_img]:w-auto [&_img]:h-auto [&_img]:mx-auto [&_img]:rounded-xl"
    />
  );
}

export function HeroArticleAdBox({ config, note }: HeroArticleAdBoxProps) {
  const insRef = useRef<HTMLModElement | null>(null);
  const pushedKeyRef = useRef<string>('');

  const en = isEnglishLang(config.site.language);
  const parsedPub = normalizePublisherId(config.adsense.publisherId);
  const resolution = useMemo(() => resolveHeroArticleAd(config, note), [config, note]);
  const cleanSlotId = normalizeAdSlotId(resolution.heroConfig.slotId);

  const pool = useMemo<HeroPoolCandidate[]>(() => {
    if (!resolution.shouldReplaceHeroCover) return [];
    const list: HeroPoolCandidate[] = [];
    if (resolution.canCustom) {
      for (const slot of resolution.activeCustomSlots) {
        list.push({ kind: 'custom', slot });
      }
    }
    if (resolution.canAdsense) {
      list.push({ kind: 'adsense' });
    }
    return list;
  }, [resolution]);

  const activeSlotsSignature = resolution.activeCustomSlots
    .map((s) => `${s.id}:${s.html.length}`)
    .join(',');

  const chosenCandidate = useMemo(
    () => pickHeroCandidate(note.slug, pool, resolution.rotationOrder),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [note.slug, resolution.mode, resolution.rotationOrder, resolution.canAdsense, activeSlotsSignature]
  );

  const chosenVariant = chosenCandidate?.kind ?? null;
  const chosenCustomSlot = chosenCandidate?.kind === 'custom' ? chosenCandidate.slot : null;
  const renderKey =
    chosenVariant === 'custom' && chosenCustomSlot
      ? `${note.slug}:hero:custom-${chosenCustomSlot.id}:${chosenCustomSlot.html.length}`
      : `${note.slug}:hero:adsense:${parsedPub?.caPub || ''}:${cleanSlotId}:${resolution.heroConfig.format}`;

  useEffect(() => {
    if (chosenVariant !== 'adsense' || !parsedPub || !cleanSlotId) return;
    const insEl = insRef.current;
    if (!insEl) return;
    if (pushedKeyRef.current === renderKey) return;
    if (insEl.getAttribute('data-adsbygoogle-status')) return;

    pushedKeyRef.current = renderKey;
    try {
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Abaikan jika adblocker memblokir adsbygoogle.js
    }
  }, [chosenVariant, parsedPub, cleanSlotId, renderKey]);

  if (!chosenCandidate || !chosenVariant) {
    return null;
  }

  const microLabel =
    chosenVariant === 'adsense'
      ? en
        ? 'Advertisement'
        : 'Iklan'
      : chosenCustomSlot?.label.trim() ||
        resolution.heroConfig.customLabel?.trim() ||
        (en ? 'Sponsored Promo' : 'Info & Promo');

  return (
    <aside
      aria-label={microLabel}
      data-mindlog-ad-placement="heroArticleCover"
      data-mindlog-hero-variant={chosenVariant}
      data-mindlog-hero-slot={chosenCustomSlot ? String(chosenCustomSlot.id) : 'adsense'}
      data-no-lightbox="true"
      className="mb-7 py-3 px-3 sm:px-5 rounded-2xl border border-slate-200/85 dark:border-slate-800/90 bg-slate-50/75 dark:bg-slate-900/45 text-center overflow-hidden shadow-2xs"
    >
      <p className="text-[10px] uppercase tracking-widest font-semibold text-slate-400 dark:text-slate-500 mb-2 select-none">
        {microLabel}
      </p>

      {chosenVariant === 'custom' && chosenCustomSlot ? (
        <HeroCustomPromoEmbed html={chosenCustomSlot.html} renderKey={renderKey} />
      ) : !parsedPub ? null : resolution.heroConfig.format === 'in-article' ? (
        <ins
          key={renderKey}
          ref={insRef}
          className="adsbygoogle block text-center"
          data-ad-layout="in-article"
          data-ad-format="fluid"
          data-ad-client={parsedPub.caPub}
          data-ad-slot={cleanSlotId}
        />
      ) : resolution.heroConfig.format === 'multiplex' ? (
        <ins
          key={renderKey}
          ref={insRef}
          className="adsbygoogle block"
          data-ad-format="autorelaxed"
          data-ad-client={parsedPub.caPub}
          data-ad-slot={cleanSlotId}
        />
      ) : (
        <ins
          key={renderKey}
          ref={insRef}
          className="adsbygoogle block"
          data-ad-client={parsedPub.caPub}
          data-ad-slot={cleanSlotId}
          data-ad-format="auto"
          data-full-width-responsive="true"
        />
      )}
    </aside>
  );
}
