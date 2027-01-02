// Draws every look in the catalog on sheets you can look at, in release/gallery (run `npm run build` first).
//
//   npm run gallery                     draw the sheets and say which looks differ from the approved pictures
//   npm run gallery -- zoom             only looks whose name contains "zoom"
//   npm run gallery:approve             make today's pictures the approved ones (they show up in the pull request)
//   npm run gallery:approve -- zoom     approve only those
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { APPROVED, allLooks, approvedFile, compare, openGallery, slowLooks } from "./gallery/looks.mjs";
import { encodePng } from "./gallery/png.mjs";

const args = process.argv.slice(2);
const approve = args.includes("--approve");
const only = args.find((a) => !a.startsWith("--"));
const out = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "release", "gallery");

const looks = allLooks().filter((l) => !only || l.key.includes(only));
if (!looks.length) throw new Error(`No look matches "${only}"`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, "tiles"), { recursive: true });

const gallery = await openGallery();
const wrong = [];
const sheets = new Map();
let approved = 0;
try {
  const { renderer } = await gallery.host.render.ping();
  const hasGpu = !/swiftshader|llvmpipe|software/i.test(renderer);
  for (const look of looks) {
    const { large, small } = await gallery.draw(look);
    const problem = compare(look, small);
    if (problem && approve) {
      fs.mkdirSync(path.dirname(approvedFile(look)), { recursive: true });
      fs.writeFileSync(approvedFile(look), encodePng(small));
      approved++;
    } else if (problem) wrong.push(`${look.key} ${problem}`);
    const tile = path.join(out, "tiles", `${look.key.replace("/", "-")}.png`);
    fs.writeFileSync(tile, encodePng(large));
    const sheet = sheets.get(look.group) ?? sheets.set(look.group, { width: large.width, height: large.height, tiles: [] }).get(look.group);
    sheet.tiles.push({ path: tile, label: `${look.item.name}${problem && !approve ? "  (changed)" : ""}` });
  }
  for (const [name, s] of sheets) {
    await gallery.host.render.composeSheet({ tiles: s.tiles, columns: Math.min(s.tiles.length, s.width > s.height * 2 ? 2 : 4), tileWidth: s.width, tileHeight: s.height, output: path.join(out, `${name}.jpg`) });
  }
  fs.rmSync(path.join(out, "tiles"), { recursive: true });

  // How long each look that is drawn on a clip takes, without the clip itself.
  const timed = looks.filter((l) => ["effects", "transitions", "filters", "passes", "textMotion", "textLooks", "textAnimations", "textPresets", "captionStyles"].includes(l.kind));
  const plain = timed.length ? await gallery.time(null) : 0;
  const times = [];
  for (const look of timed) times.push({ key: look.key, ms: Math.max(0, (await gallery.time(look)) - plain) });
  times.sort((a, b) => b.ms - a.ms);
  fs.writeFileSync(path.join(out, "times.txt"), `Drawn with: ${renderer}\n${hasGpu ? "" : "No GPU here, so only compare these times with each other.\n"}\n${times.map((t) => `${t.ms.toFixed(1).padStart(8)} ms  ${t.key}`).join("\n")}\n`);
  for (const w of slowLooks(times, hasGpu)) console.log(`${process.env.GITHUB_ACTIONS ? "::warning title=Slow look::" : "slow: "}${w}`);
} finally {
  gallery.dispose();
}

// Approved pictures of looks that no longer exist.
const known = new Set(allLooks().map(approvedFile));
for (const f of fs.existsSync(APPROVED) ? fs.readdirSync(APPROVED, { recursive: true }) : []) {
  const file = path.join(APPROVED, String(f));
  if (!file.endsWith(".png") || known.has(file)) continue;
  if (approve) fs.rmSync(file);
  else wrong.push(`${path.relative(APPROVED, file)} is an approved picture of a look that does not exist`);
}

console.log(`${looks.length} looks on ${sheets.size} sheets in ${path.relative(process.cwd(), out) || out}`);
if (approve) console.log(`${approved} approved pictures written to ${path.relative(process.cwd(), APPROVED)}. Look at them before you commit.`);
for (const w of wrong) console.error(w);
if (wrong.length) {
  console.error(`\n${wrong.length} looks need checking. If the change is meant, run: npm run gallery:approve`);
  process.exitCode = 1;
}
