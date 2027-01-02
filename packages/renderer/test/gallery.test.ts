import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error build scripts without types
import { allLooks, approvedFile, compare, openGallery, sameLook } from "../../../scripts/gallery/looks.mjs";
// @ts-expect-error build scripts without types
import { decodePng, difference, encodePng, halve, strip } from "../../../scripts/gallery/png.mjs";

interface Picture { width: number; height: number; data: Buffer }
interface Look { key: string; kind: string; item: { id: string }; group: string; times: number[]; source: string }

describe("gallery pictures", () => {
  const picture = (width: number, height: number, at: (i: number) => number): Picture => ({ width, height, data: Buffer.from(Array.from({ length: width * height * 3 }, (_, i) => at(i) & 255)) });

  it("reads back the PNGs it writes", () => {
    const p = picture(7, 5, (i) => i * 37 + (i >> 3) * 11);
    expect(decodePng(encodePng(p))).toEqual(p);
  });

  it("halves, joins and measures pictures", () => {
    const flat = picture(4, 2, () => 100);
    expect(halve(flat)).toEqual(picture(2, 1, () => 100));
    expect(strip([picture(1, 2, () => 1), picture(1, 2, () => 2)]).data).toEqual(Buffer.from([1, 1, 1, 2, 2, 2, 1, 1, 1, 2, 2, 2]));
    expect(difference(flat, flat)).toEqual({ mean: 0, share: 0 });
    expect(difference(flat, picture(4, 2, (i) => (i < 3 ? 140 : 100)))).toEqual({ mean: 5, share: 0.125 });
    expect(difference(flat, picture(2, 2, () => 100)).share).toBe(1);
  });
});

/**
 * Every look in the catalog against its approved picture. After a change you meant to make, look at the sheets
 * from `npm run gallery`, then run `npm run gallery:approve` and commit the new pictures.
 */
describe("approved pictures", () => {
  const looks = allLooks() as Look[];
  let gallery: { draw(look: Look): Promise<{ small: Picture }>; plain(like: Look): Promise<Picture>; dispose(): void };
  beforeAll(async () => {
    gallery = await openGallery();
  });
  afterAll(() => gallery?.dispose());

  const kinds = [...new Set(looks.map((l) => l.kind))];
  it.each(kinds)("%s", { timeout: 120_000 }, async (kind) => {
    const wrong: string[] = [];
    for (const look of looks.filter((l) => l.kind === kind)) {
      const { small } = await gallery.draw(look);
      const problem = compare(look, small) as string | null;
      if (problem) wrong.push(`${look.key} ${problem}`);
    }
    expect(wrong).toEqual([]);
  });

  it("starts every transition on the first clip and ends it on the second", { timeout: 120_000 }, async () => {
    const ends = (look: Look) => gallery.draw({ ...look, times: [1.5005, 2.4995] });
    const transitions = looks.filter((l) => l.kind === "transitions");
    const { small: clips } = await ends(transitions.find((l) => l.item.id === "dissolve")!);
    const wrong: string[] = [];
    for (const look of transitions) if (!sameLook(difference(clips, (await ends(look)).small))) wrong.push(look.key);
    expect(wrong).toEqual([]);
  });

  it("draws the first text after starting with its own font", async () => {
    const fresh = await openGallery();
    try {
      const look = looks.find((l) => l.key === "textPresets/caption_small")!;
      expect(compare(look, (await fresh.draw(look)).small)).toBeNull();
    } finally {
      fresh.dispose();
    }
  });

  it("shows every look in its picture, so one that stops working cannot pass", { timeout: 120_000 }, async () => {
    const fs = await import("node:fs");
    const plain = new Map<string, Picture>();
    const empty: string[] = [];
    for (const look of looks) {
      const moments = `${look.source} ${look.times.join()}`;
      if (!plain.has(moments)) plain.set(moments, await gallery.plain(look));
      if (sameLook(difference(decodePng(fs.readFileSync(approvedFile(look))), plain.get(moments)))) empty.push(look.key);
    }
    expect(empty).toEqual([]);
  });
});
