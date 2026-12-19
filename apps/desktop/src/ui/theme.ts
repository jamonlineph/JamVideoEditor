export const THEMES = [
  { id: "crimson", name: "Crimson" },
  { id: "classic", name: "Classic (mint)" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const KEY = "jamcut.theme";

export function themeChoice(): ThemeId {
  try {
    const v = localStorage.getItem(KEY);
    return v === "classic" ? "classic" : "crimson";
  } catch {
    return "crimson";
  }
}

export function applyTheme(theme: ThemeId) {
  if (typeof document === "undefined") return;
  if (theme === "classic") document.documentElement.dataset.theme = "classic";
  else delete document.documentElement.dataset.theme;
}

export function setTheme(theme: ThemeId) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* private mode: session only */
  }
  applyTheme(theme);
}

// Apply immediately on module load so there is no flash of the wrong palette.
applyTheme(themeChoice());
