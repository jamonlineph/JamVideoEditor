import { es } from "./locales/es.js";

/**
 * UI translations. Strings are written in English in the code and wrapped in t(); a language's
 * catalog maps that English text to its translation (missing entries show the English). `{name}`
 * placeholders are filled from `vars`. The choice is kept per browser/app in localStorage
 * ("auto" follows the system language).
 */
export const LANGUAGES = [
  { id: "en", name: "English" },
  { id: "es", name: "Español" },
] as const;

export type LanguageId = (typeof LANGUAGES)[number]["id"];

const CATALOGS: Record<LanguageId, Record<string, string>> = { en: {}, es };

const KEY = "jamcut.language";

function stored(): LanguageId | "auto" {
  try {
    const v = localStorage.getItem(KEY);
    return v && (v === "auto" || v in CATALOGS) ? (v as LanguageId | "auto") : "auto";
  } catch {
    return "auto";
  }
}

function systemLanguage(): LanguageId {
  const langs = typeof navigator !== "undefined" ? (navigator.languages?.length ? navigator.languages : [navigator.language]) : [];
  for (const l of langs) {
    const base = (l ?? "").toLowerCase().split("-")[0];
    if (base in CATALOGS) return base as LanguageId;
  }
  return "en";
}

let current: LanguageId = resolve(stored());

function resolve(choice: LanguageId | "auto"): LanguageId {
  return choice === "auto" ? systemLanguage() : choice;
}

if (typeof document !== "undefined") document.documentElement.lang = current;

/** The language the UI shows now. */
export function language(): LanguageId {
  return current;
}

/** What the user picked ("auto" = follow the system). */
export function languageChoice(): LanguageId | "auto" {
  return stored();
}

/** Switch language. The UI reloads so every label is redrawn (the engine and project stay as they are). */
export function setLanguage(choice: LanguageId | "auto", reload = true) {
  try {
    localStorage.setItem(KEY, choice);
  } catch {
    /* private mode: only this session */
  }
  current = resolve(choice);
  if (typeof document !== "undefined") document.documentElement.lang = current;
  if (reload && typeof location !== "undefined") location.reload();
}

/** Translate an English UI string (with optional `{name}` placeholders). */
export function t(text: string, vars?: Record<string, string | number>): string {
  const out = CATALOGS[current][text] ?? text;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : out;
}
