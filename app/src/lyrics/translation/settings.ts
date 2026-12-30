import { create } from 'zustand';
import { AI_PROVIDERS, type AiProvider, type TranslateMode } from './ai';
import { DEFAULT_LANGUAGE } from './languages';

/**
 * Lyrics translation settings, as the old app's AI settings hold them
 * (AiProviderKey, OpenRouterApiKey, OpenRouterBaseUrlKey, OpenRouterModelKey,
 * TranslateModeKey, TranslateLanguageKey): OpenRouter or Mistral, the user's
 * own API key, model, mode (Hinglish by default) and target language (en by
 * default). Kept in localStorage, never synced anywhere.
 */
export interface TranslationSettings {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  mode: TranslateMode;
  language: string;
  setProvider: (provider: AiProvider) => void;
  setApiKey: (apiKey: string) => void;
  setBaseUrl: (baseUrl: string) => void;
  setModel: (model: string) => void;
  setMode: (mode: TranslateMode) => void;
  setLanguage: (language: string) => void;
  reset: () => void;
}

const KEY = 'anxhify:lyrics:translation';

interface Saved {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  mode: TranslateMode;
  language: string;
}

const DEFAULTS: Saved = {
  provider: 'OpenRouter',
  apiKey: '',
  baseUrl: AI_PROVIDERS.OpenRouter.baseUrl,
  model: AI_PROVIDERS.OpenRouter.defaultModel,
  mode: 'Hinglish',
  language: DEFAULT_LANGUAGE,
};

function sanitize(raw: Partial<Saved>): Saved {
  const provider: AiProvider = raw.provider === 'Mistral' ? 'Mistral' : 'OpenRouter';
  const mode: TranslateMode = raw.mode === 'Literal' || raw.mode === 'Transcribed' ? raw.mode : 'Hinglish';
  return {
    provider,
    apiKey: typeof raw.apiKey === 'string' ? raw.apiKey : DEFAULTS.apiKey,
    baseUrl: typeof raw.baseUrl === 'string' ? raw.baseUrl : AI_PROVIDERS[provider].baseUrl,
    model: typeof raw.model === 'string' ? raw.model : AI_PROVIDERS[provider].defaultModel,
    mode,
    language: typeof raw.language === 'string' && raw.language ? raw.language : DEFAULTS.language,
  };
}

function load(): Saved {
  try {
    return sanitize(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>);
  } catch {
    return DEFAULTS;
  }
}

export const useTranslationSettings = create<TranslationSettings>()((set, get) => {
  const save = (change: Partial<Saved>) => {
    set(change);
    const { provider, apiKey, baseUrl, model, mode, language } = get();
    try {
      localStorage.setItem(KEY, JSON.stringify({ provider, apiKey, baseUrl, model, mode, language }));
    } catch {
      /* private mode */
    }
  };
  return {
    ...load(),
    setProvider: (provider) => save({ provider, baseUrl: AI_PROVIDERS[provider].baseUrl, model: AI_PROVIDERS[provider].defaultModel }),
    setApiKey: (apiKey) => save({ apiKey }),
    setBaseUrl: (baseUrl) => save({ baseUrl }),
    setModel: (model) => save({ model }),
    setMode: (mode) => save({ mode }),
    setLanguage: (language) => save({ language }),
    reset: () => save({ ...DEFAULTS }),
  };
});

/** Recognises a key looks configured; Hinglish without one uses the offline transliteration. */
export function hasAiKey(settings: Pick<TranslationSettings, 'apiKey'>): boolean {
  return settings.apiKey.trim().length > 0;
}
