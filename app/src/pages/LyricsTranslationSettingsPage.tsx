import { RotateCcw } from 'lucide-react';
import { Select } from '@/components/Select';
import { PageHeader } from '@/components/PageHeader';
import { AI_PROVIDERS, TRANSLATE_MODES, type AiProvider, type TranslateMode } from '@/lyrics/translation/ai';
import { TRANSLATION_LANGUAGES, languageName } from '@/lyrics/translation/languages';
import { useTranslationSettings } from '@/lyrics/translation/settings';
import { settingsUi } from './settingsStyles';

const PROVIDERS: { value: AiProvider; label: string }[] = [
  { value: 'OpenRouter', label: 'OpenRouter' },
  { value: 'Mistral', label: 'Mistral' },
];

const MODES: { value: TranslateMode; label: string }[] = [
  { value: 'Hinglish', label: 'Hinglish' },
  { value: 'Literal', label: 'Literal' },
  { value: 'Transcribed', label: 'Transcribed' },
];

const MODE_DETAIL: Record<TranslateMode, string> = {
  Hinglish: 'Hindi and Punjabi in the Latin letters people type in a chat: phonetic Hinglish, not a scholarly transliteration.',
  Literal: 'A natural, accurate translation of the meaning into the target language.',
  Transcribed: 'The sound of the words written in the target language’s own script — not a translation.',
};

const LANGUAGES = TRANSLATION_LANGUAGES.map((l) => ({ value: l.code, label: l.name }));

/**
 * Settings -> Lyrics Translation, as the old app's AI settings screen has it:
 * the provider, the user's own API key, the model, the translate mode
 * (Hinglish by default) and the target language (English by default).
 */
export default function LyricsTranslationSettingsPage() {
  const provider = useTranslationSettings((s) => s.provider);
  const apiKey = useTranslationSettings((s) => s.apiKey);
  const baseUrl = useTranslationSettings((s) => s.baseUrl);
  const model = useTranslationSettings((s) => s.model);
  const mode = useTranslationSettings((s) => s.mode);
  const language = useTranslationSettings((s) => s.language);
  const setProvider = useTranslationSettings((s) => s.setProvider);
  const setApiKey = useTranslationSettings((s) => s.setApiKey);
  const setBaseUrl = useTranslationSettings((s) => s.setBaseUrl);
  const setModel = useTranslationSettings((s) => s.setModel);
  const setMode = useTranslationSettings((s) => s.setMode);
  const setLanguage = useTranslationSettings((s) => s.setLanguage);
  const reset = useTranslationSettings((s) => s.reset);

  const models = AI_PROVIDERS[provider].models;
  const modelOptions = (models.includes(model) ? models : [model, ...models]).map((m) => ({ value: m, label: m }));

  return (
    <div className={settingsUi.centered}>
      <PageHeader title="Lyrics Translation" back fallback="/settings" />
      <div className={settingsUi.body}>
        <p className={settingsUi.footer}>
          The Translate button in the lyrics view uses your own AI provider. Hinglish works without a key too — as an offline
          transliteration of Devanagari and Gurmukhi.
        </p>

        <h2 className={settingsUi.sectionHeader}>Provider</h2>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span>AI provider</span>
            <Select label="AI provider" value={provider} options={PROVIDERS} onChange={setProvider} />
          </label>
          <label className={settingsUi.controlRow}>
            <span>API key</span>
            <input
              type="password"
              className={settingsUi.input}
              placeholder="Not set"
              value={apiKey}
              autoComplete="off"
              spellCheck={false}
              aria-label="API key"
              onChange={(e) => setApiKey(e.currentTarget.value)}
            />
          </label>
          <label className={settingsUi.controlRow}>
            <span>Model</span>
            <Select label="Model" value={model} options={modelOptions} onChange={setModel} />
          </label>
          {provider === 'OpenRouter' && (
            <label className={settingsUi.controlRow}>
              <span>Base URL</span>
              <input
                className={settingsUi.input}
                placeholder={AI_PROVIDERS.OpenRouter.baseUrl}
                value={baseUrl}
                autoComplete="off"
                spellCheck={false}
                aria-label="Base URL"
                onChange={(e) => setBaseUrl(e.currentTarget.value)}
              />
            </label>
          )}
        </section>
        <p className={settingsUi.footer}>
          Your key stays in this browser and is sent only to {provider === 'Mistral' ? 'Mistral' : 'your OpenRouter endpoint'}.
        </p>

        <h2 className={settingsUi.sectionHeader}>Translation</h2>
        <section className={settingsUi.group}>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowText}>
              <span>Translate mode</span>
              <span className={settingsUi.rowDetail}>{MODE_DETAIL[mode]}</span>
            </span>
            <Select label="Translate mode" value={mode} options={MODES} onChange={setMode} />
          </label>
          <label className={settingsUi.controlRow}>
            <span className={settingsUi.rowText}>
              <span>Lyrics translation language</span>
              <span className={settingsUi.rowDetail}>
                {mode === 'Hinglish' ? 'Hinglish reads the lyrics in Latin letters; the language doesn’t change it.' : `Into ${languageName(language)}`}
              </span>
            </span>
            <Select label="Lyrics translation language" value={language} options={LANGUAGES} onChange={setLanguage} />
          </label>
        </section>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-pill px-3 py-1.5 type-callout-emphasized text-key transition-colors hover:bg-quinary"
            onClick={reset}
          >
            <RotateCcw size={14} />
            Restore Defaults
          </button>
        </div>
      </div>
    </div>
  );
}
