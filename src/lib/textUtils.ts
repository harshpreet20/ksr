import type { SummaryResult } from "./types";

/**
 * Split long document text into overlapping chunks along natural boundaries
 * (paragraphs, sentences, then whitespace) so words and Devanagari characters
 * are never cut in half.
 */
export function chunkText(
  text: string,
  maxChunkChars = 12_000,
  overlapChars = 400
): string[] {
  const cleaned = text.trim();
  if (!cleaned) return [];
  if (cleaned.length <= maxChunkChars) return [cleaned];

  const chunks: string[] = [];
  let start = 0;

  while (start < cleaned.length) {
    let end = Math.min(start + maxChunkChars, cleaned.length);

    if (end < cleaned.length) {
      const slice = cleaned.slice(start, end);
      const minBreak = Math.floor(maxChunkChars * 0.55);

      // Prefer paragraph break, then sentence end (including Hindi danda '।'), then space
      const paragraphIdx = slice.lastIndexOf("\n\n");
      const sentenceMatch = findLastSentenceBreak(slice, minBreak);
      const newlineIdx = slice.lastIndexOf("\n");
      const spaceIdx = slice.lastIndexOf(" ");

      if (paragraphIdx >= minBreak) {
        end = start + paragraphIdx;
      } else if (sentenceMatch >= minBreak) {
        end = start + sentenceMatch;
      } else if (newlineIdx >= minBreak) {
        end = start + newlineIdx;
      } else if (spaceIdx >= minBreak) {
        end = start + spaceIdx;
      }
    }

    const chunk = cleaned.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= cleaned.length) break;

    const nextStart = Math.max(end - overlapChars, start + 1);
    start = nextStart;
  }

  return chunks;
}

function findLastSentenceBreak(slice: string, minIndex: number): number {
  const regex = /[.!?।॥](?:\s+|$)/g;
  let lastEnd = -1;
  let match: RegExpExecArray | null = null;

  while ((match = regex.exec(slice)) !== null) {
    const candidate = match.index + match[0].length;
    if (candidate >= minIndex) {
      lastEnd = candidate;
    }
  }

  return lastEnd;
}

/**
 * Split text into sentences for the Read-Aloud player (Phase 4).
 * Uses Intl.Segmenter when available and falls back to a regex that handles
 * both English punctuation (. ! ?) and Hindi danda (। ॥).
 */
export function splitIntoSentences(
  text: string,
  locale = "en"
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(locale, { granularity: "sentence" });
    const sentences: string[] = [];
    for (const part of segmenter.segment(normalized)) {
      const sentence = part.segment.trim();
      if (sentence) sentences.push(sentence);
    }
    if (sentences.length > 0) return sentences;
  }

  return normalized
    .split(/(?<=[.!?।॥])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Format summary content cleanly for clipboard copying or Read-Aloud playback.
 */
export function formatSummaryText(
  summary: SummaryResult,
  view: "tldr" | "detailed"
): string {
  if (view === "tldr") {
    return summary.tldr.map((bullet, idx) => `${idx + 1}. ${bullet}`).join("\n");
  }
  return summary.detailed;
}
