import localizationService from "@/shared/services/general/LocalizationService";

const NOUNS = [
  "epiphyte",
  "climber",
  "tree",
  "shrub",
  "subshrub",
  "perennial",
  "geophyte",
  "lithophyte",
  "liana",
  "annual",
  "biennial",
];

const lookup = (name: string): string | null => {
  const key = `care.lifeform.${name}`;
  const found = localizationService.t(key, undefined, key);
  return found === key ? null : found;
};

/** One alternative of a Kew term: nouns first, their adjectives in brackets so no inflection is needed. */
const phrase = (words: string[]): string | null => {
  const translated = words.map((word) => ({ word, text: lookup(word) }));
  if (translated.some((entry) => entry.text === null)) return null;
  const nouns = translated.filter((entry) => NOUNS.includes(entry.word)).map((entry) => entry.text);
  const others = translated
    .filter((entry) => !NOUNS.includes(entry.word))
    .map((entry) => entry.text);
  if (nouns.length === 0) return others.join(", ");
  return others.length === 0 ? nouns.join(" ") : `${nouns.join(" ")} (${others.join(", ")})`;
};

/** Kew writes growth forms in English, such as "climbing epiphyte or lithophyte". */
export const lifeformText = (value: string): string => {
  const or = lookup("or");
  if (or === null || or === "or") return value;
  const parts = value
    .toLowerCase()
    .split(" or ")
    .map((part) => phrase(part.split(" ")));
  return parts.some((part) => part === null) ? value : parts.join(` ${or} `);
};
