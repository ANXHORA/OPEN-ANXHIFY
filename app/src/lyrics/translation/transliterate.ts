/**
 * Hinglish without a model: Devanagari and Gurmukhi read back in the Latin
 * letters people actually type in a chat.
 *
 * Ports of the old ANXHIFY app's local path:
 *  - DevanagariLatin.kt (the compact Devanagari → Latin map, inherent "a" kept
 *    inside a word and dropped at its end, nukta forms, matras, virama).
 *  - LyricsUtils.romanizePunjabi (the "punenglish" rules: adhak doubles the
 *    consonant, bindi/tippi nasalise to n/m before a labial and vanish at the
 *    word's end, word-final ਾ ੀ ੂ shorten to a i u — lagda, kuri, guru).
 *
 * This is the fallback when no AI provider is configured (or the request
 * fails); the UI says plainly that the lines are the offline transliteration.
 */

const DEV_INDEPENDENT: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo', ऋ: 'ri',
  ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o', ऍ: 'e', ऎ: 'e', ऒ: 'o',
};

const DEV_CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'ng',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'ny',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', ळ: 'l',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
};

/** A consonant with a nukta under it: क़ ख़ ग़ ज़ ड़ ढ़ फ़ य़. */
const DEV_NUKTA_FORMS: Record<string, string> = {
  क: 'q', ख: 'kh', ग: 'g', ज: 'z', ड: 'r', ढ: 'rh', फ: 'f', य: 'y',
};

const DEV_MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e', 'ॆ': 'e', 'ॊ': 'o',
};

const DEV_MARKS: Record<string, string> = { 'ं': 'n', 'ँ': 'n', 'ः': 'h', 'ऽ': '', 'ॐ': 'Om' };

const DEV_VIRAMA = '\u094D';
const DEV_NUKTA = '\u093C';

const isDevanagari = (ch: string): boolean => ch >= '\u0900' && ch <= '\u097F';

/** Whether [next] continues the same Devanagari word (so a consonant before it keeps its "a"). */
function devWordContinues(next: string | null): boolean {
  if (next === null) return false;
  if (!isDevanagari(next)) return false;
  if (next >= '\u0964' && next <= '\u096F') return false; // danda, double danda, digits
  return true;
}

/** Devanagari → Latin. Anything that is not Devanagari passes through untouched. */
export function devanagariToLatin(text: string): string {
  if (![...text].some(isDevanagari)) return text;
  let out = '';
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    if (!isDevanagari(ch)) {
      out += ch;
      i++;
      continue;
    }
    const consonant = DEV_CONSONANTS[ch];
    if (consonant) {
      let next = i + 1;
      let sound = consonant;
      if (next < n && text[next] === DEV_NUKTA) {
        sound = DEV_NUKTA_FORMS[ch] ?? consonant;
        next++;
      }
      out += sound;
      i = next;
      if (i < n && text[i]! in DEV_MATRAS) {
        out += DEV_MATRAS[text[i]!]!;
        i++;
        if (i < n && text[i] === DEV_VIRAMA) i++;
      } else if (i < n && text[i] === DEV_VIRAMA) {
        i++;
      } else if (devWordContinues(i < n ? text[i]! : null)) {
        // The inherent "a" inside a word; dropped at the word's end (तुम -> tum).
        out += 'a';
      }
      continue;
    }
    const independent = DEV_INDEPENDENT[ch];
    if (independent !== undefined) {
      out += independent;
      i++;
      continue;
    }
    const matra = DEV_MATRAS[ch];
    if (matra !== undefined) {
      out += matra;
      i++;
      continue;
    }
    const mark = DEV_MARKS[ch];
    if (mark !== undefined) {
      out += mark;
      i++;
      continue;
    }
    if (ch === DEV_VIRAMA || ch === DEV_NUKTA) {
      i++;
      continue;
    }
    if (ch >= '०' && ch <= '९') {
      out += String(ch.charCodeAt(0) - '०'.charCodeAt(0));
      i++;
      continue;
    }
    // A Devanagari sign the table has no reading for is dropped, not left in Latin output.
    i++;
  }
  return out.replace(/[ \t]{2,}/g, ' ');
}

// ---- Gurmukhi (LyricsUtils.romanizePunjabi) ---------------------------------------------

const PA_INDEPENDENT: Record<string, string> = {
  ਅ: 'a', ਆ: 'aa', ਇ: 'i', ਈ: 'ee', ਉ: 'u', ਊ: 'oo',
  ਏ: 'e', ਐ: 'ai', ਓ: 'o', ਔ: 'au', ੳ: 'o', ੲ: 'e',
};

