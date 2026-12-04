import languageNames from "./langNames.json";

const names: Readonly<Record<string, Readonly<Record<string, string>>>> = languageNames;

export function localeTag(code: string): string {
  return code === "ns" ? "nso" : code;
}

export function languageName(code: string, displayLocale: string): { name: string; lang: string } {
  const displayTag: string = localeTag(displayLocale);
  const bundled: string | undefined = names[displayLocale]?.[code];
  if (bundled) return { name: bundled, lang: displayTag };

  try {
    if (Intl.DisplayNames.supportedLocalesOf([displayTag]).length > 0) {
      const displayed: string | undefined = new Intl.DisplayNames([displayTag], {
        type: "language",
        fallback: "none",
      }).of(localeTag(code));
      if (displayed) return { name: displayed, lang: displayTag };
    }
  } catch {
    return fallbackName(code);
  }
  return fallbackName(code);
}

function fallbackName(code: string): { name: string; lang: string } {
  const native: string | undefined = names[code]?.[code];
  if (native) return { name: native, lang: localeTag(code) };
  const english: string | undefined = names.en?.[code];
  return { name: english ?? code, lang: "en" };
}
