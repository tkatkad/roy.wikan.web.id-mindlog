import type { ShopeeProductItem } from '../types/note';

export interface ShopeeAnglePreset {
  id: string;
  label: string;
  hook: string;
  desc: string;
  cta: string;
  badge: string;
}

export interface ProductProofSignals {
  priceText?: string;
  soldText?: string;
  shortName: string;
}

export function extractProductProofSignals(
  product: Pick<ShopeeProductItem, 'title' | 'description'>
): ProductProofSignals {
  const combined = `${product.title || ''} ${product.description || ''}`;
  const priceMatch = combined.match(/Rp\s?[0-9][0-9.,]{2,}/i);
  const soldMatch = combined.match(/[0-9][0-9.,]*\s*(?:rb|k)?\+?\s*(?:terjual|sold)/i);

  const rawTitle = (product.title || '').trim();
  const cleanShort = rawTitle
    .replace(/\s*[-|•].*$/, '')
    .trim()
    .slice(0, 56);

  return {
    priceText: priceMatch?.[0]?.replace(/\s+/g, '') || undefined,
    soldText: soldMatch?.[0]?.replace(/\s+/g, ' ').trim() || undefined,
    shortName: cleanShort || rawTitle.slice(0, 56) || 'Produk Pilihan',
  };
}

function summarizeTopicLabel(articleTitle: string, articleTags: string[], en: boolean): string {
  const cleanTags = articleTags
    .map((t) => t.replace(/[-_]+/g, ' ').trim())
    .filter(Boolean);
  if (cleanTags.length > 0) {
    return cleanTags.slice(0, 2).join(' & ');
  }
  const cleanTitle = (articleTitle || '')
    .replace(/[:|–—-].*$/, '')
    .trim()
    .slice(0, 48);
  if (cleanTitle) return cleanTitle;
  return en ? 'this topic' : 'topik ini';
}

export function generateShopeeAnglePresets(params: {
  articleTitle: string;
  articleTags: string[];
  product: Pick<ShopeeProductItem, 'title' | 'description'>;
  en?: boolean;
}): ShopeeAnglePreset[] {
  const { articleTitle, articleTags, product, en = false } = params;
  const proof = extractProductProofSignals(product);
  const topic = summarizeTopicLabel(articleTitle, articleTags, en);
  const isParentingOrStudy = /parent|orang\s*tua|anak|smp|sma|sekolah|belajar|siswa|study|edu|literasi/i.test(
    `${articleTitle} ${articleTags.join(' ')}`
  );

  const proofSnippet = [proof.priceText, proof.soldText].filter(Boolean).join(' · ');
  const proofSuffixId = proofSnippet ? ` (${proofSnippet})` : '';
  const proofSuffixEn = proofSnippet ? ` (${proofSnippet})` : '';

  const yearNow = new Date().getFullYear();
  const nextYear = new Date().getMonth() >= 10 ? yearNow + 1 : yearNow;

  if (en) {
    return [
      {
        id: 'contextual-bridge',
        label: isParentingOrStudy ? 'Parent & Study Guide' : 'Topic Bridge (Native)',
        hook: isParentingOrStudy
          ? `Want a practical way to practice ${topic} at home with your teen? Use this step-by-step companion guide.`
          : `Ready to turn what you just read about ${topic} into daily practice? Start with this practical resource:`,
        desc: `Practical hands-on reference tailored for ${topic} without complicated setup${proofSuffixEn}.`,
        cta: 'Get the Practical Guide on Shopee',
        badge: 'Reader Pick',
      },
      {
        id: 'holiday-prep',
        label: `Break & ${nextYear} Prep`,
        hook: `Great for productive study breaks and getting a head start for ${nextYear} — turn curiosity into real skill:`,
        desc: `Structured ${proof.shortName} toolkit for productive break-time learning and ${nextYear} readiness${proofSuffixEn}.`,
        cta: `Prep for ${nextYear} — Check on Shopee`,
        badge: `${nextYear} Ready`,
      },
      {
        id: 'beginner-friendly',
        label: 'Beginner / No-Jargon',
        hook: `No technical background needed — follow simple, guided steps you can apply right away at home:`,
        desc: `Beginner-friendly edition of ${proof.shortName} with clear examples anyone can follow${proofSuffixEn}.`,
        cta: 'See Beginner Guide on Shopee',
        badge: 'Beginner Friendly',
      },
      {
        id: 'social-proof',
        label: 'Social Proof & Value',
        hook: proof.soldText
          ? `Already trusted by ${proof.soldText} readers looking for a straightforward shortcut:`
          : `One of the best-value starting tools in our notes for mastering ${topic}:`,
        desc: `${proof.shortName}${proofSuffixEn} — concise, actionable, and ready to apply in days.`,
        cta: proof.priceText
          ? `Only ${proof.priceText} — Check Shopee`
          : 'Check Best Deal on Shopee',
        badge: 'Top Rated',
      },
    ];
  }

  return [
    {
      id: 'contextual-bridge',
      label: isParentingOrStudy ? 'Pendampingan & Belajar' : 'Jembatan Topik Artikel',
      hook: isParentingOrStudy
        ? `Ingin mulai melatih ${topic} di rumah bersama anak? Gunakan panduan praktis yang mudah diikuti berikut ini:`
        : `Ingin langsung mempraktikkan pembahasan ${topic} di atas secara terstruktur? Panduan berikut bisa jadi titik awal:`,
      desc: `Referensi praktis untuk mendampingi pemahaman ${topic} tanpa istilah teknis yang rumit${proofSuffixId}.`,
      cta: isParentingOrStudy ? 'Bekal Belajar di Rumah — Cek Shopee' : 'Mulai Praktikkan — Cek di Shopee',
      badge: 'Rekomendasi Topik',
    },
    {
      id: 'holiday-prep',
      label: `Liburan & Bekal ${nextYear}`,
      hook: `Pas dimanfaatkan saat waktu luang/libur semester untuk membangun skill nyata menyambut ${nextYear}:`,
      desc: `Bekal produktif ${proof.shortName} dengan alur latihan bertahap untuk persiapan ${nextYear}${proofSuffixId}.`,
      cta: `Bekal Produktif ${nextYear} — Cek Shopee`,
      badge: `Edisi ${nextYear}`,
    },
    {
      id: 'beginner-friendly',
      label: 'Ramah Pemula (Non-Teknis)',
      hook: `Tidak perlu latar belakang teknis atau coding — cukup ikuti contoh langkah demi langkah yang langsung bisa dicoba:`,
      desc: `Disusun untuk pemula agar cepat paham konsep & praktik ${proof.shortName} dari nol${proofSuffixId}.`,
      cta: 'Pelajari Panduan Pemula di Shopee',
      badge: 'Ramah Pemula',
    },
    {
      id: 'social-proof',
      label: 'Social Proof & Hemat',
      hook: proof.soldText
        ? `Sudah digunakan banyak pembaca (${proof.soldText}) sebagai jalan pintas belajar yang terarah:`
        : `Salah satu referensi paling hemat dan padat praktik untuk mendalami ${topic}:`,
      desc: `${proof.shortName}${proofSuffixId} — ringkas, langsung praktik, dan terjangkau.`,
      cta: proof.priceText
        ? `Mulai ${proof.priceText} — Cek di Shopee`
        : 'Cek Promo Produk di Shopee',
      badge: 'Terlaris',
    },
  ];
}

