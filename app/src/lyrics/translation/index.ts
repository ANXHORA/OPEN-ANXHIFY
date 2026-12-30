import { isGap, type LyricLine } from '../model';
import { writeTtml } from '../ttml';
import { languageName } from './languages';
import { requestTranslation, type AiTranslationConfig } from './ai';
import { hasAiKey, type TranslationSettings } from './settings';
import { toHinglish } from './transliterate';

/**
 * The web player's AI lyrics translation, as the old ANXHIFY app does it:
 * the lyric lines go to the user's own provider (OpenRouter or Mistral) with
 * the Hinglish / Literal / Transcribed prompt, one output line per input line.
 *
 * Without a key — or when the provider fails — the old app's local path
 * stands in: Devanagari and Gurmukhi read back in Latin letters (Hinglish).
 * The outcome says which of the two it was, so the UI can name it; lines the
 * provider left unanswered keep their original text and are counted.
 *
 * Word timing survives: the translated line keeps the original line's words'
 * start/end times, one span per word when the counts match (as LyricsEntry's
 * romanizedWordsFlow keeps the same words in the same order with the same
 * times), or one span over the line's sung bounds when they do not.
 */

export interface TranslationOutcome {
  /** The translated lyrics as TTML for am-lyrics: same times, new text. */
  ttml: string;
  source: 'ai' | 'transliteration';
  /** What the UI says this is: the provider, or the offline transliteration. */
  label: string;
  language: string;
  /** Lines the provider did not translate (kept in the original language). 0 when complete. */
  missing: number;
}

type Slot = { lineIndex: number; background: boolean; text: string };

function slotsOf(lines: LyricLine[]): Slot[] {
  const slots: Slot[] = [];
  lines.forEach((l, index) => {
    if (isGap(l)) return;
    slots.push({ lineIndex: index, background: false, text: l.text });
    if (l.background && l.background.text.trim()) slots.push({ lineIndex: index, background: true, text: l.background.text });
  });
  return slots;
}

/** Re-times [text] on [line]'s own words, so the highlight still follows what is sung. */
function retime(line: LyricLine, text: string): LyricLine['words'] {
  if (!line.words.length) return [];
  const parts = text.split(/\s+/).filter(Boolean);
  if (parts.length === line.words.length) {
    return line.words.map((w, i) => ({ startMs: w.startMs, endMs: w.endMs, text: parts[i]!, syllables: [] }));
  }
  return [
    {
      startMs: line.words[0]!.startMs,
      endMs: line.words[line.words.length - 1]!.endMs,
      text,
      syllables: [],
    },
  ];
}

function rebuild(lines: LyricLine[], slots: Slot[], texts: string[]): LyricLine[] {
  const byLine = new Map<number, { lead?: string; background?: string }>();
  slots.forEach((slot, i) => {
    const entry = byLine.get(slot.lineIndex) ?? {};
    const value = texts[i];
    if (value === undefined) return;
    if (slot.background) entry.background = value;
    else entry.lead = value;
    byLine.set(slot.lineIndex, entry);
  });
  return lines.map((line, index) => {
    const entry = byLine.get(index);
    if (!entry) return line;
    const text = entry.lead ?? line.text;
    const background = line.background
      ? {
          ...line.background,
          text: entry.background ?? line.background.text,
          words: entry.background !== undefined ? retime(line.background, entry.background) : line.background.words,
        }
      : null;
    return {
      ...line,
      text,
      words: entry.lead !== undefined ? retime(line, text) : line.words,
      background,
    };
  });
}

function offlineTexts(slots: Slot[]): string[] {
  return slots.map((slot) => toHinglish(slot.text));
}

export interface TranslateConfig extends AiTranslationConfig, Pick<TranslationSettings, 'language'> {}

export async function translateLyrics(lines: LyricLine[], cfg: TranslateConfig): Promise<TranslationOutcome> {
  const slots = slotsOf(lines);
  const language = cfg.language || 'en';
  const offline = (label: string): TranslationOutcome => ({
    ttml: writeTtml(rebuild(lines, slots, offlineTexts(slots)), language),
    source: 'transliteration',
    label,
    language,
    missing: 0,
  });

  if (!slots.length) throw new Error('There are no lyric lines to translate.');

  if (!hasAiKey({ apiKey: cfg.apiKey })) {
    return offline('Offline transliteration (no API key)');
  }

  try {
    const result = await requestTranslation(
      slots.map((s) => s.text),
      languageName(language),
      cfg,
    );
    const note = result.missing > 0 ? ` · ${result.missing} ${result.missing === 1 ? 'line' : 'lines'} kept in the original` : '';
    return {
      ttml: writeTtml(rebuild(lines, slots, result.lines), language),
      source: 'ai',
      label: `Translated with ${cfg.provider}${note}`,
      language,
      missing: result.missing,
    };
  } catch (error) {
    // The provider refused, or the network did: the old local path still gives Hinglish.
    const translated = offline('Offline transliteration (translation failed)');
    if (translated.ttml !== writeTtml(lines, language)) return translated;
    throw error;
  }
}
