import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { EditError, type UserFont } from "@jamcut/core";

export const FONT_EXTS = new Set([".ttf", ".otf", ".woff", ".woff2"]);
const MANIFEST = "fonts.json";

interface FontInfo {
  family?: string;
  weight?: string;
  italic?: boolean;
}

/** Tables of a TrueType/OpenType file (or a WOFF 1.0 file, inflated). WOFF2 is not parsed. */
function tables(buf: Buffer): Map<string, Buffer> {
  const out = new Map<string, Buffer>();
  const sig = buf.toString("latin1", 0, 4);
  if (sig === "wOFF") {
    const n = buf.readUInt16BE(12);
    for (let i = 0; i < n; i++) {
      const at = 44 + i * 20;
      const tag = buf.toString("latin1", at, at + 4);
      const offset = buf.readUInt32BE(at + 4);
      const comp = buf.readUInt32BE(at + 8);
      const orig = buf.readUInt32BE(at + 12);
      const data = buf.subarray(offset, offset + comp);
      out.set(tag, comp < orig ? zlib.inflateSync(data) : data);
    }
    return out;
  }
  if (sig !== "\x00\x01\x00\x00" && sig !== "OTTO" && sig !== "true") return out;
  const n = buf.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    const tag = buf.toString("latin1", at, at + 4);
    const offset = buf.readUInt32BE(at + 8);
    const length = buf.readUInt32BE(at + 12);
    out.set(tag, buf.subarray(offset, offset + length));
  }
  return out;
}

/** A string from the `name` table: Windows English (UTF-16BE) first, then Mac Roman. */
function nameString(name: Buffer, ids: number[]): string | undefined {
  const count = name.readUInt16BE(2);
  const strings = name.readUInt16BE(4);
  for (const id of ids) {
    let mac: string | undefined;
    for (let i = 0; i < count; i++) {
      const at = 6 + i * 12;
      const platform = name.readUInt16BE(at);
      const lang = name.readUInt16BE(at + 4);
      if (name.readUInt16BE(at + 6) !== id) continue;
      const len = name.readUInt16BE(at + 8);
      const off = strings + name.readUInt16BE(at + 10);
      const raw = name.subarray(off, off + len);
      if (platform === 3 && (lang === 0x409 || lang === 0)) {
        let s = "";
        for (let j = 0; j + 1 < raw.length; j += 2) s += String.fromCharCode(raw.readUInt16BE(j));
        if (s.trim()) return s.trim();
      }
      if (platform === 1 && !mac) mac = raw.toString("latin1").trim();
    }
    if (mac) return mac;
  }
  return undefined;
}

/** Family, weight and italic of a font file, from its name and OS/2 tables (empty for WOFF2). */
export function readFontInfo(buf: Buffer): FontInfo {
  try {
    const t = tables(buf);
    const info: FontInfo = {};
    const name = t.get("name");
    if (name) info.family = nameString(name, [16, 1]);
    const os2 = t.get("OS/2");
    if (os2 && os2.length >= 64) {
      info.weight = String(os2.readUInt16BE(4));
      info.italic = (os2.readUInt16BE(62) & 1) === 1;
    }
    const fvar = t.get("fvar");
    if (fvar && fvar.length >= 16) {
      // A variable font: report the weight axis range when it has one.
      const axesOffset = fvar.readUInt16BE(4);
      const axisCount = fvar.readUInt16BE(8);
      const axisSize = fvar.readUInt16BE(10);
      for (let i = 0; i < axisCount; i++) {
        const at = axesOffset + i * axisSize;
        if (fvar.toString("latin1", at, at + 4) !== "wght") continue;
        const min = Math.round(fvar.readInt32BE(at + 4) / 65536);
        const max = Math.round(fvar.readInt32BE(at + 12) / 65536);
        info.weight = `${min} ${max}`;
      }
    }
    return info;
  } catch {
    return {};
  }
}

const WEIGHT_WORDS: [RegExp, number][] = [[/thin|hairline/i, 100], [/extra.?light|ultra.?light/i, 200], [/light/i, 300], [/medium/i, 500], [/semi.?bold|demi.?bold/i, 600], [/extra.?bold|ultra.?bold/i, 800], [/black|heavy/i, 900], [/bold/i, 700]];

