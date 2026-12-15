/** Short, frequent words of the languages job postings on these boards are most often written in. */
const FUNCTION_WORDS: Record<string, string> = {
  en: "the and to of in you we with for our is are will on as be your an or at this that by from have who",
  fr: "le la les et des du un une pour dans vous nous est avec sur au aux qui que ce votre notre être sont par plus",
  de: "der die das und zu den mit für ist wir sie ein eine auf im dem nicht von des oder bei sind als auch ihre unsere",
  es: "el la los las y de en que con para por una un es nuestro nuestra tu del se su al como más sus",
  it: "il la le di e che per un una con del della sono nel ai dei gli ci sei nostro nostra tua",
  pt: "o a os as e de do da em que para com um uma por no na seu sua nosso nossa você são",
  nl: "de het een en van in op te met voor is zijn wij je ons onze jouw bij als niet",
};

const WORD_SETS = Object.entries(FUNCTION_WORDS).map(([lang, words]) => [lang, new Set(words.split(" "))] as const);

/** Below this many words, or letters, there is too little text to judge. */
const MIN_WORDS = 80;
const MIN_LETTERS = 200;
/** Share of letters that must be Latin script. */
const MIN_LATIN_SHARE = 0.5;
/** English must score at least this share of the top language: accepts bilingual postings. */
const MIN_ENGLISH_SHARE = 0.5;

export interface LanguageResult {
  english: boolean;
  /** "en", "fr", ..., "non-latin" or "unknown" (too short to tell; treated as English). */
  language: string;
}

export function detectLanguage(text: string): LanguageResult {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length >= MIN_LETTERS) {
    const latin = text.match(/\p{Script=Latin}/gu) ?? [];
    if (latin.length / letters.length < MIN_LATIN_SHARE) return { english: false, language: "non-latin" };
  }

  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < MIN_WORDS) return { english: true, language: "unknown" };

  const scores = WORD_SETS.map(([lang, set]) => [lang, words.filter((w) => set.has(w)).length] as const).sort(
    (a, b) => b[1] - a[1],
  );
  const [top, topScore] = scores[0]!;
  const english = scores.find(([lang]) => lang === "en")![1];
  return { english: english >= topScore * MIN_ENGLISH_SHARE, language: top };
}
