import type { ColorGrade, ColorSettings, CurvePoint, EffectInstance } from "../schema.js";
import type { CatalogExtras, CatalogItem } from "./types.js";

type G = Partial<ColorGrade>;
type Wheels = Partial<ColorSettings["wheels"]>;
type Curves = Partial<ColorSettings["curves"]>;

/** Everything here is at full intensity; less intensity moves each value toward changing nothing. */
export interface FilterData {
  grade: G;
  /** Split toning: added to the person's own color wheels. */
  wheels?: Wheels;
  /** Applied before the person's own curves. */
  curves?: Curves;
  /** Effects drawn with the look, such as grain or a glow. */
  effects?: Pick<EffectInstance, "effectId" | "params" | "intensity">[];
  /** The intensity it starts at; 100 when left out. */
  intensity?: number;
}

/** Original filter looks, expressed as grade offsets (applied at the filter's intensity). */
const FILTERS: [string, string, string, G, CatalogExtras?][] = [
  ["vivid", "Vivid", "color", { saturation: 25, vibrance: 20, contrast: 10 }, { group: "Vivid", aliases: ["Vibrant"] }],
  ["warm", "Warm", "color", { temperature: 30, tint: 5, vibrance: 10 }],
  ["cool", "Cool", "color", { temperature: -30, tint: -5 }],
  ["golden_hour", "Golden Hour", "color", { temperature: 40, highlights: -10, shadows: 10, saturation: 10 }],
  ["teal_orange", "Teal & Orange", "cinematic", { temperature: 10, contrast: 15, saturation: 10, shadows: -5 }],
  ["moody", "Moody", "cinematic", { exposure: -10, contrast: 20, saturation: -20, blacks: -15 }],
  ["film_fade", "Film Fade", "cinematic", { fade: 30, contrast: -10, saturation: -10 }, { group: "Film", aliases: ["Fade"] }],
  ["noir", "Noir", "mono", { saturation: -100, contrast: 30, clarity: 15 }, { group: "Black & White", aliases: ["Ink"], tags: ["black and white"] }],
  ["silver", "Silver", "mono", { saturation: -100, contrast: 10, fade: 15 }, { group: "Black & White", tags: ["black and white"] }],
  ["sepia", "Sepia", "mono", { saturation: -70, temperature: 45, fade: 10 }],
  ["bright_airy", "Bright & Airy", "light", { exposure: 15, highlights: -15, shadows: 25, saturation: -5 }],
  ["pastel", "Pastel", "light", { saturation: -25, fade: 20, brightness: 10 }],
  ["punchy", "Punchy", "color", { contrast: 30, clarity: 20, vibrance: 15 }],
  ["matte", "Matte", "cinematic", { fade: 25, blacks: 15, contrast: -5 }],
  ["crisp", "Crisp", "detail", { clarity: 35, contrast: 10, whites: 10 }, { group: "Natural" }],
  ["sunset", "Sunset", "color", { temperature: 35, tint: 15, saturation: 15 }, { group: "Warm" }],
  ["forest", "Forest", "color", { temperature: -10, tint: -20, saturation: 10 }],
  ["night", "Night", "cinematic", { temperature: -35, exposure: -15, contrast: 15 }],
  ["vintage", "Vintage", "retro", { fade: 20, temperature: 20, saturation: -15, contrast: -10 }, { group: "Film" }],
  ["polaroid", "Instant", "retro", { fade: 15, temperature: 15, tint: 10, highlights: -10 }],
  ["vibrant_food", "Food", "subject", { saturation: 20, temperature: 15, clarity: 10 }],
  ["portrait_soft", "Soft Portrait", "subject", { clarity: -20, highlights: -10, temperature: 8 }],
  ["urban", "Urban", "cinematic", { saturation: -30, contrast: 25, clarity: 20 }],
  ["dream", "Dream", "light", { clarity: -30, exposure: 10, fade: 10 }],
];

