import { describe, expect, it } from 'vitest';
import { line } from '@/lyrics/model';
import { parseTranslatedLines, requestBody, userPrompt } from './ai';
import { languageName } from './languages';
import { devanagariToLatin, gurmukhiToLatin, hasNonLatinLetters, toHinglish } from './transliterate';

describe('Hinglish transliteration (old app local path)', () => {
  it('reads Devanagari the way Hinglish is typed', () => {
    expect(devanagariToLatin('तुम')).toBe('tum');
    expect(devanagariToLatin('दिल')).toBe('dil');
    expect(devanagariToLatin('कलम')).toBe('kalam');
    // DevanagariLatin.kt keeps a consonant's inherent "a" inside a word, so मेरा is "meraa".
    expect(devanagariToLatin('तू मेरा')).toBe('too meraa');
    expect(devanagariToLatin('Hello दिल')).toBe('Hello dil');
  });

  it('reads Gurmukhi with the punenglish rules (adhak, bindi/tippi, short word-final vowels)', () => {
    // romanizePunjabi: an adhak geminates, so ਲੱਗਦਾ is "laggda" (the comment's "lagg + da").
    expect(gurmukhiToLatin('ਤੇਰੇ ਬਿਨ ਨਹੀਂ ਲੱਗਦਾ')).toBe('tere bin nahi laggda');
    expect(gurmukhiToLatin('ਘਰ')).toBe('ghar');
    expect(gurmukhiToLatin('ਕਲਮ')).toBe('kalam');
    expect(gurmukhiToLatin('ਸੱਸੀ')).toBe('sassi');
    expect(gurmukhiToLatin('ਪੱਕਾ')).toBe('pakka');
    expect(gurmukhiToLatin('ਕੰਮ')).toBe('kamm');
    expect(gurmukhiToLatin('ਗੁਰੂ')).toBe('guru');
    expect(gurmukhiToLatin('ਕੁੜੀ')).toBe('kuri');
    expect(gurmukhiToLatin('ਤੂੰ ਮੇਰਾ')).toBe('tu mera');
    expect(gurmukhiToLatin('ਦਿਲ ਦੀ ਗੱਲ')).toBe('dil di gall');
    expect(gurmukhiToLatin('ਸੱਤ ਸ੍ਰੀ ਅਕਾਲ')).toBe('satt sri akaal');
  });

  it('keeps Latin text and punctuation and spots non-Latin letters', () => {
    expect(toHinglish('Hello, दोस्त!')).toBe('Hello, dost!');
    expect(hasNonLatinLetters('दिल')).toBe(true);
    expect(hasNonLatinLetters('dil')).toBe(false);
  });
});

describe('AI translation helpers (OpenRouterService.kt / MistralService.kt)', () => {
  it('asks Hinglish with the old prompt', () => {
    const prompt = userPrompt('Hinglish', 2, 'English', 'a\nb');
    expect(prompt).toContain('Romanize/transliterate the following 2 lines into simple Latin script using ONLY basic English letters (a-z, A-Z).');
    expect(prompt).toContain('Punjabi (Gurmukhi) and Hindi (Devanagari) must come out as Hinglish');
    expect(prompt).toContain('"ਤੇਰੇ ਬਿਨ ਨਹੀਂ ਲੱਗਦਾ" -> "tere bin nahi lagda"');
    expect(prompt).toContain('Output MUST be a JSON array with EXACTLY 2 strings using ONLY simple ASCII characters.');
  });

  it('builds the provider-specific request body', () => {
    const openRouter = requestBody(['a', 'b'], 'Hindi', {
      provider: 'OpenRouter',
      apiKey: 'k',
      baseUrl: '',
      model: 'google/gemini-2.5-flash-lite',
      mode: 'Hinglish',
    });
    expect(openRouter.model).toBe('google/gemini-2.5-flash-lite');
    expect(openRouter.temperature).toBe(0.3);
    expect(openRouter.max_tokens).toBe(200);
    expect((openRouter.messages as { role: string }[])[0]!.role).toBe('system');
    expect((openRouter.messages as { role: string }[])[1]!.role).toBe('user');
    const mistral = requestBody(['a'], 'Hindi', { provider: 'Mistral', apiKey: 'k', baseUrl: '', model: '', mode: 'Literal' });
    expect(mistral.model).toBe('mistral-small-latest');
    expect((mistral.messages as { role: string }[]).length).toBe(1);
  });

  it('parses the JSON array from plain text, fences or prose and pads/truncates to the line count', () => {
    expect(parseTranslatedLines('["a","b"]', 2)).toEqual(['a', 'b']);
    expect(parseTranslatedLines('```json\n["a","b"]\n```', 2)).toEqual(['a', 'b']);
    expect(parseTranslatedLines('Here you go: ["a","b","c"]', 2)).toEqual(['a', 'b']);
    expect(parseTranslatedLines('["a"]', 2)).toEqual(['a', '']);
    expect(parseTranslatedLines('"a"\n"b"', 2)).toEqual(['a', 'b']);
    expect(parseTranslatedLines('', 2)).toBeNull();
  });

  it('names languages including Hinglish targets', () => {
    expect(languageName('en')).toBe('English');
    expect(languageName('hi')).toBe('Hindi');
  });
});

describe('line model sanity for translation timing', () => {
  it('a line carries its words for re-timing', () => {
    const l = line(1000, 'tere bin', { words: [{ startMs: 1000, endMs: 1400, text: 'tere', syllables: [] }, { startMs: 1400, endMs: 2000, text: 'bin', syllables: [] }] });
    expect(l.words.length).toBe(2);
  });
});
