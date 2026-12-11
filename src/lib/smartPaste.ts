/**
 * Text Formatter & Smart Paste — Membersihkan dan mengonversi teks berantakan
 * (chat WhatsApp, salinan ChatGPT/Gemini/Claude, atau salinan PDF/email)
 * menjadi Markdown yang rapi dan siap terbit.
 */

export type PasteSourceHint = 'whatsapp' | 'ai' | 'messy' | 'plain';
export type FormatMode = 'auto' | 'whatsapp' | 'ai' | 'cleanup';

export interface FormatOptions {
  stripWaHeaders?: boolean;
  unwrapLines?: boolean;
  en?: boolean;
}

export interface FormatResult {
  output: string;
  changed: boolean;
  detectedSource: PasteSourceHint;
  changes: string[];
}

const WA_TIMESTAMP_RE =
  /^(?:\[\d{1,2}[:.]\d{2}(?:,\s*\d{1,4}[/-]\d{1,2}[/-]\d{1,4})?(?:\s*[AP]M)?\]|\d{1,2}[/-]\d{1,2}[/-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:\s*[AP]M)?\s*-)\s+[^:\n]{1,45}:\s*/gm;

const WA_FORWARDED_RE = /^(?:Diteruskan|Forwarded|Pesan ini diteruskan)\s*$/gim;

export function detectPasteSource(text: string): PasteSourceHint {
  if (!text) return 'plain';

  const hasWaTimestamp =
    /^(?:\[\d{1,2}[:.]\d{2}(?:,\s*\d{1,4}[/-]\d{1,2}[/-]\d{1,4})?(?:\s*[AP]M)?\]|\d{1,2}[/-]\d{1,2}[/-]\d{2,4},?\s+\d{1,2}[:.]\d{2}(?:\s*[AP]M)?\s*-)\s+[^:\n]{1,45}:/m.test(
      text
    );
  const hasWaFormatting =
    /(?:^|[\s(>])\*[^\s*][^*\n]*?[^\s*]\*(?=$|[\s.,!?;:)<])/m.test(text) ||
    /(?:^|[\s(>])_[^\s_][^_\n]*?[^\s_]_(?=$|[\s.,!?;:)<])/m.test(text) ||
    /(?:^|[\s(>])~[^\s~][^~\n]*?[^\s~]~(?=$|[\s.,!?;:)<])/m.test(text);

  const hasCodeFence = /```[\s\S]*?```/.test(text);
  const hasMarkdownTable = /^\|.+\|\s*\n\|[\s:|-]+\|/m.test(text);
  const hasMarkdownHeading = /^#{1,6}\s+.+/m.test(text);
  const hasZeroWidthOrPua = /[\u200B-\u200D\uFEFF\uE000-\uF8FF]/.test(text);
  const hasCopyCodeUi = /^(?:copy code|salin kode)$/im.test(text);
  const hasMessyBulletsOrLines =
    /^[ \t]*[•▪▸◦‣]\s+/m.test(text) || /\n{3,}/.test(text) || /[ \t]{2,}$/m.test(text);

  if (hasWaTimestamp || (hasWaFormatting && !hasCodeFence && !hasMarkdownHeading)) {
    return 'whatsapp';
  }
  if (hasCodeFence || hasMarkdownTable || hasMarkdownHeading || hasZeroWidthOrPua || hasCopyCodeUi) {
    return 'ai';
  }
  if (hasMessyBulletsOrLines) {
    return 'messy';
  }
  return 'plain';
}

