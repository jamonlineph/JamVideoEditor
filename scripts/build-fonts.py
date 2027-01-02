"""Rebuilds the bundled fonts from a checkout of https://github.com/google/fonts.

    pip install fonttools brotli
    python3 scripts/build-fonts.py <checkout>

Only needed to add a font: put it in FAMILIES and run this. It writes the WOFF2 files and licences in
packages/renderer/fonts, fonts.css there, packages/core/src/catalog/bundledFonts.ts and the table in docs/ASSETS.md. It stops if a font's
licence is not the SIL OFL or Apache 2.0, or if its licence does not allow the change it needs.
"""
import json, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packages/renderer/fonts"

# Group -> families. A "/" means its italics are included too.
FAMILIES = {
    "sans": "Roboto/, Nunito Sans, Jost/, Montserrat/, Poppins/, Lato, Open Sans, Raleway, Oswald, Rubik, Work Sans, Manrope, Outfit, Nunito, Quicksand, Josefin Sans, Barlow Condensed, Space Grotesk, Syne, Urbanist, Lexend, Figtree",
    "serif": "Gelasio/, Libre Baskerville/, Bodoni Moda, Playfair Display/, Lora/, Cormorant Garamond, EB Garamond, Cinzel, Abril Fatface, DM Serif Display, Prata, Yeseva One",
    "slab": "Roboto Slab, Zilla Slab, Alfa Slab One, Ultra",
    "display": "Anton, Archivo Black, Bowlby One, Passion One, Righteous, Bungee, Titan One, Fredoka, Lilita One, Black Ops One, Russo One, Staatliches, Teko, Unbounded, Rammetto One, Baloo 2, Chango, Modak",
    "comic": "Comic Neue, Bangers, Luckiest Guy, Knewave, Sniglet",
    "handwritten": "Permanent Marker, Caveat, Kalam, Patrick Hand, Shadows Into Light, Indie Flower, Gloria Hallelujah, Covered By Your Grace, Rock Salt, Amatic SC, Reenie Beanie, Caveat Brush",
    "script": "Pacifico, Lobster, Dancing Script, Great Vibes, Sacramento, Satisfy, Yellowtail, Parisienne, Kaushan Script",
    "mono": "JetBrains Mono, Cousine, Courier Prime, Special Elite, Cutive Mono, Space Mono",
    "retro": "VT323, Press Start 2P, Audiowide, Orbitron, Limelight, Shrikhand, Bungee Shade, Monoton, Silkscreen",
    "blackletter": "UnifrakturMaguntia, Pirata One, New Rocker, Grenze Gotisch",
    "seasonal": "Mountains of Christmas, Creepster, Nosifer, Butcherman, Eater, Emilys Candy, Henny Penny, Cherry Bomb One",
    "languages": "Noto Sans JP, GFS Didot",
}

# Added by hand before this script existed: see packages/renderer/fonts/README.txt.
FIRST = [
    ("Bebas Neue", "Ryoichi Tsunekawa", "[google/fonts](https://github.com/google/fonts/tree/main/ofl/bebasneue)"),
    ("IBM Plex Mono", "Mike Abbink, Bold Monday", "[IBM/plex](https://github.com/IBM/plex)"),
    ("Inter", "Rasmus Andersson", "[google/fonts](https://github.com/google/fonts/tree/main/ofl/inter)"),
    ("Source Serif 4", "Frank Grießhammer", "[google/fonts](https://github.com/google/fonts/tree/main/ofl/sourceserif4)"),
]


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def plan(repo, family):
    """What to take for a family: its files, weights and the axes to fix."""
    folder = re.sub(r"[^a-z0-9]", "", family.lower())
    for licence in ("ofl", "apache"):
        meta = Path(repo, licence, folder, "METADATA.pb")
        if meta.exists():
            break
    else:
        sys.exit(f"{family}: not found in the checkout")
    text = meta.read_text()
    kind = re.search(r'^license: "(\w+)"', text, re.M)[1]
    if kind not in ("OFL", "APACHE2"):
        sys.exit(f"{family}: licence {kind} is not allowed")
    if re.search(r'^name: "(.+)"', text, re.M)[1] != family:
        sys.exit(f"{family}: the checkout calls it something else")
    fonts = [dict(re.findall(r'(\w+): "?([^"\n]+)"?', block)) for block in re.findall(r"^fonts \{(.*?)^\}", text, re.M | re.S)]
    axes = {t: (float(a), float(b)) for t, a, b in re.findall(r'axes \{\s*tag: "(\w+)"\s*min_value: ([\d.-]+)\s*max_value: ([\d.-]+)', text)}
    return {"family": family, "folder": meta.parent, "licence": kind, "designer": re.search(r'^designer: "(.*)"', text, re.M)[1], "fonts": fonts, "axes": axes, "slug": re.sub(r"[^a-z0-9]+", "-", family.lower()).strip("-")}


