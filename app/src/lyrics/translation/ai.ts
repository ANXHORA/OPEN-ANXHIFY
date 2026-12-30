/**
 * AI lyrics translation, as the old ANXHIFY app makes it: the same two
 * providers, the same system prompt, the same per-mode user prompt, the same
 * "one output line per input line" JSON-array contract, and the same four
 * parsing strategies.
 *
 * Ports of OpenRouterService.kt and MistralService.kt.
 */

export type TranslateMode = 'Hinglish' | 'Literal' | 'Transcribed';
export type AiProvider = 'OpenRouter' | 'Mistral';

export const TRANSLATE_MODES: TranslateMode[] = ['Hinglish', 'Literal', 'Transcribed'];

export const AI_PROVIDERS: Record<AiProvider, { baseUrl: string; models: string[]; defaultModel: string }> = {
  OpenRouter: {
    baseUrl: 'https://openrouter.ai/api/v1/chat/completions',
    models: [
      'google/gemini-2.5-flash-lite',
      'google/gemini-2.5-flash',
      'x-ai/grok-4.1-fast',
      'deepseek/deepseek-v3.1-terminus:exacto',
      'openai/gpt-4o-mini',
      'google/gemini-3-flash-preview',
    ],
    defaultModel: 'google/gemini-2.5-flash-lite',
  },
  Mistral: {
    baseUrl: 'https://api.mistral.ai/v1/chat/completions',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'mistral-tiny-latest'],
    defaultModel: 'mistral-small-latest',
  },
};

/** The system prompt, verbatim from OpenRouterService.kt / MistralService.kt. */
export function systemPrompt(lineCount: number): string {
  return `You are a precise lyrics translation assistant. Your output must ALWAYS be a valid JSON array of strings.

CRITICAL RULES:
1. Output ONLY a JSON array: ["line1", "line2", "line3"]
2. NO explanations, NO questions, NO additional text
3. Each input line maps to exactly one output line
4. Preserve empty lines as empty strings ""
5. Return EXACTLY ${lineCount} items in the array
6. If uncertain, provide best approximation but maintain line count`;
}