const wheel = (hue: number, intensity: number) => ({ hue, intensity });
/** A tone curve through the given points, as [in, out] pairs; the ends stay at black and white unless given. */
const curve = (...points: [number, number][]): CurvePoint[] =>
  [...(points[0][0] > 0 ? [[0, 0]] : []), ...points, ...(points.at(-1)![0] < 1 ? [[1, 1]] : [])].map(([x, y]) => ({ x, y }));
const grain = (amount: number, size: number): NonNullable<FilterData["effects"]>[number] => ({ effectId: "film_grain", intensity: 100, params: { amount, size } });
const glow = (threshold: number, radius: number, intensity: number): NonNullable<FilterData["effects"]>[number] => ({ effectId: "glow", intensity, params: { threshold, radius } });
const BW: CatalogExtras = { tags: ["black and white", "mono"] };

/** Looks with split toning, curves and effects. They start at half intensity, so the slider goes both ways. */
const LOOKS: Record<string, [string, string, FilterData, CatalogExtras?][]> = {
  Natural: [
    ["simple", "Simple", { grade: { contrast: 14, vibrance: 30, highlights: -8 } }],
    ["subtle", "Subtle", { grade: { contrast: 7, vibrance: 15, highlights: -4 } }],
    ["light", "Light", { grade: { exposure: 16, highlights: -14, shadows: 14, whites: 8 } }],
    ["fresh", "Fresh", { grade: { exposure: 12, temperature: -10, tint: -14, clarity: 35, vibrance: 25, highlights: -8 } }],
    ["simple_warm", "Simple warm", { grade: { contrast: 14, vibrance: 28, highlights: -8, temperature: 34, tint: 4 } }],
    ["simple_cool", "Simple cool", { grade: { contrast: 14, vibrance: 28, highlights: -8, temperature: -34 } }],
  ],
  Warm: [
    ["toasty", "Toasty", { grade: { contrast: 12, temperature: 24, shadows: -6 }, wheels: { midtones: wheel(32, 55), shadows: wheel(20, 20) } }],
    ["latte", "Latte", { grade: { saturation: -38, contrast: -8, temperature: 18, fade: 22 }, wheels: { shadows: wheel(24, 34), highlights: wheel(40, 26) } }],
    ["honey", "Honey", { grade: { temperature: 30, highlights: -12, vibrance: 24 }, wheels: { highlights: wheel(46, 60), midtones: wheel(38, 18) } }],
    ["butter", "Butter", { grade: { exposure: 10, contrast: -18, temperature: 10, saturation: -10 }, wheels: { highlights: wheel(54, 55), midtones: wheel(50, 16) } }],
    ["amber", "Amber", { grade: { temperature: 62, tint: 12, exposure: -8, contrast: 18, saturation: 12 }, wheels: { midtones: wheel(26, 42), shadows: wheel(16, 30) } }],
    ["summer", "Summer", { grade: { exposure: 14, temperature: 32, saturation: 24, vibrance: 20, contrast: 10, highlights: -12 } }],
    ["vintage_warm", "Vintage warm", { grade: { fade: 36, temperature: 52, saturation: -24, contrast: -12 }, wheels: { shadows: wheel(8, 26) } }],
  ],
  Cool: [
    ["frosty", "Frosty", { grade: { exposure: 10, temperature: -34, saturation: -24, contrast: 12 }, wheels: { highlights: wheel(200, 52) } }],
    ["indigo", "Indigo", { grade: { temperature: -28, contrast: 14, saturation: -8 }, wheels: { shadows: wheel(250, 72), midtones: wheel(238, 26) } }],
    ["denim", "Denim", { grade: { contrast: -22, saturation: -34, temperature: -24, fade: 18 }, wheels: { shadows: wheel(214, 42), midtones: wheel(210, 22) } }],
    ["blue_hour", "BlueHour", { grade: { temperature: -36, exposure: -6, contrast: 10, tint: 8 }, wheels: { shadows: wheel(226, 75), highlights: wheel(28, 18) } }, { aliases: ["Blue hour"] }],
    ["boost_cool", "Boost cool", { grade: { contrast: 38, saturation: 30, temperature: -36 } }],
    ["fade_cool", "Fade cool", { grade: { fade: 52, contrast: -6, saturation: -18, temperature: -32 }, wheels: { shadows: wheel(208, 30) } }],
  ],
  Film: [
    ["cinematic", "Cinematic", { grade: { contrast: 8, saturation: -6, highlights: -10 }, wheels: { shadows: wheel(194, 42), highlights: wheel(32, 36) }, curves: { luma: curve([0.25, 0.2], [0.75, 0.79]) } }],
    ["disposable", "Disposable", { grade: { exposure: 8, contrast: 22, saturation: 14 }, wheels: { shadows: wheel(140, 50), highlights: wheel(38, 42) }, curves: { luma: curve([0, 0.06], [0.5, 0.52], [0.9, 0.97]) }, effects: [grain(14, 1.6)] }],
    ["antique", "Antique", { grade: { saturation: -72, fade: 60, contrast: -10 }, wheels: { shadows: wheel(26, 30), midtones: wheel(34, 32), highlights: wheel(46, 28) } }],
    ["grainy", "Grainy", { grade: { contrast: 16, saturation: -18, temperature: 8 }, curves: { luma: curve([0, 0.05], [0.5, 0.49], [1, 0.95]) }, effects: [grain(36, 1.8)] }],
    ["wash", "Wash", { grade: { exposure: 14, contrast: -26, saturation: -32, shadows: 24, fade: 26 }, wheels: { midtones: wheel(340, 10), highlights: wheel(44, 16) } }],
  ],
  Vivid: [
    ["boost", "Boost", { grade: { contrast: 36, vibrance: 46, clarity: 10 } }],
    ["lively", "Lively", { grade: { exposure: 12, saturation: 32, vibrance: 36, contrast: 12, temperature: 6 } }],
    ["hyper", "Hyper", { grade: { saturation: 64, vibrance: 40, contrast: 46, clarity: 30 } }],
    ["euphoria", "Euphoria", { grade: { saturation: 22, contrast: 16 }, wheels: { shadows: wheel(274, 85), midtones: wheel(300, 26), highlights: wheel(182, 46) }, effects: [glow(88, 45, 45)] }],
  ],
  "Black & White": [
    ["graphite", "Graphite", { grade: { saturation: -100, contrast: -14, fade: 46 }, intensity: 100 }, BW],
    ["greyscale", "Greyscale", { grade: { saturation: -100 }, intensity: 100 }, { ...BW, aliases: ["Grayscale"] }],
    ["classic", "Classic", { grade: { saturation: -100, contrast: 18, highlights: -6 }, intensity: 100 }, BW],
    ["tokyo", "Tokyo", { grade: { saturation: -100, contrast: 20, clarity: 24 }, curves: { luma: curve([0.07, 0.03], [0.25, 0.24], [0.7, 0.8]) }, intensity: 100 }, BW],
  ],
  "City looks": [
    ["oslo", "Oslo", { grade: { exposure: 18, shadows: 16, highlights: -16, saturation: -10, temperature: -8, whites: 10 } }],
    ["paris", "Paris", { grade: { exposure: 12, clarity: -40, contrast: -10, highlights: -8, tint: 8, temperature: 8 }, effects: [glow(88, 40, 35)] }],
    ["jakarta", "Jakarta", { grade: { temperature: 34, contrast: 28, clarity: 24, vibrance: 22, highlights: -8 } }],
  ],
};

export const FILTERS_CATALOG: CatalogItem<FilterData>[] = [
  { id: "none", name: "None", category: "basic", data: { grade: {} } },
  ...Object.entries(LOOKS).flatMap(([group, looks]) => looks.map(([id, name, data, extras]) => ({ id, name, category: group, ...extras, data: { intensity: 50, ...data } }))),
  ...FILTERS.map(([id, name, category, grade, extras]) => ({ id, name, category, ...extras, data: { grade } })),
];

/** The intensity a filter starts at when none is given. */
export const filterIntensity = (id: string): number => FILTERS_CATALOG.find((f) => f.id === id)?.data.intensity ?? 100;
