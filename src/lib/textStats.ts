export interface EditorTextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  shortSentences: number;
  longSentences: number;
  totalSentences: number;
  paragraphs: number;
  alphaChars: number;
  nonAlphaChars: number;
  alphaPercent: number;
  nonAlphaPercent: number;
  alphaRatioLabel: string;
}

export const SHORT_SENTENCE_MAX_WORDS = 15;

function stripMarkdownNoiseForProse(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/^:::(?:locked|widget|sh|tp|shopee)(?:\{[^}]*\})?\s*\n[\s\S]*?\n:::\s*$/gm, '\n')
    .replace(/^:::(?:sh|tp|shopee)(?:\{[^}]*\})?\s*:::\s*$/gm, '\n')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{]|_{3,})[^\n]*_{3,}[ \t]*$/gim, '\n')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{])[^\n]*\n[\s\S]*?^(?::::|___+)[ \t]*$/gim, '\n')
    .replace(/```[\s\S]*?```/g, '\n')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, ' $1 ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, ' $1 ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/[`*_~]/g, '');
}

function countWordTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed
    .split(/\s+/)
    .filter((token) => /[\p{L}\p{N}]/u.test(token)).length;
}

export function computeEditorTextStats(rawText: string): EditorTextStats {
  const raw = rawText || '';
  const characters = raw.length;
  const charactersNoSpaces = raw.replace(/\s+/g, '').length;

  const alphaMatches = raw.match(/[a-zA-Z]/g);
  const alphaChars = alphaMatches ? alphaMatches.length : 0;
  const nonAlphaChars = Math.max(0, characters - alphaChars);

  let alphaPercent = 0;
  let nonAlphaPercent = 0;
  let alphaRatioLabel = '0% : 0%';

  if (characters > 0) {
    alphaPercent = Math.round((alphaChars / characters) * 1000) / 10;
    nonAlphaPercent = Math.round((100 - alphaPercent) * 10) / 10;
    alphaRatioLabel = `${alphaPercent}% : ${nonAlphaPercent}%`;
  }

  const normalizedWithoutLocked = raw
    .replace(/\r\n/g, '\n')
    .replace(/^:::(?:locked|widget|sh|tp|shopee)(?:\{[^}]*\})?\s*\n[\s\S]*?\n:::\s*$/gm, '\n')
    .replace(/^:::(?:sh|tp|shopee)(?:\{[^}]*\})?\s*:::\s*$/gm, '\n')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{]|_{3,})[^\n]*_{3,}[ \t]*$/gim, '\n')
    .replace(/^_{3,}[ \t]*(?:sh|tp|shopee)(?=$|[\s:|{])[^\n]*\n[\s\S]*?^(?::::|___+)[ \t]*$/gim, '\n');

  const paragraphs = normalizedWithoutLocked
    .split(/\n\s*\n+/)
    .map((block) => block.trim())
    .filter((block) => block.length > 0 && !/^[-*_]{3,}$/.test(block)).length;

  const proseText = stripMarkdownNoiseForProse(raw);
  const words = countWordTokens(proseText);

  let shortSentences = 0;
  let longSentences = 0;

  const proseLines = proseText
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^[-*_]{3,}$/.test(line));

  for (const line of proseLines) {
    const parts = line
      .split(/(?<=[.!?…]+["'”’)\]]*)\s+/u)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const part of parts) {
      const sentenceWordCount = countWordTokens(part);
      if (sentenceWordCount === 0) continue;
      if (sentenceWordCount <= SHORT_SENTENCE_MAX_WORDS) {
        shortSentences += 1;
      } else {
        longSentences += 1;
      }
    }
  }

  return {
    characters,
    charactersNoSpaces,
    words,
    shortSentences,
    longSentences,
    totalSentences: shortSentences + longSentences,
    paragraphs,
    alphaChars,
    nonAlphaChars,
    alphaPercent,
    nonAlphaPercent,
    alphaRatioLabel,
  };
}