/** The per-mode user prompt, verbatim from OpenRouterService.kt / MistralService.kt. */
export function userPrompt(mode: TranslateMode | string, lineCount: number, targetLanguage: string, text: string): string {
  switch (mode) {
    case 'Romanized':
    case 'Hinglish':
      return `Romanize/transliterate the following ${lineCount} lines into simple Latin script using ONLY basic English letters (a-z, A-Z).

CRITICAL REQUIREMENTS:
- Use ONLY simple ASCII characters (a-z, A-Z, 0-9, basic punctuation)
- NO special characters like ā, ī, ū, ñ, ç, etc.
- NO diacritics or accent marks
- If text is already in Latin script, return it UNCHANGED
- For non-Latin scripts (Punjabi/Gurmukhi, Hindi/Devanagari, Chinese, Japanese, Korean, Cyrillic, etc.), provide simple romanization
- Punjabi (Gurmukhi) and Hindi (Devanagari) must come out as Hinglish: phonetic Latin, the way people write the language in a chat, not a scholarly transliteration.
  * Every consonant gets its natural short vowel; drop it only where a speaker would: "ਲੱਗਦਾ" -> "lagda", "ਘਰ" -> "ghar", "ਕਲਮ" -> "kalam"
  * A consonant doubled by adhak ੱ is written twice: "ਸੱਸੀ" -> "sassi", "ਪੱਕਾ" -> "pakka", "ਕੰਮ" -> "kamm"
  * Nasal marks give n/m: "ਨਹੀਂ" -> "nahi" (or "nahin"), "ਪੁੰਨੂੰ" -> "punnu", "ਮੁੰਡਾ" -> "munda"
  * Long vowels shorten at the end of a word: "ਗੁਰੂ" -> "guru", "ਕੁੜੀ" -> "kudi" (or "kuri"), "ਦਾ" -> "da"
  * Independent vowels: ਅ a, ਆ aa, ਇ i, ਈ ee, ਉ u, ਊ oo, ਏ e, ਐ ai, ਓ o, ਔ au
  * NO diacritics at all: write ṛ as r, ā as a or aa, ī as i, ū as u
- Examples: "ਸੱਤ ਸ੍ਰੀ ਅਕਾਲ" -> "Sat Sri Akal"; "ਤੂੰ ਮੇਰਾ" -> "tu mera"; "ਦਿਲ ਦੀ ਗੱਲ" -> "dil di gall"; "ਤੇਰੇ ਬਿਨ ਨਹੀਂ ਲੱਗਦਾ" -> "tere bin nahi lagda"; "ਕੁੜੀ ਤੂੰ ਕਿਥੇ ਜਾਨੀ ਐਂ" -> "kudi tu kithe jaani ai"
- NEVER answer with a translation and NEVER leave Gurmukhi or Devanagari in place: every output line must be Latin letters only
- DO NOT translate meaning, only convert script to simple English letters
- Keep all punctuation and formatting
- Preserve line-by-line structure exactly

Examples of correct simple romanization:
- Sanskrit/Hindi "आ" → "aa" (not "ā")
- Japanese "東京" → "toukyou" or "tokyo" (not "tōkyō")
- Korean "서울" → "seoul" (not "sŏul")

Input (${lineCount} lines):
${text}

Output MUST be a JSON array with EXACTLY ${lineCount} strings using ONLY simple ASCII characters.`;

    case 'Transcribed':
      return `Transcribe/transliterate the following ${lineCount} lines phonetically into ${targetLanguage} script.

CRITICAL REQUIREMENTS:
- Convert the SOUND/PRONUNCIATION of the original text into ${targetLanguage} script
- DO NOT translate the meaning - only represent how the original words SOUND
- Use the native script of ${targetLanguage} (e.g., Devanagari for Hindi, Hangul for Korean, etc.)
- Preserve the original pronunciation as closely as possible in the target script
- Keep punctuation and formatting
- Preserve line-by-line structure exactly
- If text is already in ${targetLanguage} script, return it UNCHANGED

Examples:
- Japanese "こんにちは" to Hindi → "कोन्निचिवा" (phonetic, not translation)
- English "Hello" to Hindi → "हेलो" (phonetic)
- Korean "안녕하세요" to Hindi → "अन्न्योंग हासेयो" (phonetic)

Input (${lineCount} lines):
${text}

Output MUST be a JSON array with EXACTLY ${lineCount} strings in ${targetLanguage} script.`;

    default:
      return `Translate the following ${lineCount} lines to ${targetLanguage}.

IMPORTANT:
- Provide natural, accurate translation
- Maintain poetic flow and meaning
- Keep punctuation appropriate for target language
- Preserve line-by-line structure exactly
- For song lyrics, prioritize singability

Input (${lineCount} lines):
${text}

Output MUST be a JSON array with EXACTLY ${lineCount} strings.`;
  }
}

export interface AiTranslationConfig {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  mode: TranslateMode;
}

/** The chat-completions body the old services send. Mistral takes only the user turn. */
export function requestBody(lines: string[], targetLanguage: string, cfg: AiTranslationConfig): Record<string, unknown> {
  const lineCount = lines.length;
  const text = lines.join('\n');
  const content = userPrompt(cfg.mode, lineCount, targetLanguage, text);
  const messages =
    cfg.provider === 'Mistral'
      ? [{ role: 'user', content }]
      : [
          { role: 'system', content: systemPrompt(lineCount) },
          { role: 'user', content },
        ];
  return {
    model: cfg.model.trim() || (cfg.provider === 'Mistral' ? 'mistral-small-latest' : AI_PROVIDERS.OpenRouter.defaultModel),
    messages,
    temperature: 0.3,
    max_tokens: lineCount * 100,
  };
}