def build(job):
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer

    source, target, pin = job
    font = TTFont(source, recalcTimestamp=False)
    if pin:
        font = instancer.instantiateVariableFont(font, {tag: None for tag in pin})
    font.flavor = "woff2"
    font.save(target)
    cmap = font.getBestCmap()
    return source, all(ord(c) in cmap for c in "ΑΩαωά"), all(ord(c) in cmap for c in "АЯая"), ord("あ") in cmap


def main(repo):
    names = [(group, f.strip().rstrip("/"), f.strip().endswith("/")) for group, list_ in FAMILIES.items() for f in list_.split(",")]
    folders = [re.sub(r"[^a-z0-9]", "", family.lower()) for _, family, _ in names]
    git(repo, "sparse-checkout", "set", "--no-cone", *[f"/{l}/{f}/" for f in folders for l in ("ofl", "apache")])
    git(repo, "checkout", "-q")
    jobs, faces, catalog = [], [], []
    table = ["| Font | Author | Licence | Source |", "|---|---|---|---|", *(f"| {f} | {a} | SIL OFL 1.1 | {s} |" for f, a, s in FIRST)]
    for group, family, italics in names:
        p = plan(repo, family)
        licence = next(f for f in p["folder"].iterdir() if f.name in ("OFL.txt", "LICENSE.txt"))
        text = licence.read_text(errors="replace")
        (OUT / f"{p['slug']}-{'OFL' if p['licence'] == 'OFL' else 'LICENSE'}.txt").write_text(text)
        # Optical size, width and the like stay at their default, or letters would change width with the preview's size.
        pin = [tag for tag in p["axes"] if tag != "wght"]
        if pin and re.search(r"with Reserved Font Name", text[:600], re.I):
            sys.exit(f"{family}: its name is reserved, so it cannot be shipped with {pin} fixed")
        where = f"{p['folder'].parent.name}/{p['folder'].name}"
        table.append(f"| {family} | {p['designer']} | {'SIL OFL 1.1' if p['licence'] == 'OFL' else 'Apache 2.0'} | [google/fonts](https://github.com/google/fonts/tree/main/{where}) |")
        weights = set()
        for style in ("normal", "italic") if italics else ("normal",):
            fonts = [f for f in p["fonts"] if f["style"] == style]
            if not fonts:
                sys.exit(f"{family}: no {style}")
            if p["axes"]:
                lo, hi = p["axes"].get("wght", (400, 400))
                picks = [(fonts[0], f"{lo:g} {hi:g}" if hi > lo else f"{lo:g}")]
                weights |= {w for w in range(100, 1000, 100) if lo <= w <= hi}
            else:
                have = sorted({int(f["weight"]) for f in fonts})
                # Regular, bold and the heaviest: fixed weights are a file each.
                want = [w for w in have if w in (400, 700, have[-1])] or have[:1]
                picks = [(next(f for f in fonts if int(f["weight"]) == w), str(w)) for w in want]
                weights |= set(want)
            for font, weight in picks:
                single = len(picks) == 1
                name = f"{p['slug']}{'' if single else '-' + weight}{'-italic' if style == 'italic' else ''}.woff2"
                jobs.append((str(p["folder"] / font["filename"]), str(OUT / name), pin))
                faces.append((family, name, style, weight))
        catalog.append([family, group, sorted(weights), italics])
    with ProcessPoolExecutor(4) as pool:
        covers = {Path(s).parent.name: c for s, *c in pool.map(build, jobs)}
    for entry, folder in zip(catalog, folders):
        entry.append([n for n, has in zip(("greek", "cyrillic", "japanese"), covers[folder]) if has])

    css = OUT / "fonts.css"
    marker = "/* Everything below is written by scripts/build-fonts.py. */\n"
    css.write_text(css.read_text().split(marker)[0].rstrip() + "\n\n" + marker + "".join(
        f'@font-face {{ font-family: "{f}"; src: url("./{n}") format("woff2"); font-style: {s}; font-weight: {w}; font-display: swap; }}\n' for f, n, s, w in faces))
    rows = "".join(f"  {json.dumps(e)},\n" for e in catalog)
    (ROOT / "packages/core/src/catalog/bundledFonts.ts").write_text(
        "// Written by scripts/build-fonts.py.\n\n/** [family, group, weights, has its own italics, scripts besides Latin] */\n"
        f"export const OPEN_FONTS: [string, string, number[], boolean, string[]][] = [\n{rows}];\n")
    assets = ROOT / "docs/ASSETS.md"
    before, rest = assets.read_text().split("<!-- fonts -->")
    assets.write_text(before + "<!-- fonts -->\n" + "\n".join(table) + "\n<!-- /fonts -->" + rest.split("<!-- /fonts -->")[1])
    print(f"{len(catalog)} families, {len(faces)} files, from google/fonts {git(repo, 'rev-parse', 'HEAD').strip()}")
    print(f"{sum(f.stat().st_size for f in OUT.glob('*.woff2')) / 1e6:.1f} MB of fonts")


main(sys.argv[1])
