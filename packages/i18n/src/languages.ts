import { type AppLanguage, isAppLanguage } from "@codebot/contracts/app-language";

const LANGUAGE_NAMES: Record<Exclude<AppLanguage, "system">, string> = {
  ar: "العربية",
  de: "Deutsch",
  es: "Español",
  en: "English",
  fr: "Français",
  he: "עברית",
  it: "Italiano",
  ja: "日本語",
  ko: "한국어",
  nl: "Nederlands",
  pl: "Polski",
  pt: "Português (Brasil)",
  ru: "Русский",
  tr: "Türkçe",
  zh: "简体中文",
};

export function preferredLanguageName(language: AppLanguage, systemLocale: string): string {
  const tag = language === "system" ? systemLocale.split("-")[0]?.toLowerCase() : language;
  return isAppLanguage(tag) && tag !== "system" ? LANGUAGE_NAMES[tag] : LANGUAGE_NAMES.en;
}