/** The endpoint: Mistral's own; OpenRouter's configurable base URL, or its default. */
export function endpointFor(cfg: AiTranslationConfig): string {
  if (cfg.provider === 'Mistral') return AI_PROVIDERS.Mistral.baseUrl;
  return cfg.baseUrl.trim() || AI_PROVIDERS.OpenRouter.baseUrl;
}

/**
 * The old services' response parsing, all four strategies in order:
 *  1. the content is a JSON array;
 *  2. the content is a JSON array inside ```json fences;
 *  3. the content holds a JSON array somewhere between its first [ and last ];
 *  4. line-by-line as a last resort, quotes stripped.
 * The result is always exactly [lineCount]: extra lines are dropped, missing ones padded with "".
 */
export function parseTranslatedLines(content: string, lineCount: number): string[] | null {
  let text = content.trim();
  if (!text) return null;
  const asArray = (raw: string): string[] | null => {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) return null;
      return parsed.map((item) => (typeof item === 'string' ? item : item == null ? '' : String(item)));
    } catch {
      return null;
    }
  };
  let lines = asArray(text);
  if (!lines) {
    text = text.split('```json').join('').split('```').join('').trim();
    lines = asArray(text);
  }
  if (!lines) {
    const start = text.indexOf('[');
    const end = text.lastIndexOf(']');
    if (start !== -1 && end > start) {
      lines = asArray(text.slice(start, end + 1));
    }
  }
  if (!lines) {
    const manual = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => stripQuotes(l));
    lines = manual.length ? manual : null;
  }
  if (!lines) return null;
  if (lines.length > lineCount) return lines.slice(0, lineCount);
  const padded = [...lines];
  while (padded.length < lineCount) padded.push('');
  return padded;
}

function stripQuotes(text: string): string {
  let out = text;
  while (out.length >= 2 && ((out.startsWith('"') && out.endsWith('"')) || (out.startsWith("'") && out.endsWith("'")))) {
    out = out.slice(1, -1);
  }
  return out;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const MAX_RETRIES = 3;

/**
 * Translates [lines] (one string per lyric line, empty lines included) in one
 * request. Retries server errors (5xx) with the old services' 1s, 2s, 3s
 * backoff; other failures throw with the provider's message.
 */
export async function requestTranslation(lines: string[], targetLanguage: string, cfg: AiTranslationConfig): Promise<string[]> {
  const lineCount = lines.length;
  if (!lines.join('').trim()) throw new Error('There are no lyric lines to translate.');
  const body = JSON.stringify(requestBody(lines, targetLanguage, cfg));
  const headers: Record<string, string> = { 'Content-Type': 'application/json; charset=utf-8' };
  if (cfg.apiKey.trim()) headers.Authorization = `Bearer ${cfg.apiKey.trim()}`;
  if (cfg.provider !== 'Mistral') {
    headers['HTTP-Referer'] = 'https://github.com/CryptoLiveApp/vivimusic';
    headers['X-Title'] = 'ANXHIFY';
  }
  let attempt = 0;
  while (attempt < MAX_RETRIES) {
    try {
      const response = await fetch(endpointFor(cfg), { method: 'POST', headers, body });
      if (!response.ok) {
        if (response.status >= 500) {
          attempt++;
          await sleep(1000 * attempt);
          continue;
        }
        const text = await response.text().catch(() => '');
        let message = `HTTP ${response.status}: ${response.statusText}`;
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } };
          if (parsed?.error?.message) message = parsed.error.message;
        } catch {
          /* keep the status line */
        }
        throw new Error(`Translation failed: ${message}`);
      }
      const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
      const content = json?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        attempt++;
        continue;
      }
      const parsed = parseTranslatedLines(content, lineCount);
      if (parsed) return parsed;
    } catch (error) {
      if (error instanceof Error && error.message.startsWith('Translation failed:')) throw error;
      if (attempt === MAX_RETRIES - 1) throw error;
    }
    attempt++;
    await sleep(1000 * attempt);
  }
  throw new Error('Translation failed: no answer from the provider');
}