export function buildShopeeAnglePrompt(params: {
  articleTitle: string;
  articleTags: string[];
  articleExcerpt: string;
  product: Pick<ShopeeProductItem, 'title' | 'description' | 'ctaLabel'>;
  en?: boolean;
}): string {
  const { articleTitle, articleTags, articleExcerpt, product, en = false } = params;
  const proof = extractProductProofSignals(product);
  const tagsLine = articleTags.length > 0 ? articleTags.map((t) => `#${t}`).join(', ') : '-';

  if (en) {
    return [
      'Act as a Senior Conversion Copywriter & Growth Marketer.',
      'I want to place a contextual Shopee Affiliate card INSIDE an article using Angle Shifting so it feels helpful and native to the reader.',
      '',
      '=== ARTICLE CONTEXT ===',
      `Title: ${articleTitle || '(Untitled)'}`,
      `Tags: ${tagsLine}`,
      `Excerpt: ${articleExcerpt || '(Not provided)'}`,
      '',
      '=== PRODUCT METADATA ===',
      `Product Title: ${product.title}`,
      `Raw Description: ${product.description || '(Empty)'}`,
      `Detected Price: ${proof.priceText || 'Not listed'}`,
      `Detected Social Proof: ${proof.soldText || 'Not listed'}`,
      '',
      '=== TASK ===',
      'Create 3 Angle-Shifted variations tailored specifically to this article audience (avoid sounding like generic hard-selling).',
      'For each variation, output exact values ready to paste into the ___sh___ / :::sh{...}::: editor:',
      '1. hook (1-2 sentences, max 200 chars — bridges the article section directly to why this product helps)',
      '2. title (optional reframed product title, max 90 chars)',
      '3. desc (benefit-focused summary + social proof if available, max 220 chars)',
      '4. cta (action/urgency button label, max 65 chars)',
      '5. badge (short micro-label, max 22 chars)',
    ].join('\n');
  }

  return [
    'Berperanlah sebagai Senior Conversion Copywriter & Sales Growth Hacker.',
    'Saya ingin menyisipkan kartu rekomendasi Shopee Affiliate DI TENGAH artikel menggunakan teknik Angle Shifting agar terasa natural, relevan dengan pembaca, dan meningkatkan CTR.',
    '',
    '=== KONTEKS ARTIKEL ===',
    `Judul Artikel: ${articleTitle || '(Belum ada judul)'}`,
    `Topik/Tag: ${tagsLine}`,
    `Ringkasan Isi: ${articleExcerpt || '(Belum ada)'}`,
    '',
    '=== DATA PRODUK MASTER ===',
    `Nama Produk: ${product.title}`,
    `Deskripsi Mentah: ${product.description || '(Kosong)'}`,
    `Harga Terdeteksi: ${proof.priceText || 'Tidak tercantum'}`,
    `Bukti Sosial (Terjual): ${proof.soldText || 'Tidak tercantum'}`,
    '',
    '=== TUGAS ===',
    'Buatkan 3 variasi Angle Shifting yang menjembatani konteks artikel di atas ke produk ini (hindari bahasa jualan kaku/nyelonong).',
    'Untuk setiap variasi, berikan kolom siap tempel ke modal ___sh___ / :::sh{...}::: berikut:',
    '1. hook (1-2 kalimat pengantar kontekstual, maks 200 karakter)',
    '2. title (opsional: sudut pandang judul baru yang lebih relevan dengan pembaca artikel, maks 90 karakter)',
    '3. desc (deskripsi manfaat + harga/social proof jika ada, maks 220 karakter)',
    '4. cta (teks tombol aksi yang memicu klik, maks 65 karakter)',
    '5. badge (label mini 2-3 kata, maks 22 karakter)',
  ].join('\n');
}
