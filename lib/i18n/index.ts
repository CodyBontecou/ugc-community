// Localization: English (locales/en.json) is the source language. The other
// files in locales/ start as copies of it and are filled in by the i18n train;
// a key missing from a locale falls back to English.

export const DEFAULT_LOCALE = "en";

export const LOCALES = [
  "en", "ar", "bn", "da", "de", "es", "fi", "fr", "he", "hi", "hu", "id", "it", "ja", "ko",
  "nb", "nl", "pl", "pt-BR", "ru", "sv", "ta", "th", "tr", "uk", "ur", "vi", "zh-Hans", "zh-Hant",
] as const;

export type Locale = (typeof LOCALES)[number];
export type Messages = Record<string, string>;

export const RTL_LOCALES: readonly Locale[] = ["ar", "he", "ur"];

const ALIASES: Record<string, Locale> = {
  pt: "pt-BR",
  no: "nb",
  nn: "nb",
  iw: "he",
  in: "id",
  "zh-cn": "zh-Hans",
  "zh-sg": "zh-Hans",
  "zh-tw": "zh-Hant",
  "zh-hk": "zh-Hant",
  "zh-mo": "zh-Hant",
};

/** Picks the first supported locale from a browser language list (navigator.languages). */
export function resolveLocale(languages: readonly string[] | undefined | null): Locale {
  for (const raw of languages ?? []) {
    const tag = raw.trim().replace(/_/g, "-");
    const lower = tag.toLowerCase();
    const exact = LOCALES.find((l) => l.toLowerCase() === lower);
    if (exact) return exact;
    if (ALIASES[lower]) return ALIASES[lower];
    if (lower.startsWith("zh-hant")) return "zh-Hant";
    if (lower.startsWith("zh-hans")) return "zh-Hans";
    const base = lower.split("-")[0];
    if (base === "zh") return "zh-Hans";
    if (ALIASES[base]) return ALIASES[base];
    const baseMatch = LOCALES.find((l) => l.toLowerCase() === base);
    if (baseMatch) return baseMatch;
  }
  return DEFAULT_LOCALE;
}

/** Looks a key up (falling back to English, then the key) and fills {name} placeholders. */
export function translate(
  messages: Messages,
  fallback: Messages,
  key: string,
  values?: Record<string, string | number>,
): string {
  const template = messages[key] || fallback[key] || key;
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => (name in values ? String(values[name]) : match));
}
