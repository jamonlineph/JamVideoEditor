import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { importUserFont, listUserFonts, readFontInfo, removeUserFont } from "../src/index.js";
import { ROOT, tempWorkspace } from "./media.js";

/** A minimal sfnt (TrueType) file with name, OS/2 and optionally fvar tables. */
function fakeFont(opts: { family: string; weight: number; italic?: boolean; wghtRange?: [number, number] }): Buffer {
  const utf16 = (s: string) => {
    const b = Buffer.alloc(s.length * 2);
    for (let i = 0; i < s.length; i++) b.writeUInt16BE(s.charCodeAt(i), i * 2);
    return b;
  };
  const fam = utf16(opts.family);
  const name = Buffer.alloc(6 + 12 + fam.length);
  name.writeUInt16BE(0, 0);
  name.writeUInt16BE(1, 2);
  name.writeUInt16BE(18, 4);
  name.writeUInt16BE(3, 6); // Windows
  name.writeUInt16BE(1, 8);
  name.writeUInt16BE(0x409, 10);
  name.writeUInt16BE(1, 12); // family
  name.writeUInt16BE(fam.length, 14);
  name.writeUInt16BE(0, 16);
  fam.copy(name, 18);
  const os2 = Buffer.alloc(78);
  os2.writeUInt16BE(opts.weight, 4);
  os2.writeUInt16BE(opts.italic ? 1 : 0, 62);
  const tables: [string, Buffer][] = [["OS/2", os2], ["name", name]];
  if (opts.wghtRange) {
    const fvar = Buffer.alloc(16 + 20);
    fvar.writeUInt16BE(16, 4);
    fvar.writeUInt16BE(1, 8);
    fvar.writeUInt16BE(20, 10);
    fvar.write("wght", 16, "latin1");
    fvar.writeInt32BE(opts.wghtRange[0] * 65536, 20);
    fvar.writeInt32BE(400 * 65536, 24);
    fvar.writeInt32BE(opts.wghtRange[1] * 65536, 28);
    tables.push(["fvar", fvar]);
  }
  const header = Buffer.alloc(12 + tables.length * 16);
  header.writeUInt32BE(0x00010000, 0);
  header.writeUInt16BE(tables.length, 4);
  let offset = header.length;
  tables.forEach(([tag, data], i) => {
    header.write(tag, 12 + i * 16, "latin1");
    header.writeUInt32BE(offset, 12 + i * 16 + 8);
    header.writeUInt32BE(data.length, 12 + i * 16 + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...tables.map(([, d]) => d)]);
}

describe("imported fonts", () => {
  it("reads family, weight, italic and variable weight ranges", () => {
    expect(readFontInfo(fakeFont({ family: "Brand Sans", weight: 700, italic: true }))).toEqual({ family: "Brand Sans", weight: "700", italic: true });
    expect(readFontInfo(fakeFont({ family: "Flex", weight: 400, wghtRange: [100, 900] })).weight).toBe("100 900");
    expect(readFontInfo(Buffer.from("not a font"))).toEqual({});
  });

  it("imports, lists and removes fonts in the workspace folder", () => {
    const ws = tempWorkspace("fonts");
    const dir = path.join(ws, "fonts");
    const src = path.join(ws, "BrandSans-Bold.ttf");
    fs.writeFileSync(src, fakeFont({ family: "Brand Sans", weight: 700 }));
    const font = importUserFont(dir, src);
    expect(font).toMatchObject({ family: "Brand Sans", weight: "700", italic: false });
    expect(fs.existsSync(font.file)).toBe(true);
    // The same file again is not copied twice.
    expect(importUserFont(dir, src).file).toBe(font.file);
    // WOFF2 files take their family from the file name, or from the name given.
    const woff2 = path.join(ROOT, "packages/renderer/fonts/bebas-neue.woff2");
    expect(importUserFont(dir, woff2).family).toBe("bebas neue");
    expect(importUserFont(dir, woff2, "Brand Display").family).toBe("Brand Display");
    expect(listUserFonts(dir).map((f) => f.family).sort()).toEqual(["Brand Display", "Brand Sans"]);
    expect(() => importUserFont(dir, path.join(ws, "missing.ttf"))).toThrow(/No file/);
    expect(() => importUserFont(dir, path.join(ROOT, "package.json"))).toThrow(/not a font/);
    expect(removeUserFont(dir, "Brand Sans")).toHaveLength(1);
    expect(listUserFonts(dir).map((f) => f.family)).toEqual(["Brand Display"]);
  });
});
