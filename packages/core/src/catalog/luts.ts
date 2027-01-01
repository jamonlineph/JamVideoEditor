import type { CatalogItem } from "./types.js";

export interface LutData {
  vendor: string;
  logCurve: string;
  gamut: string;
  output: "Rec.709";
}

const LUTS: [string, string, string, string, string][] = [
  ["apple_log_to_rec709", "Apple Log → Rec.709", "Apple", "Apple Log", "Rec.2020"],
  ["apple_log_2_to_rec709", "Apple Log 2 → Rec.709", "Apple", "Apple Log 2", "Apple Wide Gamut"],
  ["sony_slog2_sgamut_to_rec709", "Sony S-Log2 / S-Gamut → Rec.709", "Sony", "S-Log2", "S-Gamut"],
  ["sony_slog2_sgamut3_to_rec709", "Sony S-Log2 / S-Gamut3 → Rec.709", "Sony", "S-Log2", "S-Gamut3"],
  ["sony_slog2_sgamut3cine_to_rec709", "Sony S-Log2 / S-Gamut3.Cine → Rec.709", "Sony", "S-Log2", "S-Gamut3.Cine"],
  ["sony_slog3_sgamut3_to_rec709", "Sony S-Log3 / S-Gamut3 → Rec.709", "Sony", "S-Log3", "S-Gamut3"],
  ["sony_slog3_sgamut3cine_to_rec709", "Sony S-Log3 / S-Gamut3.Cine → Rec.709", "Sony", "S-Log3", "S-Gamut3.Cine"],
  ["canon_clog_to_rec709", "Canon C-Log → Rec.709", "Canon", "C-Log", "Cinema Gamut"],
  ["canon_clog2_to_rec709", "Canon C-Log2 → Rec.709", "Canon", "C-Log2", "Cinema Gamut"],
  ["canon_clog3_to_rec709", "Canon C-Log3 → Rec.709", "Canon", "C-Log3", "Cinema Gamut"],
  ["dji_dlog_to_rec709", "DJI D-Log → Rec.709", "DJI", "D-Log", "D-Gamut"],
  ["dji_dlogm_to_rec709", "DJI D-Log M → Rec.709", "DJI", "D-Log M", "D-Gamut"],
  ["fuji_flog_to_rec709", "Fujifilm F-Log → Rec.709", "Fujifilm", "F-Log", "F-Gamut"],
  ["fuji_flog2_to_rec709", "Fujifilm F-Log2 → Rec.709", "Fujifilm", "F-Log2", "F-Gamut"],
  ["panasonic_vlog_to_rec709", "Panasonic V-Log → Rec.709", "Panasonic", "V-Log", "V-Gamut"],
  ["panasonic_vlogl_to_rec709", "Panasonic V-Log L → Rec.709", "Panasonic", "V-Log L", "V-Gamut"],
];

export const LUTS_CATALOG: CatalogItem<LutData>[] = [
  ...LUTS.map(([id, name, vendor, logCurve, gamut]) => ({ id, name, category: vendor.toLowerCase(), data: { vendor, logCurve, gamut, output: "Rec.709" as const } })),
  { id: "custom", name: "Custom .cube", category: "custom", description: "Pass cubePath with an absolute path to a .cube file", data: { vendor: "custom", logCurve: "custom", gamut: "custom", output: "Rec.709" } },
];
