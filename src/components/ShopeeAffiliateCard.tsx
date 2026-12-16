import { ExternalLink, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { isEnglishLang } from '../lib/i18n';
import {
  DEFAULT_SHOPEE_CTA_EN,
  DEFAULT_SHOPEE_CTA_ID,
  DEFAULT_SHOPEE_TRANSPARENCY_EN,
  DEFAULT_SHOPEE_TRANSPARENCY_ID,
  buildShopeeAffiliateUrl,
} from '../lib/shopeeAffiliate';
import type {
  ShopeeProductItem,
  ShopeeRotatorConfig,
  SiteLanguage,
} from '../types/note';

interface ShopeeAffiliateCardProps {
  item: ShopeeProductItem;
  rotator: ShopeeRotatorConfig;
  noteSlug: string;
  placement?: 'mid' | 'bottom';
  variantOverride?: 'card' | 'link';
  hookText?: string;
  language?: SiteLanguage;
  previewMode?: boolean;
}

export function ShopeeAffiliateCard({
  item,
  rotator,
  noteSlug,
  placement = 'bottom',
  variantOverride,
  hookText,
  language = 'id-ID',
  previewMode = false,
}: ShopeeAffiliateCardProps) {
  const en = isEnglishLang(language);
  const [imgFailed, setImgFailed] = useState(false);

  const built = buildShopeeAffiliateUrl({
    productUrl: item.productUrl,
    affiliateId: rotator.affiliateId,
    redirHost: rotator.redirHost,
    slug: noteSlug,
    placement,
    subIdPrefix: rotator.subIdPrefix,
    stripTrackingQueryParams: rotator.stripTrackingQueryParams,
  });

  const resolvedHref = built.href || (previewMode ? item.productUrl : '');
  if (!resolvedHref) return null;

  const hasValidImage = Boolean(item.imageUrl?.trim()) && !imgFailed;
  // Jika url_gambar kosong atau rusak, jangan pernah merender <img> rusak: gunakan Link / Callout Ringan
  const resolvedMode: 'card' | 'link' = !hasValidImage
    ? 'link'
    : variantOverride
    ? variantOverride
    : rotator.displayMode === 'link'
    ? 'link'
    : 'card';

  const showTransparency = rotator.showTransparencyLabel !== false;
  const transparencyLabel =
    item.badge?.trim() ||
    rotator.defaultTransparencyLabel?.trim() ||
    (en ? DEFAULT_SHOPEE_TRANSPARENCY_EN : DEFAULT_SHOPEE_TRANSPARENCY_ID);

  const ctaText =
    item.ctaLabel?.trim() ||
    rotator.defaultCtaLabel?.trim() ||
    (en ? DEFAULT_SHOPEE_CTA_EN : DEFAULT_SHOPEE_CTA_ID);
  const trimmedHook = hookText?.trim() || '';

  if (resolvedMode === 'link') {
    return (
      <aside
        aria-label={item.title}
        data-mindlog-shopee-placement={placement}
        data-mindlog-shopee-mode="link_callout"
        data-no-lightbox="true"
        className={`${
          previewMode ? 'my-0' : 'my-8'
        } not-prose rounded-xl border border-orange-200/85 dark:border-orange-900/60 bg-gradient-to-r from-orange-50/85 via-amber-50/45 to-white dark:from-orange-950/30 dark:via-slate-900/70 dark:to-slate-900/85 px-4 py-3.5 shadow-2xs space-y-2.5`}
      >
        {trimmedHook && (
          <p className="text-xs sm:text-[13px] font-medium text-slate-700 dark:text-slate-200 leading-relaxed border-l-2 border-orange-400 dark:border-orange-500 pl-2.5">
            {trimmedHook}
          </p>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            {showTransparency && (
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300 select-none">
                <span className="inline-flex items-center gap-1">
                  <ShoppingBag className="w-3 h-3 shrink-0" />
                  <span>{transparencyLabel}</span>
                </span>
              </div>
            )}
            <p className="text-sm font-display font-bold text-slate-900 dark:text-slate-100 leading-snug">
              <a
                href={resolvedHref}
                target="_blank"
                rel="sponsored noopener noreferrer"
                className="hover:text-orange-700 dark:hover:text-orange-300 underline decoration-orange-300/70 underline-offset-2 transition-colors"
              >
                {item.title}
              </a>
            </p>
            {item.description && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                {item.description}
              </p>
            )}
          </div>

          <a
            href={resolvedHref}
            target="_blank"
            rel="sponsored noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400 text-white dark:text-slate-950 text-xs font-bold whitespace-nowrap shrink-0 shadow-2xs transition-colors"
          >
            <span>{ctaText}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label={item.title}
      data-mindlog-shopee-placement={placement}
      data-mindlog-shopee-mode="card"
      data-no-lightbox="true"
      className={`${
        previewMode ? 'my-0' : 'my-8'
      } not-prose rounded-2xl border border-orange-200/90 dark:border-orange-900/65 bg-gradient-to-br from-orange-50/80 via-white to-amber-50/40 dark:from-orange-950/30 dark:via-slate-900/80 dark:to-slate-900/90 p-4 sm:p-5 shadow-xs`}
    >
      {showTransparency && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-orange-700 dark:text-orange-300 select-none">
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
            <span>{transparencyLabel}</span>
          </span>
        </div>
      )}

      {trimmedHook && (
        <p className="mb-3 text-xs sm:text-[13px] font-medium text-slate-700 dark:text-slate-200 leading-relaxed rounded-lg bg-orange-100/60 dark:bg-orange-950/40 border border-orange-200/70 dark:border-orange-900/50 px-3 py-2">
          {trimmedHook}
        </p>
      )}

      <div className="flex items-start gap-3.5 sm:gap-4">
        <a
          href={resolvedHref}
          target="_blank"
          rel="sponsored noopener noreferrer"
          tabIndex={-1}
          aria-hidden="true"
          className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 aspect-square rounded-xl overflow-hidden border border-orange-200/80 dark:border-slate-700 bg-white dark:bg-slate-950 block"
        >
          <img
            src={item.imageUrl}
            alt={item.title}
            loading="lazy"
            decoding="async"
            width={96}
            height={96}
            onError={() => setImgFailed(true)}
            className="w-full h-full aspect-square object-cover"
          />
        </a>

        <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
          <div className="space-y-1">
            <h4 className="text-sm sm:text-base font-display font-bold text-slate-900 dark:text-white leading-snug line-clamp-2">
              <a
                href={resolvedHref}
                target="_blank"
                rel="sponsored noopener noreferrer"
                className="hover:text-orange-700 dark:hover:text-orange-300 transition-colors"
              >
                {item.title}
              </a>
            </h4>
            {item.description && (
              <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                {item.description}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            {item.targetTags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                {item.targetTags.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="px-1.5 py-0.5 text-[10px] font-medium rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : (
              <span />
            )}

            <a
              href={resolvedHref}
              target="_blank"
              rel="sponsored noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-400 text-white dark:text-slate-950 text-xs font-bold whitespace-nowrap shadow-2xs transition-colors"
            >
              <span>{ctaText}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </aside>
  );
}
