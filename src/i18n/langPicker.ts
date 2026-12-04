import { Cleanup, type Dispose } from "../shared/Cleanup";
import { requiredEl } from "../shared/dom";
import { changeLang, curLang, LOCALES, type Locale, onLangChange } from "./i18n";
import { languageName, localeTag } from "./langNames";

interface LangOption {
  code: Locale;
  name: string;
  lang: string;
  search: string;
}

function normSearch(val: string): string {
  return val.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function initLangPicker(): Dispose {
  const cleanup = new Cleanup();
  const evts = { signal: cleanup.signal };
  let req: number = 0;
  const dialog: HTMLDialogElement = requiredEl("language-dialog", HTMLDialogElement);
  const toggles: HTMLButtonElement[] = [
    ...document.querySelectorAll<HTMLButtonElement>("[data-language-toggle]"),
  ];
  const localeCodes: HTMLElement[] = [
    ...document.querySelectorAll<HTMLElement>("[data-locale-code]"),
  ];
  let activeToggle: HTMLButtonElement | undefined = toggles[0];
  const closeButton: HTMLButtonElement = requiredEl("close-language", HTMLButtonElement);
  const search: HTMLInputElement = requiredEl("language-search", HTMLInputElement);
  const opts: HTMLElement = requiredEl("language-options", HTMLElement);
  const empty: HTMLElement = requiredEl("language-empty", HTMLElement);
  let renderedLocale: Locale | undefined;
  let langs: LangOption[] = [];

  const updateToggle: () => void = (): void => {
    const locale: Locale = curLang();
    for (const code of localeCodes) {
      code.textContent = locale.toUpperCase();
      code.lang = localeTag(locale);
    }
    for (const toggle of toggles) toggle.dataset.language = locale;
  };

  const btns = new Map<Locale, HTMLButtonElement>();
  for (const locale of LOCALES) {
    const btn: HTMLButtonElement = document.createElement("button");
    btn.type = "button";
    btn.className = "language-option";
    btn.dataset.locale = locale;
    const nm: HTMLSpanElement = document.createElement("span");
    nm.dir = "auto";
    const code: HTMLElement = document.createElement("small");
    code.textContent = locale.toUpperCase();
    code.dir = "ltr";
    btn.append(nm, code);
    btns.set(locale, btn);
  }

  const renderLangs: () => void = (): void => {
    const query: string = normSearch(search.value.trim());
    const cur: Locale = curLang();
    if (renderedLocale !== cur) {
      const coll = new Intl.Collator(localeTag(cur), { sensitivity: "base" });
      langs = LOCALES.map((code: Locale): LangOption => {
        const { name, lang } = languageName(code, cur);
        const native: string = languageName(code, code).name;
        const english: string = languageName(code, "en").name;
        return {
          code,
          name,
          lang,
          search: normSearch(`${name} ${native} ${english} ${code} ${localeTag(code)}`),
        };
      }).sort(
        (left: LangOption, right: LangOption): number =>
          coll.compare(left.name, right.name) || left.code.localeCompare(right.code),
      );
      for (const lang of langs) {
        const label: HTMLSpanElement | null | undefined = btns
          .get(lang.code)
          ?.querySelector("span");
        if (!label) continue;
        label.textContent = lang.name;
        label.lang = lang.lang;
      }
      renderedLocale = cur;
    }
    const fragment: DocumentFragment = document.createDocumentFragment();
    for (const lang of langs) {
      const btn: HTMLButtonElement | undefined = btns.get(lang.code);
      if (!btn || !lang.search.includes(query)) continue;
      btn.setAttribute("aria-pressed", String(lang.code === cur));
      fragment.append(btn);
    }
    opts.replaceChildren(fragment);
    empty.hidden = opts.childElementCount > 0;
  };

  opts.addEventListener(
    "click",
    (evt: MouseEvent): void => {
      if (!(evt.target instanceof Element)) return;
      const btn: HTMLButtonElement | null =
        evt.target.closest<HTMLButtonElement>("button[data-locale]");
      const code: string | undefined = btn?.dataset.locale;
      if (!code || !opts.contains(btn)) return;
      const reqId: number = ++req;
      void changeLang(code)
        .then((): void => {
          if (reqId === req) dialog.close();
        })
        .catch(console.error);
    },
    evts,
  );

  for (const toggle of toggles) {
    toggle.addEventListener(
      "click",
      (): void => {
        activeToggle = toggle;
        search.value = "";
        renderLangs();
        dialog.showModal();
        toggle.setAttribute("aria-expanded", "true");
        search.focus();
      },
      evts,
    );
  }

  closeButton.addEventListener("click", (): void => dialog.close(), evts);
  dialog.addEventListener(
    "close",
    (): void => {
      for (const toggle of toggles) toggle.setAttribute("aria-expanded", "false");
      activeToggle?.focus();
    },
    evts,
  );
  dialog.addEventListener(
    "click",
    (evt: MouseEvent): void => {
      if (evt.target !== dialog) return;
      const bounds: DOMRect = dialog.getBoundingClientRect();
      if (
        evt.clientX < bounds.left ||
        evt.clientX > bounds.right ||
        evt.clientY < bounds.top ||
        evt.clientY > bounds.bottom
      ) {
        dialog.close();
      }
    },
    evts,
  );
  search.addEventListener("input", renderLangs, evts);
  cleanup.add(
    onLangChange((): void => {
      updateToggle();
      renderLangs();
    }),
  );

  updateToggle();
  renderLangs();
  return (): void => {
    req += 1;
    cleanup.dispose();
    if (dialog.open) dialog.close();
  };
}