const PA_CONSONANTS: Record<string, string> = {
  ਸ: 's', ਹ: 'h', ਕ: 'k', ਖ: 'kh', ਗ: 'g', ਘ: 'gh', ਙ: 'ng',
  ਚ: 'ch', ਛ: 'chh', ਜ: 'j', ਝ: 'jh', ਞ: 'n',
  ਟ: 't', ਠ: 'th', ਡ: 'd', ਢ: 'dh', ਣ: 'n',
  ਤ: 't', ਥ: 'th', ਦ: 'd', ਧ: 'dh', ਨ: 'n',
  ਪ: 'p', ਫ: 'ph', ਬ: 'b', ਭ: 'bh', ਮ: 'm',
  ਯ: 'y', ਰ: 'r', ਲ: 'l', ਵ: 'v', ੜ: 'r',
  ਸ਼: 'sh', ਲ਼: 'l',
};

const PA_VOWEL_SIGNS: Record<string, string> = {
  'ਾ': 'aa', 'ਿ': 'i', 'ੀ': 'ee', 'ੁ': 'u', 'ੂ': 'oo',
  'ੇ': 'e', 'ੈ': 'ai', 'ੋ': 'o', 'ੌ': 'au',
};

const isGurmukhi = (ch: string): boolean => ch >= '\u0A00' && ch <= '\u0A7F';

/** Gurmukhi → Hinglish (punenglish): "ਤੇਰੇ ਬਿਨ ਨਹੀਂ ਲੱਗਦਾ" → "tere bin nahi lagda". */
export function gurmukhiToLatin(text: string): string {
  if (![...text].some(isGurmukhi)) return text;
  let out = '';
  /** True when only (optional) nasal marks follow: the vowel is word-final. */
  const isTail = (after: number): boolean => {
    let k = after;
    while (k < text.length && (text[k] === 'ੰ' || text[k] === 'ਂ')) k++;
    return k >= text.length || !isGurmukhi(text[k]!);
  };
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === 'ੱ') {
      // Adhak: double the next consonant.
      const next = i + 1 < text.length ? text[i + 1]! : null;
      if (next && PA_CONSONANTS[next]) out += PA_CONSONANTS[next]!.charAt(0);
      i++;
      continue;
    }
    if (ch === 'ੰ' || ch === 'ਂ') {
      // Bindi / tippi: nasal, labial-assimilated, dropped at word's end.
      let k = i + 1;
      while (k < text.length && (text[k] === 'ੱ' || text[k] === 'ਂ' || text[k] === 'ੰ')) k++;
      const next = k < text.length ? text[k]! : null;
      if (next !== null && isGurmukhi(next)) out += 'ਪਫਬਭਮ'.includes(next) ? 'm' : 'n';
      i++;
      continue;
    }
    if (ch === '੍' || ch === '਼' || ch === 'ੑ') {
      i++;
      continue;
    }
    if (PA_INDEPENDENT[ch] !== undefined) {
      out += PA_INDEPENDENT[ch]!;
      i++;
      continue;
    }
    if (PA_CONSONANTS[ch] !== undefined) {
      out += PA_CONSONANTS[ch]!;
      // A consonant written with nukta (ਸ + ਼) is still one consonant: look past the nukta.
      const look = i + 1 + (i + 1 < text.length && text[i + 1] === '਼' ? 1 : 0);
      const next = look < text.length ? text[look]! : null;
      const geminated = i > 0 && text[i - 1] === 'ੱ';
      const skipInherent =
        next === null ||
        !isGurmukhi(next) ||
        PA_VOWEL_SIGNS[next] !== undefined ||
        next === '੍' ||
        next === 'ੑ' ||
        geminated;
      if (!skipInherent) out += 'a';
      i++;
      continue;
    }
    if (PA_VOWEL_SIGNS[ch] !== undefined) {
      const sign = PA_VOWEL_SIGNS[ch]!;
      if (!isTail(i + 1)) out += sign;
      else if (sign === 'aa') out += 'a';
      else if (sign === 'ee') out += 'i';
      else if (sign === 'oo') out += 'u';
      else out += sign;
      i++;
      continue;
    }
    if (ch >= '੦' && ch <= '੯') {
      out += String(ch.charCodeAt(0) - '੦'.charCodeAt(0));
      i++;
      continue;
    }
    if (ch === 'ੴ') {
      out += 'Ek Onkar';
      i++;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** Devanagari and Gurmukhi read in Latin; everything else is kept as written. */
export function toHinglish(text: string): string {
  return gurmukhiToLatin(devanagariToLatin(text));
}

/** True when [text] carries at least one letter outside the Latin script. */
export function hasNonLatinLetters(text: string): boolean {
  for (const ch of text) {
    if (/\p{L}/u.test(ch) && !/\p{Script=Latin}/u.test(ch)) return true;
  }
  return false;
}
