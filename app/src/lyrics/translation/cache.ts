/**
 * The lyrics view's translation cache key, and the cap on that cache.
 *
 * The key names everything an answer depends on — the song, the provider, the
 * endpoint, the model, the mode, the target language, whether an API key is
 * configured (hashed, never stored) and the lyrics content itself (hashed, so
 * two songs with equally long lyrics cannot share an entry). Anything less lets
 * an offline transliteration answer block the AI one it was later replaced by.
 */

export const TRANSLATION_CACHE_LIMIT = 12;

/** FNV-1a 32-bit over [text], hex, with the length mixed in — short, stable, collision-resistant enough for a cache key. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}-${text.length.toString(36)}`;
}

export interface TranslationCacheKeyParts {
  videoId: string;
  provider: string;
  baseUrl: string;
  model: string;
  mode: string;
  language: string;
  apiKey: string;
  ttml: string;
}

export function translationCacheKey(parts: TranslationCacheKeyParts): string {
  return [
    parts.videoId,
    parts.provider,
    parts.model,
    parts.mode,
    parts.language,
    parts.baseUrl.trim() || '-',
    hashText(parts.apiKey.trim()),
    hashText(parts.ttml),
  ].join('|');
}

/** Keeps the most recent [limit] entries (insertion order), dropping the oldest. */
export function pruneTranslationCache<T>(cache: Record<string, T>, limit: number = TRANSLATION_CACHE_LIMIT): Record<string, T> {
  const keys = Object.keys(cache);
  if (keys.length <= limit) return cache;
  const next = { ...cache };
  for (const key of keys.slice(0, keys.length - limit)) delete next[key];
  return next;
}
