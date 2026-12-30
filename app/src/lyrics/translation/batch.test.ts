import { afterEach, describe, expect, it, vi } from 'vitest';
import { batchesOf, MAX_BATCH_LINES, parseTranslatedBatch, parseTranslatedLines, requestTranslation } from './ai';
import { hashText, pruneTranslationCache, TRANSLATION_CACHE_LIMIT, translationCacheKey } from './cache';

describe('AI translation batching and partial answers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('splits long lyrics into request-sized batches', () => {
    const lines = Array.from({ length: 95 }, (_, i) => `line ${i}`);
    const batches = batchesOf(lines);
    expect(batches.flat()).toEqual(lines);
    expect(batches.every((b) => b.length <= MAX_BATCH_LINES)).toBe(true);
    expect(batches.length).toBe(3);
    // A line bigger than the character budget still travels (alone).
    expect(batchesOf(['x'.repeat(2500), 'y'.repeat(3000), 'z'.repeat(2500)]).map((b) => b.length)).toEqual([1, 1, 1]);
  });

  it('reports how many lines came back instead of silently padding', () => {
    expect(parseTranslatedBatch('["a"]', 3)).toEqual({ lines: ['a', '', ''], filled: 1 });
    expect(parseTranslatedBatch('["a","b"]', 2)).toEqual({ lines: ['a', 'b'], filled: 2 });
    expect(parseTranslatedLines('["a","b"]', 2)).toEqual(['a', 'b']);
  });

  it('sends each batch on its own, keeps originals for missing lines, and points OpenRouter at ANXHORA', async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as { messages: { content: string }[]; max_tokens: number };
      const prompt = body.messages[body.messages.length - 1]!.content;
      const count = Number(/following (\d+) lines/.exec(prompt)?.[1] ?? '0');
      // One line short every time: the last line of each batch is not answered.
      const answered = Array.from({ length: Math.max(0, count - 1) }, (_, i) => `t${i}`);
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answered) } }] }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);
    const lines = Array.from({ length: MAX_BATCH_LINES + 2 }, (_, i) => `line ${i}`);
    const result = await requestTranslation(lines, 'English', {
      provider: 'OpenRouter',
      apiKey: 'k',
      baseUrl: '',
      model: 'google/gemini-2.5-flash-lite',
      mode: 'Hinglish',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
    const headers = init.headers as Record<string, string>;
    expect(headers['HTTP-Referer']).toBe('https://anxhify.anxhora.shop');
    expect(headers['X-Title']).toBe('ANXHIFY');
    expect(result.lines.length).toBe(lines.length);
    expect(result.missing).toBe(2);
    // The unanswered line stays in its original language, not an empty string.
    expect(result.lines[MAX_BATCH_LINES - 1]).toBe(`line ${MAX_BATCH_LINES - 1}`);
    expect(result.lines[0]).toBe('t0');
  });

  it('retries a 5xx and throws when every attempt fails (an error is not an empty answer)', async () => {
    const fetchMock = vi.fn(async () => new Response('upstream', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);
    vi.useFakeTimers();
    const pending = requestTranslation(['a'], 'English', { provider: 'OpenRouter', apiKey: 'k', baseUrl: '', model: 'm', mode: 'Literal' });
    const assertion = expect(pending).rejects.toThrow('Translation failed: no answer from the provider');
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
});

describe('translation cache key', () => {
  const base = { videoId: 'v1', provider: 'OpenRouter', baseUrl: '', model: 'm', mode: 'Hinglish', language: 'en', apiKey: '', ttml: '<p>abc</p>' };

  it('changes with the API key, the endpoint and the lyrics content (not their length)', () => {
    expect(translationCacheKey(base)).not.toBe(translationCacheKey({ ...base, apiKey: 'sk-1' }));
    expect(translationCacheKey(base)).not.toBe(translationCacheKey({ ...base, baseUrl: 'https://proxy.example' }));
    expect(translationCacheKey(base)).not.toBe(translationCacheKey({ ...base, ttml: '<p>abd</p>' }));
    expect(hashText('abc')).not.toBe(hashText('abd'));
    // Stable for the same inputs.
    expect(translationCacheKey(base)).toBe(translationCacheKey({ ...base }));
  });

  it('prunes the cache to its limit, dropping the oldest entries first', () => {
    const cache: Record<string, number> = {};
    for (let i = 0; i < TRANSLATION_CACHE_LIMIT + 3; i++) cache[`k${i}`] = i;
    const pruned = pruneTranslationCache(cache);
    expect(Object.keys(pruned).length).toBe(TRANSLATION_CACHE_LIMIT);
    expect(pruned.k0).toBeUndefined();
    expect(pruned[`k${TRANSLATION_CACHE_LIMIT + 2}`]).toBe(TRANSLATION_CACHE_LIMIT + 2);
    // Nothing to prune: the same object comes back.
    expect(pruneTranslationCache({ a: 1 })).toEqual({ a: 1 });
  });
});
