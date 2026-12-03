import fs from "node:fs";
import { useSyncExternalStore } from "react";
import { FONTS, projectFontFamilies, type Project, type UserFont } from "@jamcut/core";
import { registerUserFonts } from "@jamcut/renderer";
import { live } from "./live.js";

/** Fonts imported into the workspace, registered with this page so the picker and preview can draw them. */
let fonts: UserFont[] = [];
const listeners = new Set<() => void>();

export function userFonts(): UserFont[] {
  return fonts;
}

export function useUserFonts(): UserFont[] {
  return useSyncExternalStore((cb) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }, userFonts);
}

export async function refreshUserFonts(): Promise<UserFont[]> {
  const res = await live.call<{ fonts: UserFont[] }>("listUserFonts", {});
  registerUserFonts(res.fonts, (file) => fs.readFileSync(file) as Uint8Array);
  if (JSON.stringify(res.fonts) !== JSON.stringify(fonts)) {
    fonts = res.fonts;
    for (const cb of listeners) cb();
  }
  return fonts;
}

/** Ask for font files, import them, and return the imported families. */
export async function importFontFiles(paths: string[]): Promise<string[]> {
  const families: string[] = [];
  for (const path of paths) families.push((await live.call<UserFont>("importFont", { path })).family);
  await refreshUserFonts();
  return [...new Set(families)];
}

const catalog = new Set(FONTS.map(({ data }) => data.family));
const checked = new Set<string>();
/**
 * An agent can import a font and use it without this window knowing: look again when the project
 * uses a family that is neither in the catalog nor imported (once per family name).
 */
export function checkProjectFonts(project: Project): void {
  const known = new Set(fonts.map((f) => f.family));
  const unknown = [...projectFontFamilies(project)].filter((family) => !catalog.has(family) && !known.has(family) && !checked.has(family));
  if (!unknown.length) return;
  for (const family of unknown) checked.add(family);
  void refreshUserFonts().catch(() => {});
}