function unwrapBrokenParagraphLines(text: string): { result: string; count: number } {
  const lines = text.split('\n');
  const out: string[] = [];
  let inCodeBlock = false;
  let unwrapped = 0;

  const isStructuralLine = (line: string): boolean => {
    const trimmed = line.trim();
    if (!trimmed) return true;
    return (
      /^#{1,6}\s/.test(trimmed) ||
      /^[-*+]\s/.test(trimmed) ||
      /^\d+[.)]\s/.test(trimmed) ||
      /^>\s?/.test(trimmed) ||
      /^\|/.test(trimmed) ||
      /^```/.test(trimmed) ||
      /^:::/.test(trimmed) ||
      /^---+$/.test(trimmed) ||
      /^!\[/.test(trimmed)
    );
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inCodeBlock = !inCodeBlock;
      out.push(line);
      continue;
    }
    if (inCodeBlock) {
      out.push(line);
      continue;
    }

    const prev = out[out.length - 1];
    if (
      prev !== undefined &&
      prev.trim() !== '' &&
      line.trim() !== '' &&
      !isStructuralLine(prev) &&
      !isStructuralLine(line) &&
      // Hanya gabung jika baris sebelumnya tidak berakhir dengan titik/tanda baca penutup paragraf
      !/[.!?:)"'»\]]\s*$/.test(prev.trim())
    ) {
      out[out.length - 1] = `${prev.trimEnd()} ${line.trimStart()}`;
      unwrapped++;
    } else {
      out.push(line);
    }
  }

  return { result: out.join('\n'), count: unwrapped };
}

/**
 * Mesin utama pemformatan teks: mendukung mode WhatsApp, salinan AI, rapikan paragraf, atau otomatis.
 */
export function cleanAndFormatText(
  raw: string,
  mode: FormatMode = 'auto',
  options: FormatOptions = {}
): FormatResult {
  const { stripWaHeaders = true, unwrapLines = false, en = false } = options;

  if (!raw || !raw.trim()) {
    return {
      output: raw,
      changed: false,
      detectedSource: 'plain',
      changes: [],
    };
  }

  const detectedSource = detectPasteSource(raw);
  const changes: string[] = [];

  let text = raw.replace(/\r\n/g, '\n');

  // 1. Bersihkan karakter tersembunyi / artefak salin-tempel dari browser & ChatGPT
  const invisibleMatches = text.match(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g);
  if (invisibleMatches && invisibleMatches.length > 0) {
    text = text.replace(/[\u200B-\u200D\uFEFF\uE000-\uF8FF]/g, '');
    changes.push(
      en
        ? `Removed ${invisibleMatches.length} invisible characters`
        : `Hapus ${invisibleMatches.length} karakter tak terlihat`
    );
  }
  if (/\u00A0/.test(text)) {
    text = text.replace(/\u00A0/g, ' ');
    changes.push(en ? 'Normalized non-breaking spaces' : 'Normalisasi spasi non-breaking');
  }

  const applyWaRules = mode === 'whatsapp' || mode === 'auto';
  const applyAiRules = mode === 'ai' || mode === 'auto';

  // Lindungi blok kode dan URL sebelum transformasi inline WhatsApp
  const codePlaceholders: string[] = [];
  const protectCodeBlocks = (input: string): string =>
    input.replace(/```[\s\S]*?```|`[^`\n]+`/g, (match) => {
      const idx = codePlaceholders.length;
      codePlaceholders.push(match);
      return `\u0000CODE_${idx}\u0000`;
    });

  const urlPlaceholders: string[] = [];
  const protectUrls = (input: string): string =>
    input.replace(/https?:\/\/[^\s)>\]]+/g, (match) => {
      const idx = urlPlaceholders.length;
      urlPlaceholders.push(match);
      return `\u0000URL_${idx}\u0000`;
    });

  const restoreProtected = (input: string): string =>
    input
      .replace(/\u0000URL_(\d+)\u0000/g, (_, idx) => urlPlaceholders[Number(idx)] ?? '')
      .replace(/\u0000CODE_(\d+)\u0000/g, (_, idx) => codePlaceholders[Number(idx)] ?? '');

  // 2. Transformasi aturan ChatGPT / Gemini / Claude (AI copy-paste cleanup)
  if (applyAiRules) {
    let aiUiRemoved = 0;

    // Bersihkan pola "bash\nCopy code\n..." saat user block-copy kode dari web UI ChatGPT/Gemini
    text = text.replace(
      /^[ \t]*(bash|sh|zsh|javascript|js|typescript|ts|tsx|jsx|python|py|sql|json|html|css|yaml|yml|nginx|markdown|md|go|rust|php|java|cpp|c|plaintext|text)[ \t]*\n[ \t]*(?:copy code|salin kode)[ \t]*\n/gim,
      (_, lang: string) => {
        aiUiRemoved++;
        return `\n\`\`\`${lang.toLowerCase()}\n`;
      }
    );

    const lines = text.split('\n');
    const out: string[] = [];
    let inCodeBlock = false;
    let headingFixed = 0;

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];

      const fenceMatch = line.match(/^\s*```(.*)$/);
      if (fenceMatch) {
        if (!inCodeBlock) {
          inCodeBlock = true;
          const lang = fenceMatch[1].trim().toLowerCase().replace(/^copy\s+code\s*/i, '');
          if (out.length > 0 && out[out.length - 1].trim() !== '') {
            out.push('');
          }
          out.push('```' + lang);
        } else {
          inCodeBlock = false;
          out.push('```');
        }
        continue;
      }

      if (inCodeBlock) {
        out.push(line);
        continue;
      }

      if (/^(?:copy code|salin kode)$/i.test(line.trim())) {
        aiUiRemoved++;
        continue;
      }

      // Rapikan heading tanpa spasi (#Judul -> # Judul) tetapi hindari tagar (#dev) di tengah paragraf
      if (/^(#{1,6})([^\s#])/.test(line)) {
        line = line.replace(/^(#{1,6})([^\s#])/, '$1 $2');
        headingFixed++;
      }

      if (/^#{1,6}\s+/.test(line) && out.length > 0 && out[out.length - 1].trim() !== '') {
        out.push('');
        headingFixed++;
      }

      out.push(line);
    }

    if (inCodeBlock) {
      out.push('```');
      changes.push(en ? 'Closed unclosed code block' : 'Menutup blok kode yang terpotong');
    }
    if (aiUiRemoved > 0) {
      changes.push(
        en
          ? `Removed ${aiUiRemoved} copy-code UI labels`
          : `Hapus ${aiUiRemoved} label UI salin kode`
      );
    }
    if (headingFixed > 0) {
      changes.push(en ? 'Formatted heading spacing' : 'Rapikan spasi judul (heading)');
    }

    text = out.join('\n');
  }

  // 3. Lindungi code block & URL untuk transformasi teks
  text = protectCodeBlocks(text);
  text = protectUrls(text);

  // 4. Normalisasi daftar/bullet universal (berguna untuk WA, AI, maupun PDF/Word)
  let bulletCount = 0;
  text = text.replace(/^[ \t]*[•▪▸◦‣–—]\s+/gm, (match) => {
    bulletCount++;
    const indent = match.match(/^[ \t]*/)?.[0] || '';
    return `${indent}- `;
  });
  text = text.replace(/^([ \t]*\d+)\)\s+/gm, (_, num: string) => {
    bulletCount++;
    return `${num}. `;
  });
  if (bulletCount > 0) {
    changes.push(
      en
        ? `Converted ${bulletCount} bullet symbols to Markdown lists`
        : `Ubah ${bulletCount} simbol poin menjadi list Markdown`
    );
  }

  // 5. Transformasi gaya WhatsApp
  if (applyWaRules) {
    if (stripWaHeaders) {
      let headerCount = 0;
      text = text.replace(WA_TIMESTAMP_RE, () => {
        headerCount++;
        return '';
      });
      text = text.replace(WA_FORWARDED_RE, () => {
        headerCount++;
        return '';
      });
      if (headerCount > 0) {
        changes.push(
          en
            ? `Removed ${headerCount} WhatsApp timestamps/headers`
            : `Hapus ${headerCount} timestamp/header chat WA`
        );
      }
    }

    let waStyleCount = 0;

    // *tebal* WA -> **tebal** Markdown (tidak menyentuh **tebal** yang sudah ada atau * list)
    text = text.replace(/(^|[\s(>])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?=$|[\s.,!?;:)<])/gm, (full, prefix, inner) => {
      // Lewati jika bagian dari **...**
      if (inner.startsWith('*') || inner.endsWith('*')) return full;
      waStyleCount++;
      return `${prefix}**${inner}**`;
    });

    // _miring_ WA -> *miring* Markdown (tidak menyentuh __bold__)
    text = text.replace(/(^|[\s(>])_([^\s_](?:[^_\n]*?[^\s_])?)_(?=$|[\s.,!?;:)<])/gm, (full, prefix, inner) => {
      if (inner.startsWith('_') || inner.endsWith('_')) return full;
      waStyleCount++;
      return `${prefix}*${inner}*`;
    });

    // ~coret~ WA -> ~~coret~~ Markdown
    text = text.replace(/(^|[\s(>])~([^\s~](?:[^~\n]*?[^\s~])?)~(?=$|[\s.,!?;:)<])/gm, (full, prefix, inner) => {
      if (inner.startsWith('~') || inner.endsWith('~')) return full;
      waStyleCount++;
      return `${prefix}~~${inner}~~`;
    });

    if (waStyleCount > 0) {
      changes.push(
        en
          ? `Converted ${waStyleCount} WhatsApp bold/italic/strikethrough styles`
          : `Konversi ${waStyleCount} format tebal/miring/coret WA`
      );
    }
  }

  // 6. Opsional gabung baris terpotong (copy-paste dari PDF/email)
  if (unwrapLines) {
    const unwrapped = unwrapBrokenParagraphLines(text);
    text = unwrapped.result;
    if (unwrapped.count > 0) {
      changes.push(
        en
          ? `Merged ${unwrapped.count} broken line wraps`
          : `Gabungkan ${unwrapped.count} baris kalimat terpotong`
      );
    }
  }

  // 7. Kembalikan URL dan code block sebelum finalisasi whitespace
  text = restoreProtected(text);

  // 8. Bersihkan spasi berlebih di akhir baris & baris kosong menumpuk (>2)
  const beforeWs = text;
  text = text
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (text !== beforeWs && changes.length === 0) {
    changes.push(
      en ? 'Cleaned whitespace & paragraph spacing' : 'Rapikan spasi & jarak antarparagraf'
    );
  } else if (text !== beforeWs && /\n{3,}/.test(raw)) {
    changes.push(en ? 'Removed extra blank lines' : 'Rapikan baris kosong menumpuk');
  }

  const changed = text !== raw.trim();

  return {
    output: text,
    changed,
    detectedSource,
    changes,
  };
}

/**
 * Helper kompatibilitas untuk konversi cepat WhatsApp -> Markdown.
 */
export function formatWhatsAppToMarkdown(raw: string): string {
  return cleanAndFormatText(raw, 'whatsapp', { stripWaHeaders: true }).output;
}

/**
 * Helper kompatibilitas untuk konversi cepat output AI -> Markdown.
 */
export function formatAiToMarkdown(raw: string): string {
  return cleanAndFormatText(raw, 'ai').output;
}