/** A best guess from a file name such as "Brand Sans-BoldItalic.woff2". */
function infoFromFileName(file: string): Required<FontInfo> {
  const base = path.basename(file, path.extname(file));
  const [head, tail = ""] = base.split(/[-_](?=[^-_]*$)/);
  // Only a suffix made of style words ("Bold", "SemiBoldItalic", "Regular") is a style.
  const isStyle = /^(thin|hairline|extra|ultra|light|regular|book|normal|medium|semi|demi|bold|black|heavy|italic|oblique|\d+)+$/i.test(tail);
  const familyPart = isStyle ? head : base;
  const stylePart = isStyle ? tail : "";
  const style = stylePart || base;
  const weight = WEIGHT_WORDS.find(([re]) => re.test(style))?.[1] ?? 400;
  const family = (stylePart ? familyPart : base).replace(/[-_]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim();
  return { family, weight: String(weight), italic: /italic|oblique/i.test(style) };
}

function readManifest(dir: string): Record<string, { family?: string }> {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, MANIFEST), "utf8"));
  } catch {
    return {};
  }
}

/** Fonts in the workspace's fonts folder (files can also be dropped there directly). */
export function listUserFonts(dir: string): UserFont[] {
  if (!fs.existsSync(dir)) return [];
  const manifest = readManifest(dir);
  const fonts: UserFont[] = [];
  for (const name of fs.readdirSync(dir).sort()) {
    if (!FONT_EXTS.has(path.extname(name).toLowerCase())) continue;
    const file = path.join(dir, name);
    const parsed = readFontInfo(fs.readFileSync(file));
    const guess = infoFromFileName(file);
    fonts.push({
      family: manifest[name]?.family ?? parsed.family ?? guess.family,
      file,
      weight: parsed.weight ?? guess.weight,
      italic: parsed.italic ?? guess.italic,
    });
  }
  return fonts;
}

/** Copy a font file into the workspace's fonts folder. `family` overrides the name read from the file. */
export function importUserFont(dir: string, source: string, family?: string): UserFont {
  const ext = path.extname(source).toLowerCase();
  if (!FONT_EXTS.has(ext)) throw new EditError("UNSUPPORTED_MEDIA", `${path.basename(source)} is not a font (use .ttf, .otf, .woff or .woff2)`);
  if (!fs.existsSync(source)) throw new EditError("MEDIA_NOT_FOUND", `No file at ${source}`);
  const data = fs.readFileSync(source);
  const parsed = readFontInfo(data);
  if (ext !== ".woff2" && !parsed.family && !family) throw new EditError("UNSUPPORTED_MEDIA", `${path.basename(source)} does not look like a font file`);
  fs.mkdirSync(dir, { recursive: true });
  // Reuse an identical file already imported; otherwise pick a free name.
  const base = path.basename(source, ext);
  let name = `${base}${ext}`;
  for (let i = 2; fs.existsSync(path.join(dir, name)); i++) {
    if (fs.readFileSync(path.join(dir, name)).equals(data)) break;
    name = `${base} ${i}${ext}`;
  }
  const file = path.join(dir, name);
  if (!fs.existsSync(file)) fs.writeFileSync(file, data);
  if (family?.trim()) {
    const manifest = readManifest(dir);
    manifest[name] = { family: family.trim() };
    fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
  }
  return listUserFonts(dir).find((f) => f.file === file)!;
}

/** Remove every file of an imported font family. Returns the files removed. */
export function removeUserFont(dir: string, family: string): string[] {
  const files = listUserFonts(dir).filter((f) => f.family === family).map((f) => f.file);
  if (!files.length) throw new EditError("INVALID_ARGUMENT", `No imported font named "${family}"`);
  const manifest = readManifest(dir);
  for (const file of files) {
    fs.rmSync(file, { force: true });
    delete manifest[path.basename(file)];
  }
  if (fs.existsSync(path.join(dir, MANIFEST))) fs.writeFileSync(path.join(dir, MANIFEST), JSON.stringify(manifest, null, 2));
  return files;
}
